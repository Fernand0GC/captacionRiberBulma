import { describe, expect, it } from 'vitest'
// Módulo puro (sin Supabase): api.ts re-exporta las etiquetas desde acá.
import { RESULT_LABEL, REJECT_REASON_LABEL, contactResultLabel, followupMissing, type FollowupDraft } from '@/features/followup/followupRules'
import { validateManageSearch } from '@/features/prospects/search'

// Spec 063 · Resultado «Rechazado» con motivo obligatorio.
const base: FollowupDraft = {
  result: 'rejected',
  rejectReason: null,
  note: '',
  visit: '2026-12-13T10:00',
  callback: '2026-12-13T09:00',
  productId: null,
}

describe('063 · etiquetas', () => {
  it('el resultado y sus motivos tienen texto en español', () => {
    expect(RESULT_LABEL.rejected).toBe('Rechazado')
    expect(REJECT_REASON_LABEL.debtor).toBe('Cliente moroso')
    expect(REJECT_REASON_LABEL.other).toBe('Otro')
  })

  it('el historial muestra el motivo junto al resultado', () => {
    expect(contactResultLabel('rejected', 'debtor')).toBe('Rechazado · Cliente moroso')
    expect(contactResultLabel('rejected', 'other')).toBe('Rechazado · Otro')
    expect(contactResultLabel('rejected', null)).toBe('Rechazado')
    expect(contactResultLabel('sold', null)).toBe('Compró')
  })
})

describe('063 · Guardar se habilita solo con lo obligatorio', () => {
  it('sin resultado falta todo', () => {
    expect(followupMissing({ ...base, result: null })).toBe(true)
  })

  it('rechazado sin motivo: falta', () => {
    expect(followupMissing(base)).toBe(true)
  })

  it('cliente moroso: la observación es opcional', () => {
    expect(followupMissing({ ...base, rejectReason: 'debtor' })).toBe(false)
  })

  it('otro: exige observación, sin contar espacios', () => {
    expect(followupMissing({ ...base, rejectReason: 'other' })).toBe(true)
    expect(followupMissing({ ...base, rejectReason: 'other', note: '   ' })).toBe(true)
    expect(followupMissing({ ...base, rejectReason: 'other', note: 'Agresivo con el personal' })).toBe(false)
  })

  it('caracterización: las reglas de los demás resultados no cambian', () => {
    expect(followupMissing({ ...base, result: 'not_interested' })).toBe(false)
    expect(followupMissing({ ...base, result: 'visit_store', visit: '' })).toBe(true)
    expect(followupMissing({ ...base, result: 'visit_store' })).toBe(false)
    expect(followupMissing({ ...base, result: 'call_later', callback: '' })).toBe(true)
    expect(followupMissing({ ...base, result: 'sold' })).toBe(true)
    expect(followupMissing({ ...base, result: 'sold', productId: 3 })).toBe(false)
  })
})

describe('063 · filtro de resultado en Gestión', () => {
  it('acepta «rejected» en la URL', () => {
    expect(validateManageSearch({ resultado: 'rejected' }).resultado).toBe('rejected')
  })
})
