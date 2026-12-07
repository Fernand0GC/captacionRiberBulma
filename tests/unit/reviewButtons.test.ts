import { describe, expect, it } from 'vitest'
import { eyeAction, eyeLabel, messageLabel, type ReviewSummary } from '@/features/organization/review'

// Ajuste de la spec 049 (2026-12-07): 👁 da visto con un toque o muestra quiénes la vieron; 💬 abre observaciones.
const summary = (over: Partial<ReviewSummary> = {}): ReviewSummary => ({
  id: 'a1',
  version: 2,
  observations: 0,
  signers: 0,
  my_version: null,
  can_sign: true,
  can_reply: false,
  ...over,
})

describe('eyeAction', () => {
  it('C1: sin visto propio y puede firmar → registra', () => {
    expect(eyeAction(summary())).toBe('sign')
  })
  it('C2: visto viejo → registra de nuevo', () => {
    expect(eyeAction(summary({ my_version: 1 }))).toBe('sign')
  })
  it('C3: visto vigente → muestra quiénes la vieron', () => {
    expect(eyeAction(summary({ my_version: 2 }))).toBe('list')
  })
  it('C4: no puede firmar (auxiliar o asignación propia) → solo la lista', () => {
    expect(eyeAction(summary({ can_sign: false }))).toBe('list')
    expect(eyeAction(summary({ can_sign: false, my_version: 1 }))).toBe('list')
  })
  it('sin resumen todavía → solo la lista (no firma a ciegas)', () => {
    expect(eyeAction(undefined)).toBe('list')
  })
})

describe('eyeLabel y messageLabel (C11)', () => {
  it('ojito según el estado', () => {
    expect(eyeLabel(summary())).toBe('Dar visto')
    expect(eyeLabel(summary({ my_version: 1 }))).toBe('Dar visto')
    expect(eyeLabel(summary({ my_version: 2 }))).toBe('Visto por ti')
    expect(eyeLabel(summary({ can_sign: false }))).toBe('Quiénes la vieron')
    expect(eyeLabel(undefined)).toBe('Quiénes la vieron')
  })
  it('mensaje con la cantidad de observaciones', () => {
    expect(messageLabel(summary({ observations: 2 }))).toBe('Observaciones (2)')
    expect(messageLabel(undefined)).toBe('Observaciones (0)')
  })
})
