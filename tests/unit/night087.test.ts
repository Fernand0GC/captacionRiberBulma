// Spec 087 · Cálculos del reporte de la noche y las comparativas.
import { describe, expect, it } from 'vitest'
import { buildComparison, buildReport, cumulative, reportSheet, topSellers, weekGoals, type NightBranch, type NightData, type SaleTuple } from '@/features/night/logic'
import { canSeeNight } from '@/features/auth/access'
import type { AppRole } from '@/features/auth/types'

const STOCK = { phone: 7, phone_used: 1, major: 6, minor: 2, appliance_used: 2 }
const branch = (id: number, name: string, more: Partial<NightBranch> = {}): NightBranch => ({ id, name, read_at: '2026-12-30T01:00:00Z', failed_at: null, stock: STOCK, warranty: { phones: 2, appliances: 1 },
  transit: { phones: 25, appliances: 0 }, held: { phones: 3, appliances: 1 }, held_last: '2026-12-29', goals: { phones: 10, appliances: 7 }, manual: { phones: 3, appliances: 3, small: 1 }, ...more })
const SALES: SaleTuple[] = [
  [2, '2026-12-29', 'phone', 2, 0], [2, '2026-12-29', 'phone_used', 1, 0], [2, '2026-12-29', 'major', 1, 1], [2, '2026-12-29', 'minor', 1, 0], [2, '2026-12-29', 'appliance_used', 1, 0],
  [2, '2026-12-28', 'phone', 0, 1], [2, '2026-12-02', 'phone', 1, 0], [2, '2026-12-10', 'major', 1, 0], [2, '2026-12-30', 'phone', 9, 9],
  [2, '2026-11-03', 'phone', 1, 0], [2, '2026-11-03', 'major', 0, 1], [2, '2026-11-30', 'phone', 1, 0], [2, '2026-11-15', 'minor', 1, 0],
  [2, '2026-07-05', 'minor', 0, 1], [2, '2026-07-30', 'phone', 1, 0],
]
const data = (more: Partial<NightData> = {}): NightData => ({ day: '2026-12-29', today: '2026-12-29', last_day: '2027-01-14', transit_ready: true, branches: [branch(2, 'COBIJA')], sales: SALES, ...more })

describe('087 · metas por semana (RF-8711)', () => {
  it('se redondea el acumulado: las cuatro suman la meta', () => {
    expect(weekGoals(10)).toEqual([3, 4, 2, 1])
    expect(weekGoals(7)).toEqual([2, 3, 1, 1])
    for (const goal of [0, 1, 3, 99, 1745]) expect(weekGoals(goal).reduce((a, b) => a + b, 0)).toBe(goal)
  })
})

describe('087 · reporte (H2)', () => {
  it('día, mes hasta ese día y mes anterior completo', () => {
    const r = buildReport(data()).rows[0]!
    if (r.noData) throw Error()
    expect(r.day).toEqual({ phone: { credit: 2, cash: 0 }, phone_used: { credit: 1, cash: 0 }, major: { credit: 1, cash: 1 }, minor: { credit: 1, cash: 0 }, appliance_used: { credit: 1, cash: 0 } })
    expect(r.month.phone).toEqual({ credit: 3, cash: 1 })
    expect(r.previous).toEqual({ phones: 2, appliances: 1 })
  })
  it('meta solo a crédito, lo que falta y semanas', () => {
    const r = buildReport(data()).rows[0]!
    if (r.noData) throw Error()
    expect(r.goals.phones).toEqual({ goal: 10, done: 4, missing: 6, weeks: [{ goal: 3, done: 1 }, { goal: 4, done: 0 }, { goal: 2, done: 0 }, { goal: 1, done: 3 }] })
    expect(r.goals.appliances).toEqual({ goal: 7, done: 3, missing: 4, weeks: [{ goal: 2, done: 0 }, { goal: 3, done: 1 }, { goal: 1, done: 0 }, { goal: 1, done: 2 }] })
  })
  it('compara con lo cargado a mano (D2)', () => {
    const r = buildReport(data()).rows[0]!
    if (r.noData) throw Error()
    expect(r.manual).toEqual({ system: { phones: 3, appliances: 3, small: 1 }, loaded: { phones: 3, appliances: 3, small: 1 }, differs: false })
    const other = buildReport(data({ branches: [branch(2, 'COBIJA', { manual: { phones: 2, appliances: 4, small: 1 } }), branch(3, 'REYES', { manual: null })] }))
    expect(other.rows.map((x) => !x.noData && x.manual.differs)).toEqual([true, true])
    expect(other.total!.manual).toEqual({ system: { phones: 3, appliances: 3, small: 1 }, loaded: null, differs: true })
  })
  it('días de stock de 14 días que cruzan de mes; menos de 7 en rojo; sin ventas no hay cálculo', () => {
    const r = buildReport(data({ day: '2026-12-05', sales: [[2, '2026-12-05', 'phone', 10, 4], [2, '2026-11-22', 'phone', 14, 0], [2, '2026-11-21', 'phone', 99, 0]] })).rows[0]!
    if (r.noData) throw Error()
    expect(r.stockDays).toEqual({ phones: 4, appliances: null, small: null })
    expect(r.lowStock).toEqual({ phones: true, appliances: false, small: false })
  })
  it('una sucursal sin lectura dice «sin dato» y no hay total', () => {
    const r = buildReport(data({ branches: [branch(2, 'COBIJA'), branch(3, 'REYES', { read_at: null, stock: null, warranty: null })] }))
    expect(r.rows[1]).toEqual({ id: 3, name: 'REYES', noData: true })
    expect(r.total).toBeNull()
  })
  it('sin «En cobros» de ese día: sin dato, fecha del último y sin total de esa columna', () => {
    const r = buildReport(data({ branches: [branch(2, 'COBIJA'), branch(3, 'REYES', { held: null, held_last: '2026-12-27' })] }))
    const row = r.rows[1]!
    if (row.noData) throw Error()
    expect([row.held, row.heldLast]).toEqual([null, '2026-12-27'])
    expect(r.total!.held).toBeNull()
    expect(r.total!.transit).toEqual({ phones: 50, appliances: 0 })
  })
  it('sin meta se nombra y no entra en el total de metas; lo que falta se calcula sobre el total', () => {
    const r = buildReport(data({ branches: [branch(2, 'COBIJA', { goals: { phones: 1, appliances: 7 } }), branch(3, 'REYES', { goals: { phones: 10, appliances: null } }), branch(4, 'GUAYA', { goals: { phones: null, appliances: null } })] }))
    expect(r.withoutGoal).toEqual({ phones: ['GUAYA'], appliances: ['REYES', 'GUAYA'] })
    expect(r.total!.goals.phones).toMatchObject({ goal: 11, done: 4, missing: 7 })
    expect(r.total!.goals.appliances).toMatchObject({ goal: 7, done: 3 })
  })
  it('las cifras de control del 29/12 se suman por clase', () => {
    const r = buildReport(data({ branches: [branch(2, 'A'), branch(3, 'B')], sales: [[2, '2026-12-29', 'phone', 40, 6], [3, '2026-12-29', 'phone_used', 20, 0], [2, '2026-12-29', 'major', 30, 11], [3, '2026-12-29', 'appliance_used', 3, 0], [3, '2026-12-29', 'minor', 0, 4]] }))
    expect(r.total!.manual.system).toEqual({ phones: 66, appliances: 44, small: 4 })
  })
  it('después del 14/01/2027 avisa que falta conectar el sistema nuevo', () => {
    expect(buildReport(data()).disconnected).toBe(false)
    expect(buildReport(data({ today: '2027-01-15' })).disconnected).toBe(true)
  })
})

describe('087 · comparativas (H3)', () => {
  const cmp = { day: '2026-12-29', months: ['2026-07', '2026-11', '2026-12'], branches: [{ id: 2, name: 'COBIJA', ready: ['2026-07', '2026-11', '2026-12'] }], sales: SALES, top: [] }
  it('del día 1 al mismo día, crédito y contado, con variación', () => {
    const r = buildComparison(cmp)
    expect(r.rows[0]!.phones).toEqual({ july: { credit: 0, cash: 0 }, november: { credit: 1, cash: 0 }, current: { credit: 4, cash: 1 }, vsJuly: null, vsNovember: 400 })
    expect(r.rows[0]!.appliances.november).toEqual({ credit: 0, cash: 1 })
    expect(r.total!.small.current).toEqual({ credit: 1, cash: 0 })
  })
  it('un mes más corto se toma completo', () => {
    const r = buildComparison({ ...cmp, day: '2026-12-31' })
    expect(r.rows[0]!.phones.november).toEqual({ credit: 2, cash: 0 })
  })
  it('un mes sin leer es «sin dato», no cero, y no hay total', () => {
    const r = buildComparison({ ...cmp, branches: [{ id: 2, name: 'COBIJA', ready: ['2026-11', '2026-12'] }] })
    expect(r.rows[0]!.phones.july).toBeNull()
    expect(r.total!.phones.july).toBeNull()
    expect(r.total!.phones.november).toEqual({ credit: 1, cash: 0 })
  })
  it('gráfico: acumulado o solo ese día, hasta el día del reporte', () => {
    const c = cumulative(cmp, 'phones', 'cumulative')
    expect(c.current).toHaveLength(29); expect(c.current[1]).toBe(1); expect(c.current[28]).toBe(5)
    expect(c.november).toHaveLength(30)
    expect(cumulative(cmp, 'phones', 'daily').current[28]).toBe(3)
  })
  it('más vendidos sumados entre sucursales, por modelo o marca', () => {
    const top = [{ branch_id: 2, month: '2026-12', class: 'phone' as const, name: 'TECNO SPARK', units: 3 }, { branch_id: 3, month: '2026-12', class: 'phone_used' as const, name: 'TECNO SPARK', units: 2 },
      { branch_id: 3, month: '2026-12', class: 'phone' as const, name: 'TECNO CAMON', units: 4 }, { branch_id: 3, month: '2026-12', class: 'major' as const, name: 'LG C1', units: 9 }, { branch_id: 3, month: '2026-11', class: 'phone' as const, name: 'VIEJO', units: 99 }]
    expect(topSellers(top, '2026-12', 'phones', 'model')).toEqual([{ name: 'TECNO SPARK', units: 5 }, { name: 'TECNO CAMON', units: 4 }])
    expect(topSellers(top, '2026-12', 'phones', 'brand')).toEqual([{ name: 'TECNO', units: 9 }])
  })
})

describe('087 · Excel y permisos', () => {
  it('mismos números que la pantalla y «Sin dato» escrito', () => {
    const report = buildReport(data({ branches: [branch(2, 'COBIJA', { held: null }), branch(3, 'REYES', { read_at: null, stock: null })] }))
    const sheet = reportSheet(report)
    expect(sheet.rows).toHaveLength(2)
    expect(sheet.rows.every((r) => r.length === sheet.headers.length)).toBe(true)
    expect(sheet.rows[0]![0]).toBe('COBIJA')
    expect(sheet.rows[0]).toContain('Sin dato')
    expect(sheet.rows[1]!.slice(1).every((c) => c === 'Sin dato')).toBe(true)
    expect(sheet.total).toBeNull()
  })
  it('D3: gerencia, Sistemas y jefas; nadie más', () => {
    const roles: AppRole[] = ['admin', 'general_manager', 'sales_lead', 'branch_manager', 'field_supervisor', 'field_assistant', 'field_volunteer', 'collections', 'purchasing']
    expect(roles.filter((role) => canSeeNight({ role, permissions: [] }))).toEqual(['admin', 'general_manager', 'sales_lead'])
  })
})
