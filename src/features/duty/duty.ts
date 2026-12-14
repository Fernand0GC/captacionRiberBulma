import { normalizeText } from '@/lib/search'

export type DutyShift = {
  id: string
  work_date: string
  profile_id: string
  full_name: string
  created_by_name: string
  updated_by_name: string | null
  updated_at: string | null
  editable: boolean
}
export type DutyRow = Omit<DutyShift, 'id' | 'profile_id' | 'full_name' | 'created_by_name'> & {
  id: string | null
  profile_id: string | null
  full_name: string | null
  created_by_name: string | null
}
export type DutyToday = Pick<DutyShift, 'work_date' | 'profile_id' | 'full_name'>
export type DutyData = {
  rows: DutyShift[]
  candidates: { id: string; full_name: string }[]
  can_edit: boolean
  today: string
}
export type DutySetResult = Pick<DutyShift, 'id' | 'work_date' | 'profile_id'> & {
  replaced_profile_id: string | null
  replaced_name: string | null
}
export type DutyFilters = {
  dia?: ('sunday' | 'other')[]
  encargada?: string[]
  q?: string
  orden?: 'asc' | 'desc'
}

function utc(date: string): Date {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const day = Number(date.slice(8, 10))
  return new Date(Date.UTC(year, month - 1, day))
}
export function dutyDateOffset(date: string, days: number): string {
  const d = utc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
export function upcomingSundays(today: string, n: number): string[] {
  const offset = (7 - utc(today).getUTCDay()) % 7
  return Array.from({ length: n }, (_, i) => dutyDateOffset(today, offset + i * 7))
}
export function dayKind(date: string): 'sunday' | 'other' {
  return utc(date).getUTCDay() === 0 ? 'sunday' : 'other'
}
export function dayLabel(date: string): string {
  return `${['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][utc(date).getUTCDay()]} ${date.slice(8)}/${date.slice(5, 7)}`
}
export function dutyRows(rows: DutyShift[], today: string, n = 8): DutyRow[] {
  const byDate = new Map<string, DutyRow>(
    upcomingSundays(today, n).map((work_date) => [
      work_date,
      {
        id: null,
        work_date,
        profile_id: null,
        full_name: null,
        created_by_name: null,
        updated_by_name: null,
        updated_at: null,
        editable: true,
      },
    ]),
  )
  for (const row of rows) if (row.work_date >= today) byDate.set(row.work_date, row)
  return [...byDate.values()].sort((a, b) => a.work_date.localeCompare(b.work_date))
}
export function pastRows(rows: DutyShift[], today: string, weeks = 8): DutyShift[] {
  const from = dutyDateOffset(today, -7 * weeks)
  return rows
    .filter((r) => r.work_date >= from && r.work_date < today)
    .sort((a, b) => b.work_date.localeCompare(a.work_date))
}
export function replaceQuestion(row: DutyRow, candidateName: string): string | null {
  return row.full_name && row.full_name !== candidateName
    ? `El ${dayLabel(row.work_date)} ya tiene a ${row.full_name}. ¿Reemplazar por ${candidateName}?`
    : null
}
export function filterDutyRows(rows: DutyRow[], filters: DutyFilters): DutyRow[] {
  const q = normalizeText(filters.q?.trim() ?? '')
  return rows
    .filter(
      (r) =>
        (!filters.dia?.length || filters.dia.includes(dayKind(r.work_date))) &&
        (!filters.encargada?.length || filters.encargada.includes(r.profile_id ?? 'none')) &&
        (!q || normalizeText(r.full_name ?? 'Sin asignar').includes(q)),
    )
    .sort((a, b) => a.work_date.localeCompare(b.work_date) * (filters.orden === 'desc' ? -1 : 1))
}
