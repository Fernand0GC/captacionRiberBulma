import { formatDay } from '@/features/transit/logic'

export function cutoverNotice(today: string, lastDay: string): string | null {
  return today > lastDay
    ? `Falta conectar el sistema nuevo. Los datos llegan hasta el ${formatDay(lastDay)}.`
    : null
}

export const labels = {
  phone: 'Celular nuevo',
  phone_used: 'Celular seminuevo',
  major: 'Electro mayor',
  minor: 'Electro menor',
  appliance_used: 'Electro seminuevo',
}
export const names = { phones: 'Celulares', appliances: 'Electro mayor y seminuevo', small: 'Electro menor' }
type Class = keyof typeof labels
export type Line = keyof typeof names
type Main = Exclude<Line, 'small'>
type Pair = Record<Main, number>
type Units = Record<Line, number>
type Payment = { credit: number; cash: number }
type Branch = { id: number; name: string }
export type SaleTuple = [number, string, Class, number, number]
export type NightBranch = Branch & {
  read_at: string | null
  failed_at: string | null
  stock: Record<Class, number> | null
  warranty: Pair | null
  transit: Pair
  held: Pair | null
  held_last: string | null
  goals: Record<Main, number | null>
  manual: Units | null
}
export type NightData = {
  day: string
  today: string
  last_day: string
  transit_ready: boolean
  branches: NightBranch[]
  sales: SaleTuple[]
}
type Top = { branch_id: number; month: string; class: Class; name: string; units: number }
type Scope = (Branch & { ready: string[] })[]
export type Comparison = { day: string; months: string[]; branches: Scope; sales: SaleTuple[]; top: Top[] }

export const classes = Object.keys(labels) as Class[]
export const lines = Object.keys(names) as Line[]
const main = ['phones', 'appliances'] as const
const lineOf: Record<Class, Line> = {
  phone: 'phones',
  phone_used: 'phones',
  major: 'appliances',
  appliance_used: 'appliances',
  minor: 'small',
}
const byClass = <T>(fn: (key: Class) => T) =>
  Object.fromEntries(classes.map((k) => [k, fn(k)])) as Record<Class, T>
const byLine = <T>(fn: (key: Line) => T) => ({
  phones: fn('phones'),
  appliances: fn('appliances'),
  small: fn('small'),
})
const pair = <T>(fn: (key: Main) => T) => ({ phones: fn('phones'), appliances: fn('appliances') })
const sum = <T>(rows: T[], fn: (row: T) => number) => rows.reduce((n, r) => n + fn(r), 0)
const units = (p: Payment) => p.credit + p.cash
const shift = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10)
const payment = (sales: SaleTuple[]) => ({ credit: sum(sales, (s) => s[3]), cash: sum(sales, (s) => s[4]) })
const group = (sales: SaleTuple[], line: Line) => sales.filter((s) => lineOf[s[2]] === line)

export function weekGoals(goal: number) {
  const cuts = [0, 3, 7, 9, 10].map((n) => Math.round((goal * n) / 10))
  return cuts.slice(1).map((n, i) => n - cuts[i]!)
}

function progress(branches: NightBranch[], sales: SaleTuple[], line: Main) {
  const eligible = branches.filter((b) => b.goals[line] !== null)
  if (!eligible.length) return null
  const targets = eligible.map((b) => weekGoals(b.goals[line]!))
  const goal = sum(eligible, (b) => b.goals[line]!)
  const counted = group(sales, line).filter((s) => eligible.some((b) => b.id === s[0]))
  const done = sum(counted, (s) => s[3])
  const ends = [6, 13, 20, 31]
  const weeks = ends.map((end, i) => ({
    goal: sum(targets, (t) => t[i]!),
    done: sum(counted, (s) => {
      const d = Number(s[1].slice(-2))
      return d > (ends[i - 1] ?? 0) && d <= end ? s[3] : 0
    }),
  }))
  return { goal, done, missing: Math.max(0, goal - done), weeks }
}

function figures(branches: NightBranch[], sales: SaleTuple[], date: string) {
  const start = date.slice(0, 7) + '-01'
  const previous = shift(start, -1).slice(0, 7)
  const since = shift(date, -13)
  const month = sales.filter((s) => s[1] >= start)
  const day = month.filter((s) => s[1] === date)
  const breakdown = (rows: SaleTuple[]) => byClass((c) => payment(rows.filter((s) => s[2] === c)))
  const stock = byClass((c) => sum(branches, (b) => b.stock![c]))
  const stockDays = byLine((line) => {
    const sold = units(
      payment(
        group(
          sales.filter((s) => s[1] >= since),
          line,
        ),
      ),
    )
    const available = sum(classes, (c) => (lineOf[c] === line ? stock[c] : 0))
    return sold ? Math.round((140 * available) / sold) / 10 : null
  })
  const system = byLine((line) => units(payment(group(day, line))))
  const loaded = branches.every((b) => b.manual)
    ? byLine((line) => sum(branches, (b) => b.manual![line]))
    : null
  return {
    day: breakdown(day),
    month: breakdown(month),
    stock,
    stockDays,
    lowStock: byLine((line) => stockDays[line] !== null && stockDays[line] < 7),
    previous: pair((line) =>
      units(
        payment(
          group(
            sales.filter((s) => s[1].startsWith(previous)),
            line,
          ),
        ),
      ),
    ),
    goals: pair((line) => progress(branches, month, line)),
    manual: { system, loaded, differs: !loaded || lines.some((l) => loaded[l] !== system[l]) },
    warranty: pair((l) => sum(branches, (b) => b.warranty![l])),
    transit: pair((l) => sum(branches, (b) => b.transit[l])),
    held: branches.every((b) => b.held) ? pair((l) => sum(branches, (b) => b.held![l])) : null,
  }
}

export function buildReport(data: NightData) {
  const { branches, day } = data
  const ids = new Set(branches.map((b) => b.id))
  const sales = data.sales.filter((s) => ids.has(s[0]) && s[1] <= day)
  const rows = branches.map((b) => {
    const { id, name } = b
    if (!b.read_at || !b.stock || !b.warranty) return { id, name, noData: true as const }
    return {
      id,
      name,
      noData: false as const,
      readAt: b.read_at,
      failedAt: b.failed_at,
      heldLast: b.held_last,
      ...figures(
        [b],
        sales.filter((s) => s[0] === id),
        day,
      ),
    }
  })
  return {
    day,
    rows,
    ...readings(branches),
    missingHeld: branches.filter((b) => !b.held).length,
    transitReady: data.transit_ready,
    disconnected: data.today > data.last_day,
    withoutGoal: pair((l) => branches.filter((b) => b.goals[l] === null).map((b) => b.name)),
    total: rows.length && rows.every((r) => !r.noData) ? figures(branches, sales, day) : null,
  }
}

function periods(data: Comparison) {
  return { july: '2026-07', november: '2026-11', current: data.day.slice(0, 7) }
}
export function available(branches: Scope, month: string) {
  return branches.length > 0 && branches.every((b) => b.ready.includes(month))
}
function periodSales(data: Comparison, branches: Scope, month: string, line: Line) {
  const ids = new Set(branches.map((b) => b.id))
  return group(data.sales, line).filter((s) => ids.has(s[0]) && s[1].startsWith(month))
}

export function buildComparison(data: Comparison) {
  const months = periods(data)
  const compare = (branches: Scope) =>
    byLine((line) => {
      const sales = (month: string) =>
        available(branches, month)
          ? payment(
              periodSales(data, branches, month, line).filter((s) => s[1].slice(-2) <= data.day.slice(-2)),
            )
          : null
      const july = sales(months.july),
        november = sales(months.november),
        current = sales(months.current)
      const change = (base: Payment | null) =>
        current && base && units(base)
          ? Math.round(((units(current) - units(base)) * 1000) / units(base)) / 10
          : null
      return { july, november, current, vsJuly: change(july), vsNovember: change(november) }
    })
  return {
    rows: data.branches.map((b) => ({ id: b.id, name: b.name, ...compare([b]) })),
    total: data.branches.length ? compare(data.branches) : null,
  }
}

export function cumulative(data: Comparison, line: Line, mode: 'daily' | 'cumulative') {
  const months = periods(data)
  function series(month: string) {
    const length =
      month === months.current
        ? Number(data.day.slice(-2))
        : new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(-2)), 0)).getUTCDate()
    const ready = available(data.branches, month)
    const sales = periodSales(data, data.branches, month, line)
    let total = 0
    return Array.from({ length }, (_, i) => {
      if (!ready) return null
      const daily = units(payment(sales.filter((s) => Number(s[1].slice(-2)) === i + 1)))
      total += daily
      return mode === 'daily' ? daily : total
    })
  }
  return { july: series(months.july), november: series(months.november), current: series(months.current) }
}

export function topSellers(top: Top[], month: string, line: Line, mode: 'model' | 'brand' | 'type') {
  const sums = new Map<string, number>()
  for (const row of top) {
    if (row.month !== month || lineOf[row.class] !== line) continue
    const name = mode === 'brand' ? row.name.split(' ')[0]! : mode === 'type' ? labels[row.class] : row.name
    sums.set(name, (sums.get(name) ?? 0) + row.units)
  }
  return [...sums]
    .map(([name, units]) => ({ name, units }))
    .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name))
}

type Figures = ReturnType<typeof figures>
export type Report = ReturnType<typeof buildReport>
export type Value = number | string | null | undefined
type Metric = [string, (r: Figures) => Value]
type Group = { title: string; columns: Metric[] }
type Section = { id: string; title: string; groups: Group[]; note?: string }

export function summary(report: Report) {
  const r = report.total
  const combined = (pair: Pair | null | undefined) => (pair ? pair.phones + pair.appliances : null)
  return [
    ...lines.map((l) => ({ label: names[l], value: r?.manual.system[l] })),
    { label: 'En tránsito', value: combined(r?.transit) },
    { label: 'En cobros', value: combined(r?.held) },
  ]
}

function readings(branches: NightBranch[]) {
  const times = (key: 'read_at' | 'failed_at') =>
    branches.flatMap((b) => (b[key] ? [b[key]] : [])).sort((a, b) => Date.parse(a) - Date.parse(b))
  return { oldest: times('read_at')[0], failed: times('failed_at').at(-1) }
}

export function sections(report: Report): Section[] {
  const sales = (period: 'day' | 'month'): Group[] =>
    classes.map((c) => ({
      title: labels[c],
      columns: [
        ['Crédito', (r) => r[period][c].credit],
        ['Contado', (r) => r[period][c].cash],
      ],
    }))
  const daily = sales('day')
  const differences = report.rows.flatMap((r) =>
    !r.noData && r.manual.loaded && r.manual.differs ? [r.name] : [],
  )
  const unloaded = report.rows.flatMap((r) => (!r.noData && !r.manual.loaded ? [r.name] : []))
  const notices = [
    differences.length ? 'La carga manual difiere del sistema en ' + differences.join(', ') + '.' : '',
    unloaded.length ? 'Sin carga manual en ' + unloaded.join(', ') + '.' : '',
  ].filter(Boolean)
  if (notices.length) {
    for (const l of lines)
      daily.push({
        title: names[l],
        columns: [
          ['Sistema', (r) => r.manual.system[l]],
          ['Cargado a mano', (r) => r.manual.loaded?.[l]],
        ],
      })
  }
  const inventory = (key: 'transit' | 'held' | 'warranty', title: string): Group => ({
    title,
    columns: main.map((l) => [l === 'phones' ? 'Celulares' : 'Electro', (r) => r[key]?.[l]]),
  })
  const week = [6, 13, 20, 31].findIndex((end) => Number(report.day.slice(-2)) <= end)
  const goals = main.map((l): Section => {
    const missing = report.withoutGoal[l]
    return {
      id: l,
      title: 'Meta a crédito · ' + names[l],
      note: missing.length ? 'Sin meta: ' + missing.join(', ') : undefined,
      groups: [
        {
          title: 'Mes',
          columns: [
            ['Meta', (r) => r.goals[l]?.goal],
            ['Lleva', (r) => r.goals[l]?.done],
            ['Falta', (r) => r.goals[l]?.missing],
            [
              '%',
              (r) => {
                const g = r.goals[l]
                return g?.goal ? Math.round((g.done * 1000) / g.goal) / 10 : null
              },
            ],
          ],
        },
        ...[0, 1, 2, 3].map((i): Group => ({
          title: 'Semana ' + (i + 1) + (i === week ? ' · en curso' : ''),
          columns: [
            ['Meta', (r) => r.goals[l]?.weeks[i]?.goal],
            ['Lleva', (r) => r.goals[l]?.weeks[i]?.done],
          ],
        })),
      ],
    }
  })
  return [
    {
      id: 'ventas',
      title: 'Ventas del día',
      groups: daily,
      note: notices.length ? notices.join(' ') + ' El reporte usa las ventas del sistema.' : undefined,
    },
    {
      id: 'stock',
      title: 'Existencias, en tránsito, en cobros y garantía',
      note: report.transitReady ? undefined : 'En tránsito · Compras todavía no marcó «Listo».',
      groups: [
        { title: 'Existencias', columns: classes.map((c) => [labels[c], (r) => r.stock[c]]) },
        inventory('transit', 'En tránsito'),
        inventory('held', 'En cobros'),
        inventory('warranty', 'Garantía'),
      ],
    },
    {
      id: 'mes',
      title: 'Acumulado del mes',
      groups: [
        ...sales('month'),
        { title: 'Mes anterior', columns: main.map((l) => [names[l], (r) => r.previous[l]]) },
      ],
    },
    ...goals,
  ]
}

export function reportSheet(report: Report) {
  const columns = sections(report).flatMap((section) =>
    section.groups.flatMap((group) =>
      group.columns.map(([label, get]) => ({
        title: [section.id === 'stock' ? '' : section.title, group.title, label].filter(Boolean).join(' · '),
        get,
      })),
    ),
  )
  for (const line of lines)
    columns.push({ title: 'Días de stock · ' + names[line], get: (r) => r.stockDays[line] })
  const cells = (r: Figures | null) => columns.map(({ get }) => (r && get(r)) ?? 'Sin dato')
  return {
    headers: ['Sucursal', ...columns.map((c) => c.title), 'Hora de lectura', 'Última carga en cobros'],
    rows: report.rows.map((r) => [
      r.name,
      ...cells(r.noData ? null : r),
      r.noData ? 'Sin dato' : r.readAt,
      r.noData ? 'Sin dato' : (r.heldLast ?? 'Sin dato'),
    ]),
    total: report.total ? ['Total', ...cells(report.total), report.oldest ?? 'Sin dato', 'Sin dato'] : null,
  }
}

type Counts = Record<
  | 'initial'
  | 'supplier'
  | 'collections'
  | 'other_branch'
  | 'sold'
  | 'sent'
  | 'adjusted'
  | 'warranty'
  | 'loaned'
  | 'final',
  number
>
type Item = Counts & { class: Class; name: string; balanced: boolean }
export const statuses = {
  closed: 'Cerrado',
  draft: 'En borrador',
  reopen_requested: 'Pide reabrir',
  missing: 'Falta',
  unreadable: 'No se pudo leer',
  not_read: 'Sin lectura',
}
export type Kardex = {
  day: string
  rows: {
    branch_id: number
    name: string
    read_at: string | null
    failed_at: string | null
    source?: 'captacion' | 'riber' | null
    balance_changed?: boolean | null
    differs?: boolean | null
    status: keyof typeof statuses
    closed_by: string | null
    closed_at: string | null
    reopens: number | null
    mismatches: number | null
    classes: Record<Class, Counts> | null
    items: Item[] | null
  }[]
}

export function hasKardex(row: Kardex['rows'][number]) {
  return ['closed', 'draft', 'reopen_requested'].includes(row.status)
}

export function kardexRows(data: Kardex, report: Report) {
  return data.rows.map((k) => {
    const r = report.rows.find((row) => row.id === k.branch_id)
    const valid = hasKardex(k)
    const differences = classes.flatMap((c) => {
      const counts = k.classes?.[c]
      return valid && counts && r && !r.noData
        ? [
            counts.sold == null ? null : counts.sold - units(r.day[c]),
            counts.final == null || r.stock[c] == null ? null : counts.final - r.stock[c],
          ]
        : [null, null]
    })
    return { ...k, reopens: valid ? k.reopens : null, mismatches: valid ? k.mismatches : null, differences }
  })
}
export function equipment(items: Item[]) {
  return [...items]
    .sort((a, b) => Number(a.balanced) - Number(b.balanced))
    .map((i) => ({
      ...i,
      incoming: i.supplier + i.collections + i.other_branch,
    }))
}

export function selectScope(data: NightData, branch?: number) {
  const branches = data.branches.filter((b) => branch === undefined || b.id === branch)
  return buildReport({ ...data, branches })
}
export const decimal = (value: number) => String(value).replace('.', ',')

export function comparisonValues(row: NonNullable<ReturnType<typeof buildComparison>['total']>, line: Line) {
  const { current, july, november, vsJuly, vsNovember } = row[line]
  const figures = (p: Payment | null) => [p?.credit, p?.cash, p ? units(p) : null]
  const change = (n: number | null) =>
    n === null
      ? null
      : n === 0
        ? '0 % · Igual'
        : n > 0
          ? `+${decimal(n)} % · Subió`
          : `${decimal(n)} % · Bajó`
  return [...figures(current), ...figures(july), change(vsJuly), ...figures(november), change(vsNovember)]
}
export function stockValues(r: Figures | null) {
  return lines.map((l) => (r?.lowStock[l] ? `${decimal(r.stockDays[l]!)} · Bajo` : r?.stockDays[l]))
}
