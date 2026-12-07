import { describe, expect, it } from 'vitest'
import type { Assignment } from '@/features/organization/api'
import { crossingKeys, groupRows, placement, taskKey } from '@/features/organization/logic'

// Spec 051: una tarea = misma sucursal, día, persona, turno, inicio y fin.
let seq = 0
const row = (over: Partial<Assignment> = {}): Assignment => ({
  id: `t${++seq}`,
  branch_id: 5,
  branch: 'VERDOLAGO',
  work_date: '2026-12-10',
  shift: 'morning',
  start_time: '09:00',
  end_time: '12:00',
  profile_id: 'p1',
  person: 'Ana',
  strategy_id: 1,
  strategy: 'Tienda',
  channel_id: 2,
  channel: 'RRSS-Mensajería',
  subchannel_id: 7,
  subchannel: 'Mensajería WhatsApp',
  place: null,
  goal: 10,
  result: null,
  share_goal: null,
  share_result: null,
  done: null,
  result_by: null,
  result_by_name: null,
  result_at: null,
  batch_id: null,
  uses_goal: true,
  uses_share_goal: false,
  uses_flyers: false,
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
const slot = (over: Partial<Assignment> = {}): Omit<Assignment, 'id'> => row(over)

describe('taskKey', () => {
  it('sucursal|día|persona|turno|inicio|fin, con horas HH:MM', () => {
    expect(taskKey(slot({ start_time: '09:00:00', end_time: '12:00:00' }))).toBe('5|2026-12-10|p1|morning|09:00|12:00')
  })
  it('el canal y el subcanal no cambian la tarea', () => {
    expect(taskKey(slot({ channel_id: 9, subchannel_id: null }))).toBe(taskKey(slot()))
  })
})

describe('placement', () => {
  const task = [row({ id: 'w' }), row({ id: 'c', channel_id: 3, subchannel_id: null, subchannel: null })]

  it('join: mismo horario y turno → se suma a la tarea, aunque sea otro canal', () => {
    const r = placement(slot({ channel_id: 8 }), task)
    expect(r.kind).toBe('join')
    expect(r.kind === 'join' && r.task.map((x) => x.id)).toEqual(['w', 'c'])
  })
  it('clash: se cruza con otra tarea de la persona', () => {
    const r = placement(slot({ start_time: '10:00', end_time: '11:00' }), task)
    expect(r.kind).toBe('clash')
    expect(r.kind === 'clash' && r.with.map((x) => x.id)).toEqual(['w', 'c'])
  })
  it('free: contigua no es cruce', () => {
    expect(placement(slot({ start_time: '12:00', end_time: '13:00' }), task).kind).toBe('free')
    expect(placement(slot({ start_time: '08:00', end_time: '09:00' }), task).kind).toBe('free')
  })
  it('mismo inicio y fin con otro turno es cruce', () => {
    expect(placement(slot({ shift: 'afternoon' }), task).kind).toBe('clash')
  })
  it('otra persona, otro día u otra sucursal no cuentan', () => {
    expect(placement(slot({ profile_id: 'p2', start_time: '10:00', end_time: '11:00' }), task).kind).toBe('free')
    expect(placement(slot({ work_date: '2026-12-11', start_time: '10:00', end_time: '11:00' }), task).kind).toBe('free')
  })
  it('sin horario completo → free; filas sin horario no cuentan', () => {
    expect(placement(slot({ start_time: null }), task).kind).toBe('free')
    expect(placement(slot({ start_time: '10:00', end_time: '11:00' }), [row({ start_time: null, end_time: null })]).kind).toBe(
      'free',
    )
  })
  it('join gana a un cruce viejo (D4): la clave ya existe', () => {
    const legacy = [...task, row({ id: 'old', start_time: '10:00', end_time: '12:00' })]
    expect(placement(slot(), legacy).kind).toBe('join')
  })
  it('exclude: al mover una tarea no cuentan sus propias filas', () => {
    expect(placement(slot({ start_time: '10:00', end_time: '11:00' }), task, ['w', 'c']).kind).toBe('free')
    expect(placement(slot(), task, ['w', 'c']).kind).toBe('free')
  })
})

describe('crossingKeys', () => {
  it('marca las dos tareas que se cruzan, no las contiguas ni las de otra persona', () => {
    const a = row({ start_time: '09:00', end_time: '12:30' })
    const b = row({ start_time: '10:00', end_time: '12:30', channel_id: 3 })
    const c = row({ start_time: '12:30', end_time: '14:00' })
    const d = row({ profile_id: 'p2', start_time: '10:00', end_time: '11:00' })
    const keys = crossingKeys([a, b, c, d])
    expect([...keys].sort()).toEqual([taskKey(a), taskKey(b)].sort())
  })
  it('varias filas de la misma tarea no se cruzan entre sí', () => {
    expect(crossingKeys([row(), row({ subchannel_id: 8 })]).size).toBe(0)
  })
})

describe('groupRows por tarea', () => {
  it('una línea por horario, sin importar la carga; ordenadas por inicio y fin', () => {
    const rows = [
      row({ batch_id: 'b1', start_time: '14:00', end_time: '16:00', shift: 'afternoon' }),
      row({ batch_id: 'b1', subchannel_id: 8 }),
      row({ batch_id: 'b2', channel_id: 3, subchannel_id: null }),
      row({ batch_id: null, subchannel_id: 9, end_time: '11:00' }),
    ]
    const lines = groupRows(rows)[0]!.people[0]!.lines
    expect(lines.map((l) => `${l[0]!.start_time}-${l[0]!.end_time}:${l.length}`)).toEqual([
      '09:00-11:00:1',
      '09:00-12:00:2',
      '14:00-16:00:1',
    ])
  })
})
