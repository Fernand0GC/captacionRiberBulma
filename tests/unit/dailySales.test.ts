import { describe, expect, it } from 'vitest'
import {
  SALES_KEYS,
  SALES_LINES,
  SALES_LINE_LABEL,
  auditText,
  dayTotals,
  emptyUnits,
  salesKey,
  unitsTotal,
  type SalesUnits,
} from '@/features/goals/sales'

// Spec 041, RF-06: la encargada carga mañana y tarde por línea y forma de pago; el día suma los dos turnos.
const morning: SalesUnits = {
  phones_credit: 8,
  phones_cash: 0,
  appliances_credit: 10,
  appliances_cash: 0,
  small_appliances_credit: 1,
  small_appliances_cash: 1,
}

describe('ventas del día (spec 041)', () => {
  it('las 6 claves en el orden del reporte de WhatsApp', () => {
    expect(SALES_LINES).toEqual(['phones', 'appliances', 'small_appliances'])
    expect(SALES_KEYS).toEqual([
      'phones_credit',
      'phones_cash',
      'appliances_credit',
      'appliances_cash',
      'small_appliances_credit',
      'small_appliances_cash',
    ])
    expect(salesKey('small_appliances', 'cash')).toBe('small_appliances_cash')
  })

  it('etiquetas como las escriben las encargadas', () => {
    expect(SALES_LINE_LABEL).toEqual({ phones: 'CELULARES', appliances: 'ELECTRODOMÉSTICOS', small_appliances: 'ELECTRO MENOR' })
  })

  it('«Ventas de la mañana» es la suma de los 6 números', () => {
    expect(unitsTotal(morning)).toBe(20)
    expect(unitsTotal(null)).toBe(0)
    expect(unitsTotal(emptyUnits())).toBe(0)
    expect(Object.keys(emptyUnits())).toEqual([...SALES_KEYS])
  })

  it('el total del día suma mañana y tarde por línea', () => {
    const afternoon = { ...emptyUnits(), phones_cash: 5, appliances_credit: 2 }
    const t = dayTotals(morning, afternoon)
    expect(t.morning).toBe(20)
    expect(t.afternoon).toBe(7)
    expect(t.total).toBe(27)
    expect(t.lines.phones).toEqual({ credit: 8, cash: 5, total: 13 })
    expect(t.lines.appliances).toEqual({ credit: 12, cash: 0, total: 12 })
    expect(t.lines.small_appliances).toEqual({ credit: 1, cash: 1, total: 2 })
  })

  it('sin turnos cargados, todo en 0', () => {
    const t = dayTotals(null, null)
    expect(t.total).toBe(0)
    expect(t.lines.phones).toEqual({ credit: 0, cash: 0, total: 0 })
  })

  it('quién cargó y quién corrigió', () => {
    expect(auditText(null)).toBeNull()
    expect(auditText({ created_by_name: 'Ana', updated_by_name: 'Ana' })).toBe('Cargado por Ana')
    expect(auditText({ created_by_name: 'Ana', updated_by_name: 'Jefe' })).toBe('Cargado por Ana · corregido por Jefe')
  })
})
