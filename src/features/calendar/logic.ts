import { laPazDate } from '@/lib/dates'
import type { AppAlert } from '@/features/alerts/summary'

export type CalendarRow = {
  id: string
  branch_id: number
  branch: string
  work_date: string
  shift: 'morning' | 'afternoon'
  start_time: string | null
  end_time: string | null
  profile_id: string
  person: string
  channel_id: number
  channel: string
  subchannel_id: number | null
  subchannel: string | null
  place: string | null
  goal_na?: boolean
  share_goal_na?: boolean
  goal: number | null
  result: number | null
  share_goal: number | null
  share_result: number | null
  done: boolean | null
  is_done: boolean
}
export type ActivityState = 'done' | 'scheduled' | 'soon' | 'in_progress' | 'overdue' | 'missed'
export const STATE_LABEL: Record<ActivityState, string> = {
  done: 'Hecha',
  scheduled: 'Programada',
  soon: 'Empieza pronto',
  in_progress: 'En curso',
  overdue: 'Sin resultado',
  missed: 'No hecha',
}
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
export function laPazClock(now: Date): { date: string; minutes: number } {
  const local = new Date(now.getTime() - 4 * 60 * 60 * 1000)
  return { date: laPazDate(now), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() }
}
export function isDone(a: Pick<CalendarRow, 'done' | 'result' | 'share_result'>): boolean {
  return a.result !== null || a.share_result !== null || a.done === true
}
export function activityState(a: CalendarRow, now: Date): ActivityState {
  if (isDone(a)) return 'done'
  const clock = laPazClock(now)
  if (a.work_date < clock.date) return 'missed'
  if (a.work_date > clock.date || !a.start_time) return 'scheduled'
  if (clock.minutes < minutes(a.start_time)) {
    return minutes(a.start_time) - clock.minutes <= 30 ? 'soon' : 'scheduled'
  }
  return a.end_time && clock.minutes >= minutes(a.end_time) ? 'overdue' : 'in_progress'
}
export const monthOf = (date: string) => date.slice(0, 7)
export function shiftMonth(month: string, delta: number): string {
  const date = new Date(`${month}-01T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + delta)
  return monthOf(date.toISOString())
}
export function monthGrid(month: string): string[] {
  const date = new Date(`${month}-01T12:00:00Z`)
  date.setUTCDate(1 - ((date.getUTCDay() + 6) % 7))
  return Array.from({ length: 42 }, () => {
    const iso = date.toISOString().slice(0, 10)
    date.setUTCDate(date.getUTCDate() + 1)
    return iso
  })
}
export function monthTitle(month: string): string {
  return new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T12:00:00Z`))
    .replace(' de ', ' ')
}
export function dayCounts(rows: CalendarRow[], now: Date) {
  const counts: Record<string, { total: number; done: number; overdue: number }> = {}
  for (const row of rows) {
    const count = (counts[row.work_date] ??= { total: 0, done: 0, overdue: 0 })
    count.total++
    const state = activityState(row, now)
    if (state === 'done') count.done++
    if (state === 'overdue') count.overdue++
  }
  return counts
}
const byTime = (a: CalendarRow, b: CalendarRow) =>
  (a.start_time ?? '99:99').localeCompare(b.start_time ?? '99:99') ||
  a.person.localeCompare(b.person) ||
  a.id.localeCompare(b.id)
export function dayList(rows: CalendarRow[], date: string): CalendarRow[] {
  return rows.filter((a) => a.work_date === date).sort(byTime)
}
export function applyFilters(
  rows: CalendarRow[],
  filters: { person?: string; channel?: number; branch?: number },
) {
  return rows.filter(
    (a) =>
      (!filters.person || a.profile_id === filters.person) &&
      (!filters.channel || a.channel_id === filters.channel) &&
      (!filters.branch || a.branch_id === filters.branch),
  )
}
export function calendarAlerts(rows: CalendarRow[], now: Date): AppAlert[] {
  const clock = laPazClock(now)
  const alerts: AppAlert[] = []
  for (const row of dayList(rows, clock.date)) {
    const state = activityState(row, now)
    if (state !== 'soon' && state !== 'in_progress' && state !== 'overdue') continue
    const prefix =
      state === 'soon'
        ? `En ${minutes(row.start_time!) - clock.minutes} min: `
        : state === 'overdue'
          ? 'Terminó sin resultado: '
          : 'En curso: '
    const place = state !== 'overdue' && row.place ? ` en ${row.place}` : ''
    alerts.push({
      key: `calendar:${row.id}:${state}`,
      kind: `calendar_${state}`,
      severity: state === 'overdue' ? 'high' : state === 'soon' ? 'medium' : 'info',
      text: `${prefix}${row.channel}${row.subchannel ? ` · ${row.subchannel}` : ''} — ${row.person}${place} (${row.start_time}–${row.end_time ?? '…'})`,
      url: '/calendario',
      branch: row.branch,
    })
  }
  const order = { high: 0, medium: 1, info: 2 }
  return alerts.sort((a, b) => order[a.severity] - order[b.severity])
}
