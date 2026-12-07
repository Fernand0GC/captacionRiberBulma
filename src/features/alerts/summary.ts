import { laPazDate } from '@/lib/dates'
import { qualityAlerts, type QualityRow } from '@/features/dashboard/qualityAlerts'
import { performanceAlerts, type PerfRow } from '@/features/performance/logic'

export type AppAlert = {
  key: string
  kind: string
  severity: 'high' | 'medium' | 'info'
  text: string
  url: '/panel' | '/rendimiento' | '/calendario' | `/planificacion?${string}`
  branch: string
}

export function collectAlerts(quality: QualityRow[], perf: { rows: PerfRow[]; mature_from: string; mature: boolean } | null, today: string): AppAlert[] {
  const alerts: AppAlert[] = [
    ...qualityAlerts(quality).map((a) => ({ ...a, key: `${a.kind}:${a.branch}:${a.subject}`, url: '/panel' as const })),
    ...(perf?.mature ? performanceAlerts(perf.rows, today, []) : []).map((a) => ({ ...a, key: `${a.kind}:${a.branch}:${a.subject}`, url: '/rendimiento' as const })),
  ]
  const order = { high: 0, medium: 1, info: 2 }
  return alerts.sort((a, b) => order[a.severity] - order[b.severity])
}

export function unseenCount(alerts: AppAlert[], seen: string[]): number {
  return alerts.filter((a) => a.severity !== 'info' && !seen.includes(a.key)).length
}

export function shouldRemoveSubscription(status: number, createdAt: string, now: Date): boolean {
  return status === 410 || (status === 404 && now.getTime() - Date.parse(createdAt) > 24 * 60 * 60 * 1000)
}

export function pushSummary(alerts: AppAlert[], calle?: { count: number; branch: string }): { title: string; body: string; url: string } | null {
  const actionable = alerts.filter((a) => a.severity !== 'info')
  const first = actionable[0]
  const street = calle && calle.count > 0
    ? `${calle.count} ${calle.count === 1 ? 'actividad' : 'actividades'} de calle` : null
  if (!first) return street && calle
    ? { title: 'Captación', body: `${calle.branch}: hoy, ${street}. Clic para ver.`, url: '/calendario' }
    : null
  const red = actionable.filter((a) => a.severity === 'high').length
  const orange = actionable.length - red
  const branch = new Set(actionable.map((a) => a.branch)).size === 1 ? first.branch : 'Tus sucursales'
  const reds = `${red} ${red === 1 ? 'alerta roja' : 'alertas rojas'}`
  const oranges = `${orange} ${orange === 1 ? 'naranja' : 'naranjas'}`
  const counts = red ? `${reds}${orange ? ` y ${oranges}` : ''}` : `${orange} ${orange === 1 ? 'alerta naranja' : 'alertas naranjas'}`
  return { title: 'Captación', body: `${branch}: ${counts}.${street ? ` Hoy, ${street}.` : ''} Clic para ver.`, url: '/panel' }
}

/** TanStack Router recibe la ruta y la query por separado. */
export function alertLink(url: AppAlert['url']) {
  if (url === '/panel' || url === '/rendimiento') return { to: url, search: {} }
  if (url === '/calendario') return { to: url, search: { dia: laPazDate(new Date()) } }
  const params = new URLSearchParams(url.slice(url.indexOf('?') + 1))
  return {
    to: '/planificacion' as const,
    search: { dia: params.get('dia') ?? undefined, revision: params.get('revision') ?? undefined },
  }
}
