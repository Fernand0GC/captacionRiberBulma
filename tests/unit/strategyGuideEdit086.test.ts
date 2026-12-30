import { expect, it } from 'vitest'
import { applyGuide, editField, editMinutes, resetDraft } from '@/features/organization/strategyGuide'

const hourly = { uses_goal: true, uses_share_goal: false, goal_per_hour: 8, instructions: 'Llamar' }
const fixed = { ...hourly, goal_per_hour: null, goal_fixed: 5 }
const active = { id: 1, active: true }
const paused = { id: 2, active: false }
const catalog = {
  strategies: [active, paused],
  channels: [active, paused],
  subchannels: [
    { ...active, ...hourly },
    { ...paused, ...hourly },
    { id: 3, active: true, ...fixed },
  ],
}
const task = { id: 'a', batch_id: 'uno', subchannel_id: 1, channel_id: 1, strategy_id: 1 }

it('reparte al editar solo con otras tareas por hora activas de la misma carga', () => {
  const day = [
    task,
    { ...task, id: 'b' },
    { ...task, id: 'c', batch_id: 'dos' },
    { ...task, id: 'd', subchannel_id: 2 },
    { ...task, id: 'e', channel_id: 2 },
    { ...task, id: 'f', strategy_id: 2 },
    { ...task, id: 'g', subchannel_id: 3 },
  ]
  expect(editMinutes(120, hourly, task, day, catalog)).toBe(60)
  expect(editMinutes(120, fixed, task, day, catalog)).toBe(120)
  const solo = { ...task, batch_id: null }
  expect(editMinutes(120, hourly, solo, [{ ...solo, id: 'b' }], catalog)).toBe(120)
})

it('conserva lo manual al quitar el subcanal y vuelve a sugerir al recuperarlo', () => {
  const draft = editField(resetDraft(hourly, 60), 'notes', 'Visitar')
  const cleared = applyGuide(draft, undefined, null)
  expect(cleared.values).toMatchObject({ notes: 'Visitar', goal: '' })
  expect(cleared.auto).toEqual([])
  const restored = applyGuide(cleared, hourly, 30)
  expect(restored.values).toMatchObject({ notes: 'Visitar', goal: '4' })
  expect(restored.auto).toEqual(['goal'])
  expect(resetDraft(hourly, 30).values.notes).toBe('Llamar')
})
