import { fmtDate } from '@/features/prospects/format'

export type PerfRow = {
  branch_id: number
  branch_name: string
  strategy: string
  channel_id: number
  channel: string
  subchannel_id: number | null
  subchannel: string | null
  tasks: number
  person_shifts: number
  goal: number | null
  result: number | null
  captures: number
  sales: number
  maturing: number
  median_days_to_sale: number | null
  last_used: string | null
  uses_recent: number
  uses_previous: number
}
export type GroupBy = 'channel' | 'subchannel' | 'branch'
export type Pace = { branch_name: string; per_day: number }
export type PerformanceAlert = {
  kind: 'abandoned_winner' | 'effort_no_sales' | 'dropping' | 'pace'
  severity: 'high' | 'medium' | 'info'
  text: string
  branch: string
  subject: string
}
export const MIN_CAPTURES = 20
export const shortDate = (day: string) => fmtDate(`${day}T12:00:00-04:00`).slice(0, 5)

export function fmtShifts(n: number): string {
  return String(Number(n.toFixed(2)))
}

export function rates(r: PerfRow) {
  const enough = r.captures >= MIN_CAPTURES
  return {
    salesPerShift: enough && r.person_shifts > 0 ? Number((r.sales / r.person_shifts).toFixed(2)) : null,
    conversion: enough ? Number(((100 * r.sales) / r.captures).toFixed(1)) : null,
    enough,
  }
}

export function groupRows(rows: PerfRow[], by: GroupBy) {
  const groups = new Map<
    string,
    { row: PerfRow; source_rows: number; weightedDays: number; salesWithMedian: number }
  >()
  for (const row of rows) {
    const key = JSON.stringify([
      row.branch_id,
      ...(by === 'branch' ? [] : [row.strategy, row.channel_id]),
      ...(by === 'subchannel' ? [row.subchannel_id] : []),
    ])
    const group = groups.get(key)
    const salesWithMedian = row.median_days_to_sale !== null && row.sales > 0 ? row.sales : 0
    const weightedDays = (row.median_days_to_sale ?? 0) * salesWithMedian
    if (!group) {
      groups.set(key, {
        row: {
          ...row,
          ...(by !== 'subchannel' ? { subchannel: null, subchannel_id: null } : {}),
          ...(by === 'branch' ? { channel: 'Todas las actividades', channel_id: 0, strategy: '' } : {}),
        },
        source_rows: 1,
        weightedDays,
        salesWithMedian,
      })
      continue
    }
    group.source_rows += 1
    group.weightedDays += weightedDays
    group.salesWithMedian += salesWithMedian
    const current = group.row
    for (const field of [
      'tasks',
      'person_shifts',
      'captures',
      'sales',
      'maturing',
      'uses_recent',
      'uses_previous',
    ] as const)
      current[field] += row[field]
    for (const field of ['goal', 'result'] as const) {
      current[field] =
        current[field] === null && row[field] === null ? null : (current[field] ?? 0) + (row[field] ?? 0)
    }
    if (row.last_used && (!current.last_used || row.last_used > current.last_used))
      current.last_used = row.last_used
  }
  return [...groups.values()].map(({ row, source_rows, weightedDays, salesWithMedian }) => ({
    ...row,
    source_rows,
    median_days_to_sale: salesWithMedian > 0 ? Number((weightedDays / salesWithMedian).toFixed(1)) : null,
  }))
}

export function sortRows<T extends PerfRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const ar = rates(a)
    const br = rates(b)
    return (
      Number(br.enough) - Number(ar.enough) ||
      (br.salesPerShift ?? -1) - (ar.salesPerShift ?? -1) ||
      b.captures - a.captures
    )
  })
}

export function maturity(data: { mature_from: string; mature: boolean }) {
  return {
    mature: data.mature,
    label: data.mature
      ? ''
      : `Datos en maduración: confiables desde el ${shortDate(data.mature_from)}. Hasta entonces, no tomes decisiones con estos números.`,
  }
}

export function performanceAlerts(rows: PerfRow[], today: string, pace: Pace[]): PerformanceAlert[] {
  const channels = groupRows(rows, 'channel')
  const winners = sortRows(channels.filter((r) => rates(r).salesPerShift !== null && r.sales > 0))
  const alerts: PerformanceAlert[] = []
  for (const r of channels) {
    const prefix = `${r.branch_name} · ${r.channel}`
    const days = r.last_used ? Math.round((Date.parse(today) - Date.parse(r.last_used)) / 86400000) : 0
    if (
      days > 7 &&
      winners
        .filter((w) => w.branch_id === r.branch_id)
        .slice(0, 3)
        .includes(r)
    ) {
      alerts.push({
        kind: 'abandoned_winner',
        branch: r.branch_name,
        subject: r.channel,
        severity: 'high',
        text: `${prefix}: ${r.sales} ventas en el período (de las que más venden) y no se hace hace ${days} días.`,
      })
    }
    if (r.person_shifts >= 10 && r.captures - r.maturing >= MIN_CAPTURES && r.sales === 0) {
      alerts.push({
        kind: 'effort_no_sales',
        branch: r.branch_name,
        subject: r.channel,
        severity: 'medium',
        text: `${prefix}: ${fmtShifts(r.person_shifts)} turnos y ${r.captures} captados, 0 ventas.`,
      })
    }
    if (r.uses_previous >= 4 && r.uses_recent <= r.uses_previous / 2) {
      alerts.push({
        kind: 'dropping',
        branch: r.branch_name,
        subject: r.channel,
        severity: 'medium',
        text: `${prefix}: bajó de ${r.uses_previous} a ${r.uses_recent} ${r.uses_recent === 1 ? 'vez' : 'veces'} (últimas 2 semanas).`,
      })
    }
  }
  for (const p of pace.filter((p) => p.per_day > 0)) {
    const best = winners
      .filter((r) => r.branch_name === p.branch_name)
      .slice(0, 2)
      .map((r) => r.channel)
    alerts.push({
      kind: 'pace',
      branch: p.branch_name,
      subject: '',
      severity: 'info',
      text: `${p.branch_name}: para llegar a la meta del mes faltan ${p.per_day} ${p.per_day === 1 ? 'venta' : 'ventas'} por día.${best.length ? ` Lo que más vende: ${best.join(', ')}.` : ''}`,
    })
  }
  const order = { high: 0, medium: 1, info: 2 }
  return alerts.sort((a, b) => order[a.severity] - order[b.severity] || a.text.localeCompare(b.text, 'es'))
}

export function monthlyPace(rows: { branch_name: string; daily_target: number | null }[]): Pace[] {
  const totals = new Map<string, number>()
  for (const r of rows) totals.set(r.branch_name, (totals.get(r.branch_name) ?? 0) + (r.daily_target ?? 0))
  return [...totals].map(([branch_name, per_day]) => ({ branch_name, per_day }))
}

