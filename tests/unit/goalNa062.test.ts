import { describe, expect, it } from 'vitest'
import { channelBreakdown, channelGoalText } from '@/features/goals/logic'
import { goalCell, naOptions, NOT_APPLICABLE, readGoals } from '@/features/organization/goalNa'
import { resultFields } from '@/features/organization/logic'

// Spec 062: meta «No corresponde» (goal_na / share_goal_na).

const empty = { call_list: '', goal: '', share_goal: '' }
const off = { goal: false, share: false }

describe('naOptions (D1, D2, D4: dónde va el botón)', () => {
  it('un botón por cada meta que pide el catálogo', () => {
    expect(naOptions({ goal: true, share: true })).toEqual({ goal: true, share: true })
    expect(naOptions({ goal: true, share: false })).toEqual({ goal: true, share: false })
    expect(naOptions({ goal: false, share: true })).toEqual({ goal: false, share: true })
  })
  it('sin metas en el catálogo, sin botones', () => {
    expect(naOptions({ goal: false, share: false })).toEqual(off)
  })
  it('lista de llamadas: sin botón en efectivas, sí en compartidas', () => {
    expect(naOptions({ goal: true, share: false, calls: true })).toEqual(off)
    expect(naOptions({ goal: true, share: true, calls: true })).toEqual({ goal: false, share: true })
  })
})

describe('readGoals (H1)', () => {
  it('sin N/C, igual que antes: captación obligatoria con su mensaje', () => {
    expect(readGoals({ goal: true, share: false }, empty, off)).toEqual({
      message: 'Escribe la meta de captación.',
      field: 'goal',
    })
    expect(readGoals({ goal: true, share: false }, { ...empty, goal: '30' }, off)).toEqual({
      call_list: null,
      goal: 30,
      share_goal: null,
      goal_na: false,
      share_goal_na: false,
    })
  })
  it('captación N/C: guarda sin número aunque haya algo escrito', () => {
    expect(readGoals({ goal: true, share: false }, { ...empty, goal: '30' }, { goal: true, share: false })).toEqual({
      call_list: null,
      goal: null,
      share_goal: null,
      goal_na: true,
      share_goal_na: false,
    })
  })
  it('compartidas N/C no libera la captación (D2)', () => {
    expect(readGoals({ goal: true, share: true }, empty, { goal: false, share: true }, ' de «WhatsApp»', '-29')).toEqual({
      message: 'Escribe la meta de captación de «WhatsApp».',
      field: 'goal-29',
    })
    expect(readGoals({ goal: true, share: true }, { ...empty, goal: '8' }, { goal: false, share: true })).toEqual({
      call_list: null,
      goal: 8,
      share_goal: null,
      goal_na: false,
      share_goal_na: true,
    })
  })
  it('las dos N/C', () => {
    expect(readGoals({ goal: true, share: true }, empty, { goal: true, share: true })).toEqual({
      call_list: null,
      goal: null,
      share_goal: null,
      goal_na: true,
      share_goal_na: true,
    })
  })
  it('una marca donde no hay botón se ignora (D1, D4)', () => {
    expect(readGoals({ goal: false, share: false }, empty, { goal: true, share: true })).toEqual({
      call_list: null,
      goal: null,
      share_goal: null,
      goal_na: false,
      share_goal_na: false,
    })
    expect(readGoals({ goal: true, share: false, calls: true }, { ...empty, call_list: '80' }, { goal: true, share: false })).toEqual({
      message: 'Escribe las llamadas efectivas requeridas.',
      field: 'goal',
    })
    expect(
      readGoals({ goal: true, share: false, calls: true }, { call_list: '80', goal: '20', share_goal: '' }, { goal: true, share: false }),
    ).toEqual({ call_list: 80, goal: 20, share_goal: null, goal_na: false, share_goal_na: false })
  })
})

describe('goalCell (Excel y textos)', () => {
  it('N/C manda; si no, el número o vacío', () => {
    expect(NOT_APPLICABLE).toBe('No corresponde')
    expect(goalCell(null, true)).toBe('No corresponde')
    expect(goalCell(30, false)).toBe(30)
    expect(goalCell(null, false)).toBeNull()
    expect(goalCell(null, undefined)).toBeNull()
  })
})

describe('resultFields (D3, D6)', () => {
  const row = {
    uses_goal: true,
    uses_share_goal: false,
    goal: null as number | null,
    share_goal: null as number | null,
    result: null as number | null,
    share_result: null as number | null,
  }
  it('sin marcas, igual que antes', () => {
    expect(resultFields({ ...row, goal: 20 })).toEqual({ done: false, capture: true, share: false })
  })
  it('única meta N/C: pregunta «¿Se hizo?» y deja Captados opcional', () => {
    expect(resultFields({ ...row, goal_na: true })).toEqual({ done: true, capture: true, share: false })
  })
  it('las dos metas N/C: «¿Se hizo?» y los dos números', () => {
    expect(resultFields({ ...row, uses_share_goal: true, goal_na: true, share_goal_na: true })).toEqual({
      done: true,
      capture: true,
      share: true,
    })
  })
  it('una N/C y la otra con número: sin «¿Se hizo?»', () => {
    expect(resultFields({ ...row, uses_share_goal: true, goal: 10, share_goal_na: true })).toEqual({
      done: false,
      capture: true,
      share: true,
    })
  })
})

describe('channelBreakdown con N/C (RF-6210)', () => {
  const rows = [
    { channel: 'RRSS-Mensajería', goal: 20, result: 10, share_goal: 0, share_result: 0, goal_na: 1, share_goal_na: 0,
      result_on_goal: 5, share_result_on_goal: 0 },
    { channel: 'Negociación', goal: 0, result: 3, share_goal: 0, share_result: 0, goal_na: 2, share_goal_na: 0,
      result_on_goal: 0, share_result_on_goal: 0 },
  ]
  it('el % usa solo lo captado en tareas con meta', () => {
    const b = channelBreakdown(rows)
    expect(b?.rows.map((r) => [r.channel, r.result, r.pct])).toEqual([
      ['RRSS-Mensajería', 10, '25%'],
      ['Negociación', 3, '—'],
    ])
    expect(b?.total.pct).toBe('25%')
    expect(b?.total.result).toBe(13)
  })
  it('«No corresponde» en Meta cuando el canal solo tiene N/C', () => {
    expect(channelGoalText(rows[1])).toBe('No corresponde')
    expect(channelGoalText(rows[0])).toBe('20')
    expect(channelGoalText({ channel: 'X', goal: 0, result: 0, share_goal: 0, share_result: 0 })).toBe('0')
  })
  it('columnas de compartidas también si solo hay compartidas N/C', () => {
    expect(
      channelBreakdown([{ channel: 'Compartidas y estados', goal: 0, result: 0, share_goal: 0, share_result: 0,
        goal_na: 0, share_goal_na: 1, result_on_goal: 0, share_result_on_goal: 0 }])?.showShares,
    ).toBe(true)
  })
})
