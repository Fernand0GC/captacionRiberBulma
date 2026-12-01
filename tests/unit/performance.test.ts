import { describe, expect, it } from 'vitest'
import { groupRows, maturity, performanceAlerts, rates, sortRows, type PerfRow } from '@/features/performance/logic'

// Spec 043, RF-02: rendimiento por canal (ventas por turno, conversión, maduración y alertas).
const row = (over: Partial<PerfRow> = {}): PerfRow => ({
  branch_id: 5,
  branch_name: 'VERDOLAGO',
  strategy: 'Calle',
  channel_id: 1,
  channel: 'Volantes',
  subchannel_id: null,
  subchannel: null,
  tasks: 10,
  person_shifts: 10,
  goal: null,
  result: null,
  captures: 40,
  sales: 6,
  maturing: 5,
  median_days_to_sale: 4,
  last_used: '2026-12-10',
  uses_recent: 5,
  uses_previous: 5,
  ...over,
})

describe('rates', () => {
  it('ventas por turno (2 decimales) y conversión (1 decimal)', () => {
    expect(rates(row({ sales: 6, person_shifts: 8, captures: 40 }))).toEqual({ salesPerShift: 0.75, conversion: 15, enough: true })
    expect(rates(row({ sales: 1, person_shifts: 3, captures: 30 }))).toEqual({ salesPerShift: 0.33, conversion: 3.3, enough: true })
  })
  it('menos de 20 captados: pocos datos', () => {
    expect(rates(row({ captures: 19 }))).toEqual({ salesPerShift: null, conversion: null, enough: false })
  })
  it('sin turnos: ventas por turno null', () => {
    expect(rates(row({ person_shifts: 0 })).salesPerShift).toBeNull()
  })
})

describe('groupRows', () => {
  const a = row({ subchannel_id: 11, subchannel: 'Semáforos', tasks: 2, person_shifts: 1.5, captures: 10, sales: 2, last_used: '2026-12-01' })
  const b = row({ subchannel_id: 12, subchannel: 'Colegios', tasks: 3, person_shifts: 2, captures: 15, sales: 1, last_used: '2026-12-09' })
  it('por canal: suma subcanales; última vez = la mayor; días a venta = promedio ponderado por ventas', () => {
    const [g] = groupRows([a, { ...b, median_days_to_sale: 10 }], 'channel')
    // a: 2 ventas con mediana 4; b: 1 venta con mediana 10 → (4·2 + 10·1) / 3 = 6.
    expect(g).toMatchObject({ channel: 'Volantes', subchannel: null, tasks: 5, person_shifts: 3.5, captures: 25, sales: 3, last_used: '2026-12-09', median_days_to_sale: 6 })
  })
  it('por canal: sin ventas en el grupo, días a venta null', () => {
    const [g] = groupRows([{ ...a, sales: 0, median_days_to_sale: null }, { ...b, sales: 0, median_days_to_sale: null }], 'channel')
    expect(g?.median_days_to_sale).toBeNull()
  })
  it('corrección 3: tres tercios de turno suman 10,00 al mostrar (no 9,99)', () => {
    const third = (id: number) => row({ subchannel_id: id, subchannel: `S${id}`, person_shifts: 3.3333 })
    const [g] = groupRows([third(1), third(2), third(3)], 'channel')
    expect(g?.person_shifts.toFixed(2)).toBe('10.00')
  })
  it('por subcanal: deja las filas como están', () => {
    expect(groupRows([a, b], 'subchannel')).toHaveLength(2)
  })
  it('por sucursal: una fila por sucursal con «Todas las actividades»', () => {
    const c = row({ branch_id: 7, branch_name: 'TRINIDAD', captures: 5 })
    const out = groupRows([a, b, c], 'branch')
    expect(out.map((r) => `${r.branch_name}:${r.channel}:${r.captures}`)).toEqual(['VERDOLAGO:Todas las actividades:25', 'TRINIDAD:Todas las actividades:5'])
  })
})

describe('sortRows', () => {
  it('ventas por turno desc y «pocos datos» al final por captados', () => {
    const out = sortRows([
      row({ channel: 'Pocos A', captures: 5 }),
      row({ channel: 'Baja', sales: 1, person_shifts: 10 }),
      row({ channel: 'Alta', sales: 8, person_shifts: 4 }),
      row({ channel: 'Pocos B', captures: 12 }),
    ])
    expect(out.map((r) => r.channel)).toEqual(['Alta', 'Baja', 'Pocos B', 'Pocos A'])
  })
})

describe('maturity', () => {
  it('antes de la fecha: aviso con dd/mm', () => {
    expect(maturity({ mature_from: '2026-12-31', mature: false })).toEqual({
      mature: false,
      label: 'Datos en maduración: confiables desde el 31/12. Hasta entonces, no tomes decisiones con estos números.',
    })
  })
  it('desde la fecha: sin aviso', () => {
    expect(maturity({ mature_from: '2026-12-31', mature: true })).toEqual({ mature: true, label: '' })
  })
})

describe('performanceAlerts', () => {
  const today = '2026-12-20'
  it('H3.1 actividad que vende y se abandona (top 3 de la sucursal, sin usar hace más de 7 días)', () => {
    const rows = [
      row({ channel: 'Volantes', sales: 6, person_shifts: 4, last_used: '2026-12-11' }),
      row({ channel: 'Llamadas', channel_id: 4, sales: 2, person_shifts: 10, last_used: '2026-12-19' }),
    ]
    expect(performanceAlerts(rows, today, [])).toMatchObject([
      { kind: 'abandoned_winner', severity: 'high', text: 'VERDOLAGO · Volantes: 6 ventas en el período (de las que más venden) y no se hace hace 9 días.' },
    ])
  })
  it('H3.1 no alerta si tiene pocos datos o se usó hace 7 días o menos', () => {
    expect(performanceAlerts([row({ captures: 10, last_used: '2026-12-01' })], today, [])).toMatchObject([])
    expect(performanceAlerts([row({ last_used: '2026-12-13' })], today, [])).toMatchObject([])
  })
  it('H3.2 mucho esfuerzo, ninguna venta (con captados ya maduros)', () => {
    const r = row({ channel: 'Activación', channel_id: 2, person_shifts: 14, captures: 120, sales: 0, maturing: 30, last_used: '2026-12-19' })
    expect(performanceAlerts([r], today, [])).toMatchObject([
      { kind: 'effort_no_sales', severity: 'medium', text: 'VERDOLAGO · Activación: 14 turnos y 120 captados, 0 ventas.' },
    ])
    expect(performanceAlerts([{ ...r, maturing: 110 }], today, [])).toMatchObject([])
  })
  it('corrección 4: los turnos del texto sin decimales de más (14,9999 → 15; 10,5 → 10.5)', () => {
    const r = row({ channel: 'Activación', channel_id: 2, person_shifts: 14.9999, captures: 120, sales: 0, maturing: 30, last_used: '2026-12-19' })
    expect(performanceAlerts([r], today, [])[0]?.text).toBe('VERDOLAGO · Activación: 15 turnos y 120 captados, 0 ventas.')
    expect(performanceAlerts([{ ...r, person_shifts: 10.5 }], today, [])[0]?.text).toBe('VERDOLAGO · Activación: 10.5 turnos y 120 captados, 0 ventas.')
  })
  it('H3.3 dejando de usarse', () => {
    const r = row({ channel: 'Negociación', channel_id: 3, uses_previous: 6, uses_recent: 1, last_used: '2026-12-19', captures: 5 })
    expect(performanceAlerts([r], today, [])).toMatchObject([
      { kind: 'dropping', severity: 'medium', text: 'VERDOLAGO · Negociación: bajó de 6 a 1 vez (últimas 2 semanas).' },
    ])
    expect(performanceAlerts([{ ...r, uses_recent: 4 }], today, [])).toMatchObject([])
    expect(performanceAlerts([{ ...r, uses_previous: 3, uses_recent: 0 }], today, [])).toMatchObject([])
  })
  it('H3.4 ritmo de la meta con lo que más vende', () => {
    const rows = [
      row({ channel: 'Volantes', sales: 6, person_shifts: 4, last_used: '2026-12-19' }),
      row({ channel: 'Llamadas', channel_id: 4, sales: 3, person_shifts: 6, last_used: '2026-12-19' }),
      row({ channel: 'Activación', channel_id: 2, sales: 1, person_shifts: 10, last_used: '2026-12-19' }),
    ]
    expect(performanceAlerts(rows, today, [{ branch_name: 'VERDOLAGO', per_day: 4 }])).toMatchObject([
      { kind: 'pace', severity: 'info', text: 'VERDOLAGO: para llegar a la meta del mes faltan 4 ventas por día. Lo que más vende: Volantes, Llamadas.' },
    ])
    expect(performanceAlerts([], today, [{ branch_name: 'VERDOLAGO', per_day: 2 }])).toMatchObject([
      { kind: 'pace', severity: 'info', text: 'VERDOLAGO: para llegar a la meta del mes faltan 2 ventas por día.' },
    ])
  })
  it('agrupa subcanales del mismo canal antes de evaluar y ordena high, medium, info', () => {
    const rows = [
      row({ subchannel_id: 11, subchannel: 'Semáforos', sales: 3, person_shifts: 2, captures: 12, last_used: '2026-12-01' }),
      row({ subchannel_id: 12, subchannel: 'Colegios', sales: 3, person_shifts: 2, captures: 12, last_used: '2026-12-05' }),
      row({ channel: 'Negociación', channel_id: 3, uses_previous: 6, uses_recent: 1, last_used: '2026-12-19', captures: 5 }),
    ]
    const out = performanceAlerts(rows, today, [{ branch_name: 'VERDOLAGO', per_day: 1 }])
    expect(out.map((a) => a.kind)).toMatchObject(['abandoned_winner', 'dropping', 'pace'])
    expect(out[0]?.text).toContain('Volantes: 6 ventas')
    expect(out[0]?.text).toContain('hace 15 días')
  })
})
