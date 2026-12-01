import { describe, expect, it } from 'vitest'
import { SALES_KEYS, SALES_LINES, dayTotals, emptyUnits, nextShift, removableShift, shiftReport, unitsTotal } from '@/features/goals/sales'

// Spec 041 paso 2 (RF-15, H5, H6, H8.1): el turno lo decide el orden; las tarjetas muestran el formato del reporte.
const loaded = { total: 1 }

describe('turno por orden (spec 041 paso 2)', () => {
  it('sin nada, toca la mañana; con mañana, la tarde; con los dos, nada', () => {
    expect(nextShift({ morning: null, afternoon: null })).toBe('morning')
    expect(nextShift({ morning: loaded, afternoon: null })).toBe('afternoon')
    expect(nextShift({ morning: loaded, afternoon: loaded })).toBeNull()
  })

  it('solo se quita el último reporte cargado', () => {
    expect(removableShift({ morning: null, afternoon: null })).toBeNull()
    expect(removableShift({ morning: loaded, afternoon: null })).toBe('morning')
    expect(removableShift({ morning: loaded, afternoon: loaded })).toBe('afternoon')
  })
})

describe('formato del reporte (RF-15)', () => {
  const u = { ...emptyUnits(), phones_credit: 8, appliances_credit: 10, small_appliances_credit: 1, small_appliances_cash: 1 }

  it('título con el turno y el total', () => {
    expect(shiftReport('morning', u)).toMatchObject({ title: 'VENTAS DE LA MAÑANA', total: 20 })
    expect(shiftReport('afternoon', emptyUnits())).toMatchObject({ title: 'VENTAS DE LA TARDE', total: 0 })
  })

  it('las 6 líneas en el orden del WhatsApp', () => {
    expect(shiftReport('morning', u).rows).toEqual([
      { key: 'phones_credit', label: 'CELULARES CRÉDITO', value: 8 },
      { key: 'phones_cash', label: 'CELULARES AL CONTADO', value: 0 },
      { key: 'appliances_credit', label: 'ELECTRODOMÉSTICOS CRÉDITO', value: 10 },
      { key: 'appliances_cash', label: 'ELECTRODOMÉSTICOS AL CONTADO', value: 0 },
      { key: 'small_appliances_credit', label: 'ELECTRO MENOR CRÉDITO', value: 1 },
      { key: 'small_appliances_cash', label: 'ELECTRO MENOR AL CONTADO', value: 1 },
    ])
  })
})

describe('todo cuadra (H8.1)', () => {
  it('mañana + tarde = total del día, por línea y forma de pago, con cualquier carga', () => {
    // Números variados para que un error de suma no pase por casualidad.
    const morning = Object.fromEntries(SALES_KEYS.map((k, i) => [k, i * 3 + 1])) as ReturnType<typeof emptyUnits>
    const afternoon = Object.fromEntries(SALES_KEYS.map((k, i) => [k, 7 - i])) as ReturnType<typeof emptyUnits>
    const t = dayTotals(morning, afternoon)
    for (const line of SALES_LINES) {
      for (const pay of ['credit', 'cash'] as const) {
        const key = `${line}_${pay}` as const
        expect(t.lines[line][pay]).toBe(morning[key] + afternoon[key])
      }
      expect(t.lines[line].total).toBe(t.lines[line].credit + t.lines[line].cash)
    }
    const byLines = SALES_LINES.reduce((acc, l) => acc + t.lines[l].total, 0)
    expect(t.total).toBe(byLines)
    expect(t.total).toBe(unitsTotal(morning) + unitsTotal(afternoon))
    expect(t.total).toBe(t.morning + t.afternoon)
  })
})
