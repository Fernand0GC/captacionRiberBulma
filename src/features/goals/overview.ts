import { normalizeText } from '@/lib/search'
import { goalProgress, SALES_LINES, type SalesLine, type Shift } from './sales'

export type OverviewBranch = {
  branch_id: number
  branch_name: string
  morning: boolean
  afternoon: boolean
  full_day: boolean
  lines: Record<SalesLine, { credit: number; cash: number }>
  total: number
  day_goal: number | null
}
export type LoadStatus = 'complete' | 'partial' | 'none'
export type OverviewSort = { key: 'total' | 'progress'; dir: 'asc' | 'desc' }
export type OverviewFilters = { q: string; status: LoadStatus[]; sort: OverviewSort | null }

export function loadStatus(row: OverviewBranch): LoadStatus {
  if (row.full_day || (row.morning && row.afternoon)) return 'complete'
  return row.morning || row.afternoon ? 'partial' : 'none'
}

export function shiftLabel(row: OverviewBranch, shift: Shift): string {
  if (row.full_day) return shift === 'afternoon' ? 'Día completo' : 'Cargado'
  return row[shift] ? 'Cargado' : 'Sin cargar'
}

export function branchProgress(row: OverviewBranch): number | null {
  return goalProgress(row.day_goal, row.total)?.pct ?? null
}

export function overviewSummary(rows: OverviewBranch[]) {
  const lines: Record<SalesLine, number> = { phones: 0, appliances: 0, small_appliances: 0 }
  let complete = 0,
    partial = 0,
    none = 0,
    total = 0
  let goal: number | null = null
  for (const row of rows) {
    const status = loadStatus(row)
    if (status === 'complete') complete++
    else if (status === 'partial') partial++
    else none++
    total += row.total
    if (row.day_goal !== null) goal = (goal ?? 0) + row.day_goal
    for (const line of SALES_LINES) lines[line] += row.lines[line].credit + row.lines[line].cash
  }
  return {
    count: rows.length,
    complete,
    partial,
    none,
    lines,
    total,
    goal,
    progress: goalProgress(goal, total),
  }
}

export function parseOverviewFilters(params: URLSearchParams): OverviewFilters {
  const status = (params.get('estado') ?? '')
    .split(',')
    .filter((s): s is LoadStatus => s === 'complete' || s === 'partial' || s === 'none')
  const order = params.get('orden') ?? ''
  const key = order.replace(/^-/, '')
  const sort: OverviewSort | null = ['total', '-total', 'avance', '-avance'].includes(order)
    ? { key: key === 'total' ? 'total' : 'progress', dir: order.startsWith('-') ? 'desc' : 'asc' }
    : null
  return { q: params.get('q') ?? '', status: [...new Set(status)], sort }
}

export function toOverviewSearch(filters: OverviewFilters) {
  return {
    q: filters.q || undefined,
    estado: filters.status.length ? filters.status.join(',') : undefined,
    orden: filters.sort
      ? `${filters.sort.dir === 'desc' ? '-' : ''}${filters.sort.key === 'total' ? 'total' : 'avance'}`
      : undefined,
  }
}

export function filterOverview(rows: OverviewBranch[], filters: OverviewFilters): OverviewBranch[] {
  const needle = normalizeText(filters.q.trim())
  return rows.filter(
    (row) =>
      normalizeText(row.branch_name).includes(needle) &&
      (!filters.status.length || filters.status.includes(loadStatus(row))),
  )
}

export function sortOverview(rows: OverviewBranch[], sort: OverviewSort | null): OverviewBranch[] {
  return [...rows].sort((a, b) => {
    if (!sort) return a.branch_id - b.branch_id
    const av = sort.key === 'total' ? a.total : branchProgress(a)
    const bv = sort.key === 'total' ? b.total : branchProgress(b)
    if (av === null && bv !== null) return 1
    if (bv === null && av !== null) return -1
    return ((av ?? 0) - (bv ?? 0)) * (sort.dir === 'desc' ? -1 : 1) || a.branch_id - b.branch_id
  })
}
