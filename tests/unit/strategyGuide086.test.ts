import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  applyGuide,
  editField,
  emptyDraft,
  guideIssue,
  guideMinutes,
  guideValues,
  resetDraft,
  splitMinutes,
  type GuideSource,
} from '@/features/organization/strategyGuide'
import { copyDayMessage } from '@/features/organization/copyDay'

// Spec 086 · Los casos de cálculo están en la prueba de la base: asignar (app) y copiar (base) tienen que dar lo mismo.
type Case = {
  name: string
  flags: string
  list?: number
  goal?: number
  fixed?: number
  share?: number
  sfixed?: number
  min: number | null
  text: string | null
  want: { call_list: number | null; goal: number | null; share_goal: number | null; notes: string | null }
}
const sql = readFileSync('supabase/tests/strategy_guide_086_test.sql', 'utf8')
const cases = JSON.parse(sql.split('$cases$')[1] ?? '[]') as Case[]

const source = (c: Partial<Case>): GuideSource => ({
  uses_call_list: /calls/.test(c.flags ?? ''),
  uses_goal: /goal|calls/.test(c.flags ?? ''),
  uses_share_goal: /share/.test(c.flags ?? ''),
  list_per_hour: c.list ?? null,
  goal_per_hour: c.goal ?? null,
  goal_fixed: c.fixed ?? null,
  share_per_hour: c.share ?? null,
  share_fixed: c.sfixed ?? null,
  instructions: c.text ?? null,
})
const recompra = source({ flags: 'calls', list: 15, goal: 6, text: 'Llamar a los [lista] clientes.' })

describe('guideValues (RF-8607, D10): mismos casos que org_guide_values', () => {
  it('lee los casos de la prueba SQL', () => expect(cases.length).toBeGreaterThan(15))
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    expect(guideValues(source(c), c.min)).toEqual(c.want)
  })
})

describe('minutos (D2)', () => {
  it('cuenta la duración y descarta horarios incompletos o invertidos', () => {
    expect(guideMinutes('10:00', '12:00')).toBe(120)
    expect(guideMinutes('10:00', '')).toBeNull()
    expect(guideMinutes('12:00', '10:00')).toBeNull()
    expect(guideMinutes('10:00', '10:00')).toBeNull()
  })
  it('reparte solo entre los que tienen meta por hora', () => {
    const fija = source({ flags: 'goal', fixed: 10 })
    const texto = source({ flags: '', text: 'X' })
    expect(splitMinutes(120, [recompra, recompra, recompra])).toEqual([40, 40, 40])
    expect(splitMinutes(120, [recompra, fija, texto])).toEqual([120, 120, 120])
    expect(splitMinutes(null, [recompra])).toEqual([null])
  })
})

describe('sugerido y manual (D6)', () => {
  const at = (min: number) => guideValues(recompra, min)
  const start = applyGuide(emptyDraft(), recompra, 120)
  it('llena todo lo que la guía sugiere', () => {
    expect(start.values).toEqual({ call_list: '30', goal: '12', share_goal: '', notes: 'Llamar a los 30 clientes.' })
    expect(start.auto).toEqual(['call_list', 'goal', 'notes'])
    expect(at(120).goal).toBe(12)
  })
  it('cambiar la hora no pisa la meta escrita a mano (H3.2)', () => {
    const d = applyGuide(editField(start, 'goal', '9', recompra), recompra, 60)
    expect(d.values).toMatchObject({ call_list: '15', goal: '9', notes: 'Llamar a los 15 clientes.' })
    expect(d.auto).toEqual(['call_list', 'notes'])
  })
  it('corregir la lista actualiza el texto sugerido, no el manual (H3.3)', () => {
    expect(editField(start, 'call_list', '20', recompra).values.notes).toBe('Llamar a los 20 clientes.')
    const manual = editField(start, 'notes', 'Mío', recompra)
    expect(editField(manual, 'call_list', '20', recompra).values.notes).toBe('Mío')
  })
  it('una lista manual limita la meta sugerida', () => {
    const d = applyGuide(editField(start, 'call_list', '5', recompra), recompra, 120)
    expect(d.values).toMatchObject({ call_list: '5', goal: '5', notes: 'Llamar a los 5 clientes.' })
  })
  it('borrar un campo a mano lo deja vacío', () => {
    expect(applyGuide(editField(start, 'notes', '', recompra), recompra, 60).values.notes).toBe('')
  })
  it('volver a lo sugerido (H3.7)', () => {
    expect(resetDraft(recompra, 120)).toEqual(start)
  })
  it('sin guía no marca nada como automático (H3.8)', () => {
    expect(applyGuide(emptyDraft(), source({ flags: 'goal' }), 60)).toEqual(emptyDraft())
  })
})

describe('guideIssue (D3)', () => {
  const ok = { name: 'Recompra', notes: 'Hacer', placeRequired: false }
  it('exige indicaciones en cada subcanal, nombrándolo', () => {
    expect(guideIssue([ok, { ...ok, name: 'Vales', notes: '  ' }], '')).toEqual({
      index: 1,
      field: 'notes',
      message: 'Escribe las indicaciones de «Vales».',
    })
  })
  it('exige lugar solo si algún subcanal lo pide', () => {
    expect(guideIssue([ok], '')).toBeNull()
    expect(guideIssue([ok, { ...ok, placeRequired: true }], ' ')).toEqual({
      index: 1,
      field: 'place',
      message: 'Escribe el lugar: barrio y calles.',
    })
    expect(guideIssue([{ ...ok, placeRequired: true }], 'B/ Central')).toBeNull()
  })
})

describe('copyDayMessage con pausadas (H5.6)', () => {
  const r = { copied: 3, skipped: 0, overlap: 0 }
  it('nombra las que no se copiaron', () => {
    expect(copyDayMessage({ ...r, paused: 1, paused_names: ['Vales'] }, 'copiadas').text).toBe(
      '✓ 3 copiadas · 1 no se copió por estar pausada: Vales',
    )
    expect(copyDayMessage({ ...r, paused: 2, paused_names: ['A', 'B'] }, 'copiadas').text).toBe(
      '✓ 3 copiadas · 2 no se copiaron por estar pausadas: A, B',
    )
  })
  it('si todas estaban pausadas no dice que no había nada', () => {
    expect(copyDayMessage({ copied: 0, skipped: 0, overlap: 0, paused: 1, paused_names: ['A'] }, 'copiadas')).toEqual({
      text: 'No se copió nada · 1 no se copió por estar pausada: A',
      tone: 'info',
    })
  })
})
