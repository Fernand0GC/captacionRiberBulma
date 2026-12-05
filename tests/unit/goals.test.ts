import { describe, expect, it } from 'vitest'
import { filterByLine, monthlyTotals, shownGoalKeys, todaySubtitle } from '@/features/goals/logic'
import { monthName } from '@/features/goals/exportMonthly'
import type { DayGoals, MonthlyRow } from '@/features/goals/api'

// Spec 034, criterio 6: la tarjeta «Hoy» muestra Compartidas cuando hay meta y avisa si Captaciones sale de la
// Planificación.
const base: DayGoals = {
  day: '2026-11-27',
  adjusted: false,
  note: null,
  captures_from_plan: false,
  by_channel: [],
  goals: { captures: 20, contacts: null, potential: 5, sales: 2, shares: null },
  actuals: { captures: 3, contacts: 0, potential: 1, sales: 0, shares: 0 },
}

describe('shownGoalKeys', () => {
  it('solo las metas que tienen valor, en orden; Compartidas al final', () => {
    expect(shownGoalKeys(base)).toEqual(['captures', 'potential', 'sales'])
    expect(shownGoalKeys({ ...base, goals: { ...base.goals, shares: 15 } })).toEqual([
      'captures',
      'potential',
      'sales',
      'shares',
    ])
  })
})

describe('todaySubtitle', () => {
  it('meta base o ajustada, como antes', () => {
    expect(todaySubtitle(base)).toBe('Meta base')
    expect(todaySubtitle({ ...base, adjusted: true, note: 'feria' })).toBe('Meta ajustada · feria')
  })

  it('agrega «Captaciones desde la Planificación»', () => {
    expect(todaySubtitle({ ...base, captures_from_plan: true })).toBe('Meta base · Captaciones desde la Planificación')
    expect(todaySubtitle({ ...base, adjusted: true, note: null, captures_from_plan: true })).toBe(
      'Meta ajustada · Captaciones desde la Planificación',
    )
  })
})

// Totalizado de la pestaña Mensuales.
const row = (over: Partial<MonthlyRow>): MonthlyRow => ({
  branch_id: 1,
  branch_name: 'RURRE',
  line: 'phones',
  goal: null,
  sales: 0,
  sales_credit: 0,
  sales_cash: 0,
  system_sales: 0,
  remaining: 0,
  days_left: 10,
  daily_target: null,
  ...over,
})

describe('monthlyTotals', () => {
  it('sin metas suma los conteos y deja meta, saldo, avance y objetivo vacíos', () => {
    const t = monthlyTotals([
      row({ sales: 3, sales_credit: 3, system_sales: 1 }),
      row({ line: 'appliances', sales: 1, sales_credit: 1 }),
      row({ branch_id: 2, branch_name: 'COBIJA', sales: 2, sales_cash: 2, system_sales: 2 }),
    ])
    expect(t).toEqual({
      goal: null,
      sales: 6,
      salesCredit: 4,
      salesCash: 2,
      systemSales: 3,
      remaining: null,
      pct: null,
      dailyTarget: null,
    })
  })

  it('con metas parciales, el avance solo cuenta las líneas con meta', () => {
    const t = monthlyTotals([
      row({ goal: 10, sales: 5, remaining: 5, daily_target: 1 }),
      row({ line: 'appliances', sales: 20 }),
    ])
    expect(t.goal).toBe(10)
    expect(t.sales).toBe(25)
    expect(t.remaining).toBe(5)
    expect(t.pct).toBe(50)
    expect(t.dailyTarget).toBe(1)
  })

  it('lo vendido de más en una línea no tapa el saldo de otra', () => {
    const t = monthlyTotals([
      row({ goal: 10, sales: 15, remaining: 0 }),
      row({ line: 'appliances', goal: 10, sales: 2, remaining: 8, daily_target: 1 }),
    ])
    expect(t.goal).toBe(20)
    expect(t.remaining).toBe(8)
    expect(t.pct).toBe(85)
    expect(t.dailyTarget).toBe(1)
  })

  it('sin filas devuelve ceros', () => {
    expect(monthlyTotals([]).sales).toBe(0)
  })
})

describe('filterByLine', () => {
  const rows = [
    row({ line: 'phones', sales: 3 }),
    row({ line: 'appliances', sales: 1 }),
    row({ branch_id: 2, branch_name: 'COBIJA', line: 'phones', sales: 2 }),
  ]

  it('«Todas» deja todas las filas', () => {
    expect(filterByLine(rows, 'all')).toHaveLength(3)
  })

  it('una línea deja solo sus filas y el Total responde cuántas se vendieron', () => {
    const phones = filterByLine(rows, 'phones')
    expect(phones.map((r) => r.branch_name)).toEqual(['RURRE', 'COBIJA'])
    expect(monthlyTotals(phones).sales).toBe(5)
  })
})

describe('monthName', () => {
  it('muestra el mes en español sin «de»', () => {
    expect(monthName('2026-12')).toBe('diciembre 2026')
  })
})
