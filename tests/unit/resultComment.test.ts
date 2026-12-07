import { describe, expect, it } from 'vitest'
import { resultComment } from '@/features/organization/logic'

// Spec 050, RF-09: cómo se muestra el comentario del resultado bajo el resultado.
const row = (over: Partial<Parameters<typeof resultComment>[0]> = {}) => ({
  profile_id: 'aux',
  result_notes: 'Llegaron pocos',
  result_notes_by: 'aux',
  result_notes_by_name: 'Auxiliar Verdolago',
  ...over,
})

describe('resultComment', () => {
  it('sin comentario no muestra nada', () => {
    expect(resultComment(row({ result_notes: null }))).toBeNull()
  })
  it('si lo escribió la persona de la fila, solo el texto', () => {
    expect(resultComment(row())).toBe('“Llegaron pocos”')
  })
  it('si lo escribió otra persona, con su nombre', () => {
    expect(resultComment(row({ result_notes_by: 'enc', result_notes_by_name: 'Encargado Verdolago' })))
      .toBe('“Llegaron pocos” — Encargado Verdolago')
  })
  it('sin autor conocido, solo el texto', () => {
    expect(resultComment(row({ result_notes_by: null, result_notes_by_name: null }))).toBe('“Llegaron pocos”')
  })
})
