import { laPazDate } from '@/lib/dates'
import { mediaText } from './officialSales'

export type Shift = 'morning' | 'afternoon'
type Named = { id: number; name: string }
export type StrategyReportRow = {
  channel_id: number; branch_id: number; shift: Shift; tasks: number; done: number
  goal: number | null; captures: number | null; captures_on_goal: number | null; sales: number | null
}
export type StrategyLoad = {
  branch_id: number; shift: Shift; total: number; with_channel: number; loaded_days: number; expected_days: number
}
export type StrategyReport = {
  from: string; to: string
  branches: Named[]
  strategies: (Named & { channels: (Named & { media: Named[] })[] })[]
  rows: StrategyReportRow[]
  unmapped: (Named & { branch_id: number; shift: Shift; units: number })[]
  loads: StrategyLoad[]
}
export type StrategyPending = {
  total: number
  rows: {
    id: string; work_date: string; branch_id: number; branch: string; shift: Shift
    start_time: string | null; end_time: string | null; person: string; strategy: string
    channel_id: number; channel: string; subchannel: string | null; goal: number | null
  }[]
}
export type Detail = 'total' | 'shift' | 'branch'
export type SalesState = { status: 'ok' | 'not_loaded'; pending: number }
export type Metrics = {
  tasks: number; done: number; goal: number | null; captures: number | null; capturesOnGoal: number | null
  sales: number | null; tasksPct: number | null; goalPct: number | null; conversion: number | null
}
export type ReportChannel = Metrics & {
  channelId: number; label: string; media: Named[]; shift?: Shift; branchId?: number
  salesState: SalesState; children: ReportChannel[]
}
const shifts: Shift[] = ['morning', 'afternoon']
export const shiftLabel = (shift: Shift) => shift === 'morning' ? 'Mañana' : 'Tarde'
const sumNullable = (values: (number | null)[]) => values.reduce<number | null>((a, b) => b === null ? a : (a ?? 0) + b, null)
const pct = (n: number | null, d: number | null) => n !== null && d !== null && d > 0 ? Math.round(n / d * 100) : null
function metrics(rows: Pick<Metrics, 'tasks' | 'done' | 'goal' | 'captures' | 'capturesOnGoal' | 'sales'>[]): Metrics {
  const tasks = rows.reduce((n, r) => n + r.tasks, 0)
  const done = rows.reduce((n, r) => n + r.done, 0)
  const goal = sumNullable(rows.map((r) => r.goal))
  const captures = sumNullable(rows.map((r) => r.captures))
  const capturesOnGoal = sumNullable(rows.map((r) => r.capturesOnGoal))
  const sales = sumNullable(rows.map((r) => r.sales))
  return { tasks, done, goal, captures, capturesOnGoal, sales,
    tasksPct: pct(done, tasks), goalPct: pct(capturesOnGoal, goal), conversion: pct(sales, captures) }
}
function loadState(loads: StrategyLoad[]): SalesState {
  const expected = loads.filter((l) => l.expected_days > 0)
  return {
    status: expected.length > 0 && expected.every((l) => l.loaded_days === 0) ? 'not_loaded' : 'ok',
    pending: expected.reduce((n, l) => n + l.expected_days - l.loaded_days, 0),
  }
}
export function buildReport(data: StrategyReport, detail: Detail) {
  const support = { channels: 0, tasks: 0 }
  const strategies = data.strategies.map((strategy) => {
    const channels = strategy.channels.flatMap((channel) => {
      const rows = data.rows.filter((r) => r.channel_id === channel.id)
      const aggregate = (subset: StrategyReportRow[]) => {
        const value = metrics(subset.map((r) => ({ ...r, capturesOnGoal: r.captures_on_goal })))
        return { ...value, sales: channel.media.length ? value.sales ?? 0 : null }
      }
      const total = aggregate(rows)
      const visible = channel.media.length ? total.tasks > 0 || (total.sales ?? 0) > 0 : total.captures !== null
      if (!visible) {
        if (total.tasks > 0) { support.channels++; support.tasks += total.tasks }
        return []
      }
      const base: ReportChannel = { ...total, channelId: channel.id, label: channel.name, media: channel.media,
        salesState: { status: 'ok', pending: 0 }, children: [] }
      if (detail === 'shift') base.children = shifts.map((shift) => ({ ...base,
        ...aggregate(rows.filter((r) => r.shift === shift)), label: shiftLabel(shift), shift,
        salesState: loadState(data.loads.filter((l) => l.shift === shift)), children: [] }))
      if (detail === 'branch') base.children = data.branches.filter((b) => rows.some((r) => r.branch_id === b.id))
        .map((branch) => ({ ...base, ...aggregate(rows.filter((r) => r.branch_id === branch.id)),
          label: branch.name, branchId: branch.id,
          salesState: loadState(data.loads.filter((l) => l.branch_id === branch.id)), children: [] }))
      return [base]
    })
    return { id: strategy.id, name: strategy.name, channels, subtotal: metrics(channels) }
  }).filter((s) => s.channels.length > 0)
  const unmapped: (Named & { units: number })[] = []
  for (const row of data.unmapped) {
    const existing = unmapped.find((m) => m.id === row.id)
    if (existing) existing.units += row.units
    else unmapped.push({ id: row.id, name: row.name, units: row.units })
  }
  unmapped.sort((a, b) => b.units - a.units || a.name.localeCompare(b.name))
  const salesTotal = data.loads.reduce((n, l) => n + l.total, 0)
  const withChannel = data.loads.reduce((n, l) => n + l.with_channel, 0)
  return { strategies, total: metrics(strategies.map((s) => s.subtotal)), support, salesTotal, withChannel, unmapped,
    pendingLoads: { morning: loadState(data.loads.filter((l) => l.shift === 'morning')).pending,
      afternoon: loadState(data.loads.filter((l) => l.shift === 'afternoon')).pending },
    empty: !data.rows.some((r) => r.tasks > 0 || (r.sales ?? 0) > 0) && salesTotal === 0 && withChannel === 0 }
}
export const pctText = (value: number | null) => value === null ? '—' : `${value} %`
export const tasksCell = (done: number, tasks: number) => tasks ? `${done} de ${tasks} · ${pctText(pct(done, tasks))}` : '0'
export const goalCell = (goal: number | null, goalPct: number | null) => goal === null ? '—' : `${goal}${goalPct === null ? '' : ` · ${pctText(goalPct)}`}`
export const salesCell = (sales: number | null, state: SalesState) => sales === null ? '—'
  : state.status === 'not_loaded' ? 'sin cargar' : `${sales}${state.pending > 0 ? ` · faltan ${state.pending}` : ''}`
export function rangeLabel(from: string, to: string, today = laPazDate(new Date())) {
  const short = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`
  return from === to ? `${from === today ? 'Hoy ' : ''}${short(from)}` : `${short(from)} a ${short(to)}`
}
type ReportView = ReturnType<typeof buildReport>
export const salesFooter = (view: ReportView) => `Ventas cargadas: ${view.salesTotal} · con estrategia: ${view.withChannel - view.unmapped.reduce((n, m) => n + m.units, 0)} · sin medio: ${view.salesTotal - view.withChannel}`
export function loadNotice(view: ReportView) {
  const { morning, afternoon } = view.pendingLoads
  const total = morning + afternoon
  return total ? `${total === 1 ? 'Falta 1 carga' : `Faltan ${total} cargas`} de ventas: ${[
    afternoon ? `tarde ${afternoon}` : '', morning ? `mañana ${morning}` : '',
  ].filter(Boolean).join(' · ')}` : null
}
export function strategySheetRows(data: StrategyReport) {
  const view = buildReport(data, 'shift')
  const sheetRow = (strategy: string, channel: string, total: Metrics, children: Metrics[], media: string) => {
    const [morning, afternoon] = children
    const turnSales = (r: Metrics | undefined, shift: Shift) => r?.sales === null || r?.sales === undefined ? null
      : loadState(data.loads.filter((l) => l.shift === shift)).status === 'not_loaded' ? 'sin cargar' : r.sales
    return { strategy, channel, tasks: total.tasks, done: total.done, tasksPct: total.tasksPct, goal: total.goal,
      capturesOnGoal: total.capturesOnGoal, goalPct: total.goalPct, captures: total.captures, sales: total.sales, conversion: total.conversion,
      morningTasks: morning?.tasks ?? 0, morningDone: morning?.done ?? 0, morningCaptures: morning?.captures ?? null,
      morningSales: turnSales(morning, 'morning'), afternoonTasks: afternoon?.tasks ?? 0, afternoonDone: afternoon?.done ?? 0,
      afternoonCaptures: afternoon?.captures ?? null, afternoonSales: turnSales(afternoon, 'afternoon'), media }
  }
  return view.strategies.flatMap((s) => [
    ...s.channels.map((c) => sheetRow(s.name, c.label, c, c.children, mediaText(c.media))),
    sheetRow(s.name, `Total ${s.name.toUpperCase()}`, s.subtotal,
      shifts.map((shift) => metrics(s.channels.flatMap((c) => c.children.filter((r) => r.shift === shift)))), ''),
  ])
}
