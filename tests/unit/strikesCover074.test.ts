import { describe, expect, it } from 'vitest'
// Spec 074 · Strikes justos, «Esperando respuesta» y motivo al cubrir o reasignar. Lógica pura (sin Supabase).
import {
  COVER_REASON_LABEL,
  RESULT_LABEL,
  followupMissing,
  needsCoverReason,
  resultsForMethod,
  strikeHint,
  type FollowupDraft,
} from '@/features/followup/followupRules'
import { REASSIGN_REASON_LABEL, reassignMissing, reassignNeedsReason } from '@/features/prospects/reassignRules'

const draft: FollowupDraft = {
  result: 'looking_product',
  rejectReason: null,
  note: '',
  visit: '',
  callback: '',
  productId: null,
}

describe('074 · resultados según cómo fue el contacto (H1.2)', () => {
  it('con mensaje: «Esperando respuesta» y no «No contestó»', () => {
    const r = resultsForMethod('message')
    expect(r).toContain('awaiting_reply')
    expect(r).not.toContain('no_answer')
  })

  it('con llamada: «No contestó» y no «Esperando respuesta»', () => {
    for (const m of ['whatsapp_call', 'call'] as const) {
      const r = resultsForMethod(m)
      expect(r).toContain('no_answer')
      expect(r).not.toContain('awaiting_reply')
    }
  })

  it('en tienda: ninguno de los dos', () => {
    const r = resultsForMethod('store')
    expect(r).not.toContain('no_answer')
    expect(r).not.toContain('awaiting_reply')
  })

  it('los demás resultados siguen en todos los métodos', () => {
    for (const m of ['whatsapp_call', 'message', 'store'] as const) {
      expect(resultsForMethod(m)).toEqual(
        expect.arrayContaining(['looking_product', 'visit_store', 'call_later', 'very_interested', 'sold', 'not_interested', 'wrong_number', 'rejected']),
      )
    }
  })
})

describe('074 · aviso de strikes en el botón «No contestó» (H2.5)', () => {
  it('sin strike hoy: cuántos quedan', () => {
    expect(strikeHint(0, false)).toBe('quedan 3 de 3')
    expect(strikeHint(2, false)).toBe('quedan 1 de 3')
  })

  it('con strike hoy: no suma', () => {
    expect(strikeHint(1, true)).toBe('hoy ya contó · no suma')
  })
})

describe('074 · motivo al cubrir a un compañero (H3)', () => {
  it('se pide solo si el cliente tiene otro responsable', () => {
    expect(needsCoverReason({ assigned_to: 'aux' }, 'enc')).toBe(true)
    expect(needsCoverReason({ assigned_to: 'enc' }, 'enc')).toBe(false)
    expect(needsCoverReason({ assigned_to: null }, 'enc')).toBe(false)
  })

  it('Guardar espera el motivo cuando hace falta', () => {
    expect(followupMissing(draft, { needsCover: true })).toBe(true)
    expect(followupMissing({ ...draft, coverReason: 'vacation' }, { needsCover: true })).toBe(false)
    expect(followupMissing(draft, { needsCover: false })).toBe(false)
    expect(followupMissing(draft)).toBe(false)
  })

  it('etiquetas en español', () => {
    expect(COVER_REASON_LABEL).toEqual({ retired: 'Retirado', day_off: 'Libre', vacation: 'Vacaciones' })
    expect(RESULT_LABEL.awaiting_reply).toBe('Esperando respuesta')
  })
})

describe('074 · motivo al reasignar (H4)', () => {
  it('se pide si alguna fila tiene otro responsable', () => {
    expect(reassignNeedsReason([{ assigned_to: null }], 'sup')).toBe(false)
    expect(reassignNeedsReason([{ assigned_to: 'sup' }], 'sup')).toBe(false)
    expect(reassignNeedsReason([{ assigned_to: null }, { assigned_to: 'aux' }], 'sup')).toBe(true)
  })

  it('«Otro» exige observación', () => {
    expect(reassignMissing(true, null, '')).toBe(true)
    expect(reassignMissing(true, 'vacation', '')).toBe(false)
    expect(reassignMissing(true, 'other', '   ')).toBe(true)
    expect(reassignMissing(true, 'other', 'equilibrar carga')).toBe(false)
    expect(reassignMissing(false, null, '')).toBe(false)
  })

  it('etiquetas en español', () => {
    expect(REASSIGN_REASON_LABEL).toEqual({ retired: 'Retirado', day_off: 'Libre', vacation: 'Vacaciones', other: 'Otro' })
  })
})
