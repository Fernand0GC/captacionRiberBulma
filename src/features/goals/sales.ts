import type { AppRole } from '@/features/auth/types'

export const SALES_LINES = ['phones', 'appliances', 'small_appliances'] as const
export type SalesLine = (typeof SALES_LINES)[number]
export const SALES_KEYS = [
  'phones_credit',
  'phones_cash',
  'appliances_credit',
  'appliances_cash',
  'small_appliances_credit',
  'small_appliances_cash',
] as const
export type SalesKey = (typeof SALES_KEYS)[number]
export type SalesUnits = Record<SalesKey, number>

export const SALES_LINE_LABEL: Record<SalesLine, string> = {
  phones: 'CELULARES',
  appliances: 'ELECTRODOMÉSTICOS',
  small_appliances: 'ELECTRO MENOR',
}

/** Nombre corto para el filtro de Línea y el título del Excel. */
export const SALES_LINE_NAME: Record<SalesLine, string> = {
  phones: 'Celulares',
  appliances: 'Electrodomésticos',
  small_appliances: 'Electro menor',
}

export function salesKey(line: SalesLine, payment: 'credit' | 'cash'): SalesKey {
  return `${line}_${payment}`
}

export function emptyUnits(): SalesUnits {
  return {
    phones_credit: 0,
    phones_cash: 0,
    appliances_credit: 0,
    appliances_cash: 0,
    small_appliances_credit: 0,
    small_appliances_cash: 0,
  }
}

export function unitsTotal(u: SalesUnits | null): number {
  return u ? SALES_KEYS.reduce((sum, key) => sum + u[key], 0) : 0
}

export function dayTotals(morning: SalesUnits | null, afternoon: SalesUnits | null) {
  const lineTotal = (line: SalesLine) => {
    const credit = (morning?.[salesKey(line, 'credit')] ?? 0) + (afternoon?.[salesKey(line, 'credit')] ?? 0)
    const cash = (morning?.[salesKey(line, 'cash')] ?? 0) + (afternoon?.[salesKey(line, 'cash')] ?? 0)
    return { credit, cash, total: credit + cash }
  }
  return {
    lines: {
      phones: lineTotal('phones'),
      appliances: lineTotal('appliances'),
      small_appliances: lineTotal('small_appliances'),
    },
    morning: unitsTotal(morning),
    afternoon: unitsTotal(afternoon),
    total: unitsTotal(morning) + unitsTotal(afternoon),
  }
}

export function auditText(s: { created_by_name: string; updated_by_name: string } | null): string | null {
  if (!s) return null
  return `Cargado por ${s.created_by_name}${s.created_by_name !== s.updated_by_name ? ` · corregido por ${s.updated_by_name}` : ''}`
}

export type Shift = 'morning' | 'afternoon'

export function nextShift(s: { morning: unknown | null; afternoon: unknown | null }): Shift | null {
  return s.morning === null ? 'morning' : s.afternoon === null ? 'afternoon' : null
}

export function removableShift(s: { morning: unknown | null; afternoon: unknown | null }): Shift | null {
  return s.afternoon !== null ? 'afternoon' : s.morning !== null ? 'morning' : null
}

export function shiftReport(shift: Shift, u: SalesUnits): {
  title: string
  total: number
  rows: { key: SalesKey; label: string; value: number }[]
} {
  return {
    title: shift === 'morning' ? 'VENTAS DE LA MAÑANA' : 'VENTAS DE LA TARDE',
    total: unitsTotal(u),
    rows: SALES_LINES.flatMap((line) =>
      (['credit', 'cash'] as const).map((payment) => ({
        key: salesKey(line, payment),
        label: `${SALES_LINE_LABEL[line]} ${payment === 'credit' ? 'CRÉDITO' : 'AL CONTADO'}`,
        value: u[salesKey(line, payment)],
      })),
    ),
  }
}

export function goalProgress(goal: number | null, sold: number): {
  pct: number
  remaining: number
  over: number
} | null {
  if (goal === null || goal === 0) return null
  return {
    pct: Math.round((sold / goal) * 100),
    remaining: Math.max(goal - sold, 0),
    over: Math.max(sold - goal, 0),
  }
}

export function canSetSalesGoals(role: AppRole): boolean {
  return role === 'sales_lead' || role === 'general_manager' || role === 'admin'
}
