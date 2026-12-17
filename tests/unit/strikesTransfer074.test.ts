import { describe, expect, it } from 'vitest'
// Spec 074 (v2) · Strikes justos, «Esperando respuesta», traspaso por ausencia y «Sin contactar +5 días».
// Lógica pura (sin Supabase).
import {
  RESULT_LABEL,
  followupMissing,
  resultsForMethod,
  strikeHint,
  type FollowupDraft,
} from '@/features/followup/followupRules'
import {
  TRANSFER_REASON_LABEL,
  UNCONTACTED_LIMIT,
  assignBlockMessage,
  uncontactedLabel,
  suggestTransferQuotas,
  transferReady,
} from '@/features/prospects/transferRules'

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

describe('074 · etiquetas y Guardar sin la v1 (RF-7406, RF-7407)', () => {
  it('«Esperando respuesta» en español', () => {
    expect(RESULT_LABEL.awaiting_reply).toBe('Esperando respuesta')
  })

  it('followupMissing vuelve a su firma original: sin motivo de cobertura', () => {
    expect(followupMissing(draft)).toBe(false)
    expect(followupMissing({ ...draft, result: 'visit_store' })).toBe(true)
    expect(followupMissing.length).toBe(1)
  })
})

describe('074 · motivos del traspaso (D5)', () => {
  it('solo Vacaciones, Libre y Retirado (sin «Otro»)', () => {
    expect(TRANSFER_REASON_LABEL).toEqual({ vacation: 'Vacaciones', day_off: 'Libre', retired: 'Retirado' })
  })
})

describe('074 · propuesta de reparto del traspaso (D10, H6.2)', () => {
  it('compensa la carga: quien tiene menos recibe más', () => {
    const q = suggestTransferQuotas(40, [
      { id: 'juan', load: 12 },
      { id: 'ana', load: 5 },
      { id: 'sup', load: 8 },
    ])
    // Llenado por niveles: al final todos quedan con carga parecida (21 o 22 cada uno).
    expect(q.juan + q.ana + q.sup).toBe(40)
    expect(q.ana).toBeGreaterThan(q.sup)
    expect(q.sup).toBeGreaterThan(q.juan)
    const finales = [12 + q.juan, 5 + q.ana, 8 + q.sup]
    expect(Math.max(...finales) - Math.min(...finales)).toBeLessThanOrEqual(1)
  })

  it('cada cliente va a quien tenga menor carga acumulada; empate: el primero de la lista', () => {
    expect(suggestTransferQuotas(3, [
      { id: 'a', load: 0 },
      { id: 'b', load: 0 },
    ])).toEqual({ a: 2, b: 1 })
    expect(suggestTransferQuotas(1, [
      { id: 'a', load: 4 },
      { id: 'b', load: 4 },
    ])).toEqual({ a: 1, b: 0 })
  })

  it('una sola persona recibe todo', () => {
    expect(suggestTransferQuotas(7, [{ id: 'a', load: 30 }])).toEqual({ a: 7 })
  })

  it('total 0 o sin personas: todo en 0', () => {
    expect(suggestTransferQuotas(0, [{ id: 'a', load: 1 }, { id: 'b', load: 2 }])).toEqual({ a: 0, b: 0 })
    expect(suggestTransferQuotas(10, [])).toEqual({})
  })

  it('al destildar clientes se recalcula con el nuevo total (H6.3)', () => {
    const q = suggestTransferQuotas(38, [
      { id: 'juan', load: 12 },
      { id: 'ana', load: 5 },
      { id: 'sup', load: 8 },
    ])
    expect(q.juan + q.ana + q.sup).toBe(38)
  })
})

describe('074 · botón «Traspasar» (H6.2)', () => {
  it('listo solo con motivo, total > 0, sin negativos y la suma igual al total', () => {
    expect(transferReady(40, { a: 20, b: 20 }, 'vacation')).toBe(true)
    expect(transferReady(40, { a: 20, b: 20 }, null)).toBe(false)
    // Spec 080: la suma menor al total solo se rechaza con «Retirado» (Libre/Vacaciones aceptan una parte).
    expect(transferReady(40, { a: 20, b: 19 }, 'retired')).toBe(false)
    expect(transferReady(40, { a: 41, b: -1 }, 'retired')).toBe(false)
    expect(transferReady(0, {}, 'vacation')).toBe(false)
  })
})

describe('074 · «Sin contactar +5 días» (H7, H4)', () => {
  it('el límite es 5 días', () => {
    expect(UNCONTACTED_LIMIT).toBe(5)
  })

  it('la marca de la fila aparece desde el 6.º día', () => {
    expect(uncontactedLabel(6)).toBe('Sin contactar · 6 días')
    expect(uncontactedLabel(12)).toBe('Sin contactar · 12 días')
    expect(uncontactedLabel(5)).toBeNull()
    expect(uncontactedLabel(0)).toBeNull()
    expect(uncontactedLabel(null)).toBeNull()
  })

  it('assignBlockMessage explica el rechazo de reasignar', () => {
    expect(assignBlockMessage('too_soon')).toBe(
      'Algunos clientes todavía están dentro de los 5 días de su responsable. Se pueden reasignar cuando aparezcan en «Sin contactar +5 días».',
    )
    expect(assignBlockMessage('in_followup')).toBe(
      'Algunos clientes ya están en seguimiento con su responsable. Para moverlos usa «Traspasar clientes» desde Actividad.',
    )
    expect(assignBlockMessage('to_user')).toBeNull()
  })
})
