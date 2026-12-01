import { describe, expect, it } from 'vitest'
import { canSetSalesGoals, goalProgress } from '@/features/goals/sales'

// Spec 041 paso 3 (RF-23): meta del día y porcentaje al final de «Ventas del día»; la meta la pone gerencia.
describe('meta del día (spec 041 paso 3)', () => {
  it('avance redondeado y lo que falta', () => {
    expect(goalProgress(30, 25)).toEqual({ pct: 83, remaining: 5, over: 0 })
    expect(goalProgress(30, 30)).toEqual({ pct: 100, remaining: 0, over: 0 })
    expect(goalProgress(3, 2)).toEqual({ pct: 67, remaining: 1, over: 0 })
  })

  it('pasada la meta: más de 100 % y cuánto la superó', () => {
    expect(goalProgress(30, 36)).toEqual({ pct: 120, remaining: 0, over: 6 })
  })

  it('sin meta (null o 0) no hay porcentaje', () => {
    expect(goalProgress(null, 10)).toBeNull()
    expect(goalProgress(0, 10)).toBeNull()
  })

  it('sin ventas todavía: 0 %', () => {
    expect(goalProgress(30, 0)).toEqual({ pct: 0, remaining: 30, over: 0 })
  })
})

describe('quién pone la meta de ventas', () => {
  it('gerente, jefe de ventas y Sistemas sí; la encargada y el campo no', () => {
    expect(canSetSalesGoals('general_manager')).toBe(true)
    expect(canSetSalesGoals('sales_lead')).toBe(true)
    expect(canSetSalesGoals('admin')).toBe(true)
    expect(canSetSalesGoals('branch_manager')).toBe(false)
    expect(canSetSalesGoals('field_supervisor')).toBe(false)
    expect(canSetSalesGoals('field_assistant')).toBe(false)
  })
})
