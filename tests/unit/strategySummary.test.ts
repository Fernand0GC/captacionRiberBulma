import { describe, expect, it } from 'vitest'
import type { Assignment } from '@/features/organization/api'
import { executionStatus, rateText, strategySummary } from '@/features/organization/logic'

// Spec 047, RF-01: resumen de estrategias realizadas, no realizadas y pendientes (D1–D4). Hoy = 2026-12-02.
const TODAY = '2026-12-02'
let seq = 0
const row = (over: Partial<Assignment> = {}): Assignment => ({
  id: `a${++seq}`,
  branch_id: 5,
  branch: 'VERDOLAGO',
  work_date: '2026-12-01',
  shift: 'morning',
  start_time: '10:00',
  end_time: '12:00',
  profile_id: 'p1',
  person: 'Ana',
  strategy_id: 1,
  strategy: 'Calle',
  channel_id: 2,
  channel: 'Activación',
  subchannel_id: 7,
  subchannel: 'Activaciones en barrios',
  place: null,
  goal: 10,
  result: null,
  share_goal: null,
  share_result: null,
  // spec 039: campos nuevos del contrato de Assignment.
  done: null,
  result_by: null,
  result_by_name: null,
  result_at: null,
  batch_id: null,
  uses_goal: true,
  uses_share_goal: false,
  uses_flyers: true,
  flyer_ids: [],
  flyers: [],
  share_verified: null,
  share_verified_note: null,
  share_verified_by_name: null,
  share_verified_at: null,
  notes: null,
  result_notes: null,
  result_notes_by: null,
  result_notes_by_name: null,
  lead_id: 'l1',
  lead: 'Jessica',
  can_replan: true,
  can_set_result: true,
  ...over,
})

describe('executionStatus (D1–D3)', () => {
  it('realizada: con número (también 0) o «Hecho»; el número manda sobre «No hecho»', () => {
    expect(executionStatus(row({ result: 0 }), TODAY)).toBe('done')
    expect(executionStatus(row({ share_result: 2 }), TODAY)).toBe('done')
    expect(executionStatus(row({ done: true }), TODAY)).toBe('done')
    expect(executionStatus(row({ done: false, result: 4 }), TODAY)).toBe('done')
  })
  it('no realizada: «No hecho», o día pasado sin registro', () => {
    expect(executionStatus(row({ done: false }), TODAY)).toBe('not_done')
    expect(executionStatus(row({ work_date: TODAY, done: false }), TODAY)).toBe('not_done')
    expect(executionStatus(row(), TODAY)).toBe('not_done')
  })
  it('pendiente: hoy o futuro sin registro', () => {
    expect(executionStatus(row({ work_date: TODAY }), TODAY)).toBe('pending')
    expect(executionStatus(row({ work_date: '2026-12-05' }), TODAY)).toBe('pending')
  })
})

describe('strategySummary (H1)', () => {
  const rows = [
    // Calle · Volantes: ayer 1 hecho, 1 con 0, 1 «No hecho», 1 sin nada; hoy 1 pendiente
    row({ channel: 'Volantes', done: true }),
    row({ channel: 'Volantes', result: 0 }),
    row({ channel: 'Volantes', done: false }),
    row({ channel: 'Volantes' }),
    row({ channel: 'Volantes', work_date: TODAY }),
    // Calle · Activación: 1 realizada
    row({ channel: 'Activación', result: 7 }),
    // Tienda · Llamadas: 1 pendiente mañana
    row({ strategy_id: 2, strategy: 'Tienda', channel: 'Llamadas', work_date: '2026-12-03' }),
  ]
  it('por estrategia y por canal, en orden alfabético, con total', () => {
    expect(strategySummary(rows, TODAY)).toEqual({
      rows: [
        {
          strategy: 'Calle', done: 3, notDone: 2, pending: 1, rate: 60,
          channels: [
            { channel: 'Activación', done: 1, notDone: 0, pending: 0, rate: 100 },
            { channel: 'Volantes', done: 2, notDone: 2, pending: 1, rate: 50 },
          ],
        },
        {
          strategy: 'Tienda', done: 0, notDone: 0, pending: 1, rate: null,
          channels: [{ channel: 'Llamadas', done: 0, notDone: 0, pending: 1, rate: null }],
        },
      ],
      total: { done: 3, notDone: 2, pending: 2, rate: 60 },
    })
  })
  it('redondea el porcentaje y sin filas devuelve vacío', () => {
    const r = strategySummary([row({ done: true }), row({ done: true }), row({ done: false })], TODAY)
    expect(r.total.rate).toBe(67)
    expect(strategySummary([], TODAY)).toEqual({ rows: [], total: { done: 0, notDone: 0, pending: 0, rate: null } })
  })
})

describe('rateText (D4)', () => {
  it('porcentaje o raya', () => {
    expect(rateText(80)).toBe('80 %')
    expect(rateText(0)).toBe('0 %')
    expect(rateText(null)).toBe('—')
  })
})
