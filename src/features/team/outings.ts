import { normalizeText } from '@/lib/search'

export type Outing = {
  id: string
  volunteer_id: string
  volunteer_name: string
  work_date: string
  start_time: string
  end_time: string
  minutes: number
  paid: number
  zone: string
  subchannel_id: number
  subchannel_name: string
  captures: number
  can_edit: boolean
  updated_by_name: string | null
}
export type OutingDraft = Pick<Outing, 'volunteer_id' | 'work_date' | 'start_time' | 'end_time' | 'zone'> & {
  id?: string
  paid: string
  subchannel_id: number | null
}
export type Period = 'today' | 'week' | 'month'
export type OutingSummary = {
  outings: number
  volunteers: number
  minutes: number
  paid: number
  captures: number
  costPerCapture: number | null
  capturesPerHour: number | null
}
export type OutingsData = {
  outings: Outing[]
  strategies: { id: number; name: string }[]
  zones: string[]
  can_edit_past: boolean
}
export function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}
export function periodRange(period: Period, today: string) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
  return {
    from:
      period === 'month'
        ? `${today.slice(0, 7)}-01`
        : period === 'week'
          ? shiftDay(today, -((weekday + 6) % 7))
          : today,
    to: today,
  }
}
const validTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
export function outingMinutes(start: string, end: string): number {
  if (!validTime(start) || !validTime(end)) return 0
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  return Math.max(0, minutes(end) - minutes(start))
}
export function fmtDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}
export function fmtBs(n: number): string {
  return `Bs ${n.toLocaleString('de-DE', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`
}
export function parseBs(value: string): number | null {
  const s = value.trim()
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(s)) return null
  const n = Number(s.replace(',', '.'))
  return n <= 9999.99 ? n : null
}
export function summarize(outings: Outing[], range: { from: string; to: string }): OutingSummary {
  const rows = outings.filter((o) => o.work_date >= range.from && o.work_date <= range.to)
  const minutes = rows.reduce((n, o) => n + o.minutes, 0)
  const paid = Math.round(rows.reduce((n, o) => n + o.paid, 0) * 100) / 100
  const captures = rows.reduce((n, o) => n + o.captures, 0)
  return {
    outings: rows.length,
    volunteers: new Set(rows.map((o) => o.volunteer_id)).size,
    minutes,
    paid,
    captures,
    costPerCapture: captures ? Math.round((paid / captures) * 100) / 100 : null,
    capturesPerHour: minutes ? Math.round(((captures * 60) / minutes) * 10) / 10 : null,
  }
}
export function validateOuting(draft: OutingDraft) {
  const errors: Partial<Record<'time' | 'paid' | 'zone' | 'strategy', string>> = {}
  if (!validTime(draft.start_time) || !validTime(draft.end_time))
    errors.time = 'Escribe la hora de inicio y de fin.'
  else if (!outingMinutes(draft.start_time, draft.end_time))
    errors.time = 'La hora de fin tiene que ser después del inicio.'
  if (parseBs(draft.paid) === null) errors.paid = 'Escribe cuánto se le pagó (de 0 a 9.999,99 Bs).'
  const zone = draft.zone.trim().replace(/\s+/g, ' ')
  if (zone.length < 2) errors.zone = 'Escribe la zona (al menos 2 letras).'
  else if (zone.length > 80) errors.zone = 'Escribe la zona (máximo 80 caracteres).'
  if (draft.subchannel_id === null) errors.strategy = 'Elige la estrategia.'
  return errors
}
export function overlapping(draft: OutingDraft, outings: Outing[]): Outing | undefined {
  if (!outingMinutes(draft.start_time, draft.end_time)) return undefined
  return outings.find(
    (o) =>
      o.id !== draft.id &&
      o.volunteer_id === draft.volunteer_id &&
      o.work_date === draft.work_date &&
      draft.start_time < o.end_time &&
      draft.end_time > o.start_time,
  )
}
export const overlapText = (o: Outing) => `Se cruza con su salida de ${o.start_time} a ${o.end_time}.`
export function lastOuting(outings: Outing[], volunteer: string): Outing | undefined {
  return outings
    .filter((o) => o.volunteer_id === volunteer)
    .sort((a, b) => `${b.work_date}${b.start_time}`.localeCompare(`${a.work_date}${a.start_time}`))[0]
}
export function outingDayLabel(day: string, today: string): string {
  return day === today
    ? 'Hoy'
    : day === shiftDay(today, -1)
      ? 'Ayer'
      : `${day.slice(8, 10)}/${day.slice(5, 7)}`
}
export function zoneSuggestions(zones: string[], query: string): string[] {
  const q = normalizeText(query.trim())
  return zones.filter((z) => normalizeText(z).includes(q) && normalizeText(z) !== q).slice(0, 6)
}
