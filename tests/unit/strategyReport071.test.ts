import { describe, expect, it } from 'vitest'
import {
  buildReport,
  goalCell,
  loadNotice,
  pctText,
  rangeLabel,
  salesCell,
  salesFooter,
  strategySheetRows,
  tasksCell,
  type StrategyReport,
} from '@/features/dashboard/strategyReport'

// Spec 071 (RF-7104): mismos datos que supabase/tests/strategy_report_test.sql, gerencia, hoy.
const m = (id: number, name: string) => ({ id, name })
const data: StrategyReport = {
  from: '2026-12-12',
  to: '2026-12-12',
  branches: [m(1, 'RURRE'), m(7, 'TRINIDAD'), m(5, 'VERDOLAGO')],
  strategies: [
    { id: 1, name: 'Calle', channels: [
      { id: 3, name: 'Negociación', media: [m(3, 'Negociación')] },
      { id: 2, name: 'Activación', media: [m(2, 'Activación')] },
      { id: 1, name: 'Volantes', media: [m(1, 'Volanteo')] },
    ] },
    { id: 2, name: 'Tienda', channels: [
      { id: 8, name: 'Freelancers', media: [m(16, 'Freelance o personal')] },
      { id: 7, name: 'RRSS-Mensajería', media: [m(7, 'Marketplace'), m(5, 'Facebook')] },
      { id: 4, name: 'Llamadas', media: [] },
      { id: 11, name: 'Tareas administrativas', media: [] },
      { id: 14, name: 'Atención en tienda y venta', media: [m(28, 'Tienda')] },
      { id: 15, name: 'Seguimiento de contactos de la app', media: [m(26, 'Clientes del sistema')] },
      { id: 32, name: 'Kardex', media: [] },
    ] },
  ],
  rows: [
    { channel_id: 1, branch_id: 7, shift: 'morning', tasks: 1, done: 1, goal: 8, captures: 4, captures_on_goal: 4, sales: 0 },
    { channel_id: 2, branch_id: 1, shift: 'morning', tasks: 1, done: 1, goal: 10, captures: 9, captures_on_goal: 9, sales: 0 },
    { channel_id: 3, branch_id: 5, shift: 'morning', tasks: 1, done: 1, goal: 10, captures: 6, captures_on_goal: 6, sales: 2 },
    { channel_id: 3, branch_id: 5, shift: 'afternoon', tasks: 1, done: 0, goal: 10, captures: null, captures_on_goal: 0, sales: 0 },
    { channel_id: 4, branch_id: 5, shift: 'morning', tasks: 1, done: 1, goal: 5, captures: 3, captures_on_goal: 3, sales: null },
    { channel_id: 7, branch_id: 7, shift: 'morning', tasks: 0, done: 0, goal: null, captures: null, captures_on_goal: null, sales: 1 },
    { channel_id: 11, branch_id: 5, shift: 'afternoon', tasks: 1, done: 0, goal: null, captures: null, captures_on_goal: null, sales: null },
    { channel_id: 14, branch_id: 5, shift: 'morning', tasks: 0, done: 0, goal: null, captures: null, captures_on_goal: null, sales: 5 },
    { channel_id: 14, branch_id: 5, shift: 'afternoon', tasks: 0, done: 0, goal: null, captures: null, captures_on_goal: null, sales: 3 },
    { channel_id: 15, branch_id: 1, shift: 'morning', tasks: 0, done: 0, goal: null, captures: null, captures_on_goal: null, sales: 6 },
    { channel_id: 15, branch_id: 5, shift: 'morning', tasks: 1, done: 1, goal: null, captures: 5, captures_on_goal: null, sales: 0 },
    { channel_id: 32, branch_id: 5, shift: 'morning', tasks: 1, done: 1, goal: null, captures: null, captures_on_goal: null, sales: null },
  ],
  unmapped: [{ id: 11, name: 'Convenio', branch_id: 7, shift: 'morning', units: 1 }],
  loads: [
    { branch_id: 1, shift: 'morning', total: 6, with_channel: 6, loaded_days: 1, expected_days: 1 },
    { branch_id: 1, shift: 'afternoon', total: 0, with_channel: 0, loaded_days: 0, expected_days: 1 },
    { branch_id: 5, shift: 'morning', total: 7, with_channel: 7, loaded_days: 1, expected_days: 1 },
    { branch_id: 5, shift: 'afternoon', total: 3, with_channel: 3, loaded_days: 1, expected_days: 1 },
    { branch_id: 7, shift: 'morning', total: 4, with_channel: 2, loaded_days: 1, expected_days: 1 },
    { branch_id: 7, shift: 'afternoon', total: 0, with_channel: 0, loaded_days: 0, expected_days: 1 },
  ],
}

const pick = (x: { tasks: number; done: number; goal: number | null; captures: number | null; capturesOnGoal: number | null;
  sales: number | null; tasksPct: number | null; goalPct: number | null; conversion: number | null }) => ({
  tasks: x.tasks, done: x.done, goal: x.goal, captures: x.captures, capturesOnGoal: x.capturesOnGoal, sales: x.sales,
  tasksPct: x.tasksPct, goalPct: x.goalPct, conversion: x.conversion,
})

describe('buildReport · Total (RF-7104)', () => {
  const view = buildReport(data, 'total')

  it('muestra los canales visibles con la regla de la 061', () => {
    expect(view.strategies.map((s) => [s.name, s.channels.map((c) => c.channelId)])).toEqual([
      ['Calle', [3, 2, 1]],
      ['Tienda', [7, 4, 14, 15]],
    ])
  })

  it('calcula métricas por canal: % tareas, % meta y conversión', () => {
    const neg = view.strategies[0]!.channels[0]!
    expect(neg.label).toBe('Negociación')
    expect(pick(neg)).toEqual({ tasks: 2, done: 1, goal: 20, captures: 6, capturesOnGoal: 6, sales: 2,
      tasksPct: 50, goalPct: 30, conversion: 33 })
    expect(neg.media).toEqual([m(3, 'Negociación')])
    const seg = view.strategies[1]!.channels[3]!
    expect(pick(seg)).toEqual({ tasks: 1, done: 1, goal: null, captures: 5, capturesOnGoal: null, sales: 6,
      tasksPct: 100, goalPct: null, conversion: 120 })
    const rrss = view.strategies[1]!.channels[0]!
    expect(pick(rrss)).toEqual({ tasks: 0, done: 0, goal: null, captures: null, capturesOnGoal: null, sales: 1,
      tasksPct: null, goalPct: null, conversion: null })
    const calls = view.strategies[1]!.channels[1]!
    expect(calls.sales).toBeNull()
    expect(calls.conversion).toBeNull()
  })

  it('suma subtotales por estrategia y total general sin las tareas de apoyo', () => {
    expect(pick(view.strategies[0]!.subtotal)).toEqual({ tasks: 4, done: 3, goal: 38, captures: 19, capturesOnGoal: 19,
      sales: 2, tasksPct: 75, goalPct: 50, conversion: 11 })
    expect(pick(view.strategies[1]!.subtotal)).toEqual({ tasks: 2, done: 2, goal: 5, captures: 8, capturesOnGoal: 3,
      sales: 15, tasksPct: 100, goalPct: 60, conversion: 188 })
    expect(pick(view.total)).toEqual({ tasks: 6, done: 5, goal: 43, captures: 27, capturesOnGoal: 22, sales: 17,
      tasksPct: 83, goalPct: 51, conversion: 63 })
    expect(view.support).toEqual({ channels: 2, tasks: 2 })
  })

  it('arma el pie de ventas, medios sin estrategia y cargas faltantes', () => {
    expect(view.salesTotal).toBe(20)
    expect(view.withChannel).toBe(18)
    expect(view.unmapped).toEqual([{ id: 11, name: 'Convenio', units: 1 }])
    expect(view.pendingLoads).toEqual({ morning: 0, afternoon: 2 })
    expect(salesFooter(view)).toBe('Ventas cargadas: 20 · con estrategia: 17 · sin medio: 2')
    expect(loadNotice(view)).toBe('Faltan 2 cargas de ventas: tarde 2')
    expect(view.empty).toBe(false)
  })

  it('en Total no abre subfilas', () => {
    expect(view.strategies[0]!.channels[0]!.children).toEqual([])
  })
})

describe('buildReport · Por turno', () => {
  const view = buildReport(data, 'shift')

  it('abre Mañana y Tarde y su suma es igual al total', () => {
    const neg = view.strategies[0]!.channels[0]!
    expect(neg.children.map((c) => [c.label, c.shift, c.tasks, c.done, c.goal, c.captures, c.sales])).toEqual([
      ['Mañana', 'morning', 1, 1, 10, 6, 2],
      ['Tarde', 'afternoon', 1, 0, 10, null, 0],
    ])
    expect(neg.children.reduce((a, c) => a + c.tasks, 0)).toBe(neg.tasks)
  })

  it('marca las cargas que faltan en el turno', () => {
    const [morning, afternoon] = view.strategies[0]!.channels[0]!.children
    expect(morning!.salesState).toEqual({ status: 'ok', pending: 0 })
    expect(afternoon!.salesState).toEqual({ status: 'ok', pending: 2 })
    expect(salesCell(afternoon!.sales, afternoon!.salesState)).toBe('0 · faltan 2')
  })

  it('tarde sin cargar en ninguna sucursal = «sin cargar», nunca 0', () => {
    const noAfternoon: StrategyReport = {
      ...data,
      loads: data.loads.map((l) => (l.shift === 'afternoon' ? { ...l, total: 0, with_channel: 0, loaded_days: 0 } : l)),
    }
    const tarde = buildReport(noAfternoon, 'shift').strategies[0]!.channels[0]!.children[1]!
    expect(tarde.salesState).toEqual({ status: 'not_loaded', pending: 3 })
    expect(salesCell(tarde.sales, tarde.salesState)).toBe('sin cargar')
  })
})

describe('buildReport · Por sucursal', () => {
  it('abre una subfila por sucursal con actividad, en el orden de branches', () => {
    const view = buildReport(data, 'branch')
    const seg = view.strategies[1]!.channels[3]!
    expect(seg.children.map((c) => [c.label, c.branchId, c.tasks, c.captures, c.sales])).toEqual([
      ['RURRE', 1, 0, null, 6],
      ['VERDOLAGO', 5, 1, 5, 0],
    ])
    expect(seg.children[0]!.salesState).toEqual({ status: 'ok', pending: 1 })
    expect(salesCell(seg.children[0]!.sales, seg.children[0]!.salesState)).toBe('6 · faltan 1')
  })
})

describe('vacío', () => {
  it('sin tareas ni ventas', () => {
    const view = buildReport({ ...data, branches: [], rows: [], unmapped: [], loads: [] }, 'total')
    expect(view.empty).toBe(true)
    expect(view.strategies).toEqual([])
    expect(loadNotice(view)).toBeNull()
  })
})

describe('textos', () => {
  it('celdas', () => {
    expect(tasksCell(42, 61)).toBe('42 de 61 · 69 %')
    expect(tasksCell(0, 0)).toBe('0')
    expect(goalCell(80, 68)).toBe('80 · 68 %')
    expect(goalCell(0, null)).toBe('0')
    expect(goalCell(null, null)).toBe('—')
    expect(salesCell(null, { status: 'not_loaded', pending: 1 })).toBe('—')
    expect(salesCell(5, { status: 'ok', pending: 0 })).toBe('5')
    expect(pctText(4)).toBe('4 %')
    expect(pctText(null)).toBe('—')
  })

  it('rango', () => {
    expect(rangeLabel('2026-12-12', '2026-12-12', '2026-12-12')).toBe('Hoy 12/12')
    expect(rangeLabel('2026-12-11', '2026-12-11', '2026-12-12')).toBe('11/12')
    expect(rangeLabel('2026-12-01', '2026-12-12', '2026-12-12')).toBe('01/12 a 12/12')
  })

  it('aviso de cargas en singular y con los dos turnos', () => {
    const one = { ...buildReport(data, 'total'), pendingLoads: { morning: 0, afternoon: 1 } }
    expect(loadNotice(one)).toBe('Falta 1 carga de ventas: tarde 1')
    const both = { ...one, pendingLoads: { morning: 1, afternoon: 2 } }
    expect(loadNotice(both)).toBe('Faltan 3 cargas de ventas: tarde 2 · mañana 1')
  })
})

describe('Excel · hoja Estrategias (RF-7106)', () => {
  it('una fila por canal con mañana y tarde, y total por estrategia', () => {
    const rows = strategySheetRows(data)
    expect(rows[0]).toEqual({
      strategy: 'Calle', channel: 'Negociación', tasks: 2, done: 1, tasksPct: 50, goal: 20, capturesOnGoal: 6, goalPct: 30,
      captures: 6, sales: 2, conversion: 33,
      morningTasks: 1, morningDone: 1, morningCaptures: 6, morningSales: 2,
      afternoonTasks: 1, afternoonDone: 0, afternoonCaptures: null, afternoonSales: 0,
      media: 'Negociación',
    })
    expect(rows.map((r) => r.channel)).toEqual([
      'Negociación', 'Activación', 'Volantes', 'Total CALLE',
      'RRSS-Mensajería', 'Llamadas', 'Atención en tienda y venta', 'Seguimiento de contactos de la app', 'Total TIENDA',
    ])
    expect(rows[3]).toMatchObject({ strategy: 'Calle', tasks: 4, done: 3, sales: 2, media: '' })
  })

  it('turno sin cargar dice «sin cargar» en la celda de ventas', () => {
    const noAfternoon: StrategyReport = {
      ...data,
      loads: data.loads.map((l) => (l.shift === 'afternoon' ? { ...l, total: 0, with_channel: 0, loaded_days: 0 } : l)),
    }
    expect(strategySheetRows(noAfternoon)[0]!.afternoonSales).toBe('sin cargar')
  })
})
