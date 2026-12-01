import { describe, expect, it } from 'vitest'
import { pickTask, taskLabel, type TaskOption } from '@/features/capture/taskPick'

// Spec 042, RF-08: al registrar, el celular elige la tarea de la Planificación o pregunta lo mínimo.
const task = (id: string, shift: 'morning' | 'afternoon', org_channel_id: number, channel: string, extra: Partial<TaskOption> = {}): TaskOption => ({
  id,
  shift,
  org_channel_id,
  channel,
  subchannel: null,
  place: null,
  start_time: null,
  ...extra,
})
const VOLANTES = 1
const LLAMADAS = 4
const RRSS = 7
const O_VOLANTEO = 101
const O_MESSENGER = 106
const O_TIENDA = 128
const map: Record<number, number[]> = { [O_VOLANTEO]: [VOLANTES], [O_MESSENGER]: [RRSS] }

describe('pickTask (spec 042)', () => {
  it('H3.2 sin tareas: no pregunta nada', () => {
    expect(pickTask([], 'morning', O_VOLANTEO, map)).toEqual({ mode: 'none', options: [], preselected: null })
  })

  it('H1 una sola tarea en el turno: se elige sola', () => {
    const t = [task('a', 'morning', VOLANTES, 'Volantes')]
    expect(pickTask(t, 'morning', null, map)).toEqual({ mode: 'auto', options: t, preselected: 'a' })
  })

  it('H2.1 varias: marca la que corresponde al origen', () => {
    const t = [task('a', 'morning', VOLANTES, 'Volantes'), task('b', 'morning', LLAMADAS, 'Llamadas'), task('c', 'afternoon', RRSS, 'RRSS')]
    const r = pickTask(t, 'morning', O_VOLANTEO, map)
    expect(r.mode).toBe('choose')
    expect(r.options.map((o) => o.id)).toEqual(['a', 'b'])
    expect(r.preselected).toBe('a')
  })

  it('H2.3 varias sin correspondencia: ninguna marcada', () => {
    const t = [task('a', 'morning', VOLANTES, 'Volantes'), task('b', 'morning', LLAMADAS, 'Llamadas')]
    expect(pickTask(t, 'morning', O_TIENDA, map).preselected).toBeNull()
    expect(pickTask(t, 'morning', null, map).preselected).toBeNull()
  })

  it('H2 si el origen corresponde a dos tareas del turno: ninguna marcada (no adivina)', () => {
    const t = [task('a', 'morning', VOLANTES, 'Volantes'), task('b', 'morning', VOLANTES, 'Volantes')]
    expect(pickTask(t, 'morning', O_VOLANTEO, map)).toMatchObject({ mode: 'choose', preselected: null })
  })

  it('H3.1 sin tareas en el turno: usa las del día', () => {
    const t = [task('a', 'morning', VOLANTES, 'Volantes')]
    expect(pickTask(t, 'afternoon', null, map)).toEqual({ mode: 'auto', options: t, preselected: 'a' })
  })
})

describe('taskLabel', () => {
  it('canal · subcanal · lugar, omitiendo lo vacío', () => {
    expect(taskLabel(task('a', 'morning', VOLANTES, 'Volantes', { subchannel: 'Volanteras semáforos', place: 'Plaza principal' }))).toBe(
      'Volantes · Volanteras semáforos · Plaza principal',
    )
    expect(taskLabel(task('b', 'morning', LLAMADAS, 'Llamadas'))).toBe('Llamadas')
  })
})
