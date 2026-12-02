import { timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
// @deno-types="npm:@types/web-push@3.6.4"
import webPush from 'web-push'
import { collectAlerts, pushSummary, shouldRemoveSubscription } from '@/features/alerts/summary'
import { alertRanges, laPazDate } from '@/lib/dates'

type Target = {
  id: string
  endpoint: string
  p256dh: string
  auth: string
  created_at: string
  branches: number[]
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function sameSecret(received: string, expected: string): Promise<boolean> {
  // Los resúmenes tienen siempre 32 bytes y se comparan en tiempo constante.
  const encode = new TextEncoder()
  const [left, right] = await Promise.all([
    crypto.subtle.digest('SHA-256', encode.encode(received)),
    crypto.subtle.digest('SHA-256', encode.encode(expected)),
  ])
  return timingSafeEqual(new Uint8Array(left), new Uint8Array(right))
}

function statusCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return undefined
  return typeof error.statusCode === 'number' ? error.statusCode : undefined
}

Deno.serve(async (req: Request): Promise<Response> => {
  const secret = Deno.env.get('CRON_SECRET')
  if (!secret) return json(500, { code: 'not_configured' })
  if (req.method !== 'POST' || !(await sameSecret(req.headers.get('x-cron-secret') ?? '', secret))) {
    return json(401, { code: 'unauthorized' })
  }

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT')
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  if (!url || !serviceKey || !subject || !publicKey || !privateKey) {
    return json(500, { code: 'not_configured' })
  }

  try {
    webPush.setVapidDetails(subject, publicKey, privateKey)
  } catch {
    return json(500, { code: 'not_configured' })
  }

  const counts = { sent: 0, skipped: 0, removed: 0, failed: 0 }
  try {
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await admin.rpc('push_targets')
    if (error || !Array.isArray(data)) throw new Error('targets_failed')

    const groups = new Map<string, Target[]>()
    for (const target of data as Target[]) {
      const key = JSON.stringify(target.branches)
      const group = groups.get(key)
      if (group) group.push(target)
      else groups.set(key, [target])
    }

    const today = laPazDate(new Date())
    const ranges = alertRanges(today)
    const appUrl = (Deno.env.get('APP_PUBLIC_URL') ?? '').replace(/\/+$/, '')

    for (const targets of groups.values()) {
      let summary: ReturnType<typeof pushSummary>
      try {
        const branches = targets[0]!.branches
        const [quality, performance] = await Promise.all([
          admin.rpc('_data_quality_rows', { p_from: ranges.quality.from, p_to: ranges.quality.to, p_branches: branches }),
          admin.rpc('_channel_performance_rows', { p_from: ranges.performance.from, p_to: ranges.performance.to, p_branches: branches }),
        ])
        if (quality.error || performance.error || !quality.data || !performance.data) {
          throw new Error('summary_failed')
        }
        let calle: { count: number; branch: string } | undefined
        try {
          const calendar = await admin.rpc('_calendar_rows', { p_from: today, p_to: today, p_branches: branches })
          if (!calendar.error && Array.isArray(calendar.data)) {
            const rows = calendar.data as { branch: string }[]
            calle = { count: rows.length, branch: branches.length === 1 ? (rows[0]?.branch ?? '') : 'Tus sucursales' }
          }
        } catch { /* El calendario no debe impedir el resumen existente. */ }
        summary = pushSummary(collectAlerts(
          quality.data as Parameters<typeof collectAlerts>[0],
          performance.data as Parameters<typeof collectAlerts>[1],
          today,
        ), calle)
      } catch {
        // Un alcance fallido no impide procesar las demás sucursales.
        counts.failed += targets.length
        continue
      }
      if (!summary) {
        counts.skipped += targets.length
        continue
      }

      const payload = JSON.stringify({ ...summary, url: `${appUrl}${summary.url}` })
      for (const target of targets) {
        try {
          let status: number | undefined
          try {
            const response = await webPush.sendNotification(
              { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
              payload,
              { TTL: 43200, urgency: 'normal' },
            )
            status = response.statusCode
          } catch (error: unknown) {
            status = statusCode(error)
          }

          if (status !== undefined && shouldRemoveSubscription(status, target.created_at, new Date())) {
            const { error } = await admin.from('push_subscriptions').delete().eq('id', target.id)
            if (error) throw new Error('delete_failed')
            counts.removed += 1
          } else if (status !== undefined && status >= 200 && status < 300) {
            const { error } = await admin.from('push_subscriptions')
              .update({ last_sent_at: new Date().toISOString() }).eq('id', target.id)
            if (error) throw new Error('update_failed')
            counts.sent += 1
          } else {
            counts.failed += 1
          }
        } catch {
          // Los errores de persistencia también cuentan como fallos de esta suscripción.
          counts.failed += 1
        }
      }
    }
    console.log(counts)
    return json(200, counts)
  } catch {
    // No registrar errores externos: pueden contener endpoints o claves.
    console.log(counts)
    return json(500, { code: 'processing_failed' })
  }
})
