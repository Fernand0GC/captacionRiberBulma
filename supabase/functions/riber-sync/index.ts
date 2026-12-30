import { timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { readKardex, syncAll } from '../_shared/riber.ts'
import { gate } from './source.ts'

async function sameSecret(received: string, expected: string) {
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
  const [left, right] = await Promise.all([digest(received), digest(expected)])
  return timingSafeEqual(left, right)
}

type Plan = { today: string; last_day: string; branches: string[]; closed: string[] }

Deno.serve(async (req: Request) => {
  const secret = Deno.env.get('RIBER_SYNC_SECRET')
  const url = Deno.env.get('SUPABASE_URL')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const gateUrl = Deno.env.get('RIBER_GATE_URL')
  const gateKey = Deno.env.get('RIBER_GATE_KEY')
  const kardexUrl = Deno.env.get('KARDEX_URL')
  const kardexKey = Deno.env.get('KARDEX_KEY')
  if (!secret || !url || !service || !gateUrl || !gateKey || !kardexUrl || !kardexKey)
    return Response.json({ code: 'not_configured' }, { status: 503 })
  if (req.method !== 'POST' || !await sameSecret(req.headers.get('x-cron-secret') ?? '', secret))
    return Response.json({ code: 'unauthorized' }, { status: 401 })

  try {
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await admin.rpc('riber_sync_plan')
    if (error || !data) throw Error()
    const { today, last_day, branches, closed } = data as Plan
    async function save(name: string, p: Record<string, unknown>, signal: AbortSignal) {
      const result = await admin.rpc(name, { p }).abortSignal(signal)
      if (result.error) throw Error()
    }
    return Response.json(await syncAll({
      now: new Date(), today, lastDay: last_day, branches, closed, call: gate(gateUrl, gateKey),
      kardex: (day, signal) => readKardex(fetch, { url: kardexUrl, key: kardexKey }, day, branches, signal),
      save: (p, signal) => save('riber_sync_save', p, signal),
      saveKardex: (p, signal) => save('kardex_sync_save', p, signal),
    }))
  } catch {
    return Response.json({ ok: [], failed: [], kardex: false }, { status: 500 })
  }
})
