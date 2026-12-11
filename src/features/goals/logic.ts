import type { ChannelGoal, DayGoals, MonthlyRow, ShownGoalKey } from './api'
import type { SalesLine } from './sales'

const SHOWN_GOAL_KEYS: ShownGoalKey[] = ['captures', 'contacts', 'potential', 'sales', 'shares']

export function shownGoalKeys(data: DayGoals): ShownGoalKey[] {
  return SHOWN_GOAL_KEYS.filter((key) => data.goals[key] !== null && data.goals[key] !== undefined)
}

export function sharesOnGoal(data: DayGoals): number {
  const total = data.actuals.shares ?? 0
  if (!data.by_channel?.length) return total

  let onGoal = 0
  for (const row of data.by_channel) {
    // Las versiones anteriores de la RPC solo informan el total realizado.
    if (row.share_result_on_goal == null) return total
    onGoal += row.share_result_on_goal
  }
  return onGoal
}

export function todaySubtitle(data: DayGoals): string {
  let subtitle = data.adjusted ? 'Meta ajustada' : 'Meta base'
  if (data.note) subtitle += ` · ${data.note}`
  if (data.captures_from_plan) subtitle += ' · Captaciones desde la Planificación'
  return subtitle
}

export function channelBreakdown(rows: ChannelGoal[]) {
  if (rows.length === 0) return null

  const withPct = (row: ChannelGoal): ChannelGoal & { pct: string } => ({
    ...row,
    pct: row.goal === 0 ? '—' : `${Math.round(((row.result_on_goal ?? row.result) / row.goal) * 100)}%`,
  })
  const total = rows.reduce<ChannelGoal>(
    (sum, row) => ({
      channel: 'Total',
      goal: sum.goal + row.goal,
      result: sum.result + row.result,
      share_goal: sum.share_goal + row.share_goal,
      share_result: sum.share_result + row.share_result,
    }),
    { channel: 'Total', goal: 0, result: 0, share_goal: 0, share_result: 0 },
  )

  return {
    rows: rows.map((row) => withPct(row)),
    total: {
      ...total,
      pct:
        total.goal === 0
          ? '—'
          : `${Math.round((rows.reduce((sum, row) => sum + (row.result_on_goal ?? row.result), 0) / total.goal) * 100)}%`,
    },
    showShares: rows.some((row) => row.share_goal > 0 || (row.share_goal_na ?? 0) > 0),
  }
}

export type MonthlyTotals = {
  goal: number | null
  sales: number
  salesCredit: number
  salesCash: number
  systemSales: number
  remaining: number | null
  pct: number | null
  dailyTarget: number | null
}

/**
 * Totaliza la tabla mensual. Meta, Saldo, Avance y Obj. por día solo
 * consideran las líneas que tienen meta: una línea sin meta no suma 0 a la meta
 * ni infla el avance, y lo que una línea vende de más no tapa el saldo de otra.
 */
export function monthlyTotals(rows: MonthlyRow[]): MonthlyTotals {
  const sum = (list: MonthlyRow[], pick: (row: MonthlyRow) => number) =>
    list.reduce((total, row) => total + pick(row), 0)
  const withGoal = rows.filter((row) => row.goal !== null)
  const goal = withGoal.length > 0 ? sum(withGoal, (row) => row.goal ?? 0) : null
  const withTarget = rows.filter((row) => row.daily_target !== null)

  return {
    goal,
    sales: sum(rows, (row) => row.sales),
    salesCredit: sum(rows, (row) => row.sales_credit),
    salesCash: sum(rows, (row) => row.sales_cash),
    systemSales: sum(rows, (row) => row.system_sales),
    remaining: goal !== null ? sum(withGoal, (row) => row.remaining) : null,
    pct: goal ? Math.round((sum(withGoal, (row) => row.sales) / goal) * 100) : null,
    dailyTarget: withTarget.length > 0 ? sum(withTarget, (row) => row.daily_target ?? 0) : null,
  }
}

export type LineFilter = SalesLine | 'all'

/** Filas de la tabla mensual para la línea elegida ('all' = todas). */
export function filterByLine(rows: MonthlyRow[], line: LineFilter): MonthlyRow[] {
  return line === 'all' ? rows : rows.filter((row) => row.line === line)
}

export function channelGoalText(row: ChannelGoal | undefined): string {
  if (!row) return '—'
  return row.goal === 0 && (row.goal_na ?? 0) > 0 ? 'No corresponde' : String(row.goal)
}
