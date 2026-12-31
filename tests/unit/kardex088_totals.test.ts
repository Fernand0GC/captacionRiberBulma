import { describe, expect, it } from 'vitest'
import { finalOf, totals, type KardexItem } from '@/features/kardex/logic'

// Spec 088, D17: total por sección.
const eq = (name: string, initial: number, extra: Partial<KardexItem> = {}): KardexItem => ({
  class: 'phone', name, initial, initial_reason: '', supplier: 0, collections: 0, other_branch: 0, from_branch: null,
  sold: 0, sent: 0, to_branch: null, adjusted: 0, adjusted_reason: '', warranty: 0, loaned: 0, ...extra,
})

describe('088 · total por sección (D17)', () => {
  const items = [
    eq('A', 5, { supplier: 2, collections: 1, other_branch: 1, sold: 3, sent: 1, adjusted: 1, warranty: 1, loaned: 1 }),
    eq('B', 9, { sold: 1 }),
    eq('C', 100, { class: 'major', sold: 50 }),
  ]
  it('suma las siete columnas; garantía y prestados no son salidas (D21), solo de su clase', () => {
    expect(totals(items, 'phone')).toEqual({ initial: 14, income: 4, sold: 4, outgoing: 2, final: 10, warranty: 1, loaned: 1 })
    expect(totals(items, 'major')).toEqual({ initial: 100, income: 0, sold: 50, outgoing: 0, final: 50, warranty: 0, loaned: 0 })
  })
  it('el final es la suma de los finales y cumple la cuenta de D7', () => {
    const t = totals(items, 'phone')
    expect(t.final).toBe(finalOf(items[0]!) + finalOf(items[1]!))
    expect(t.final).toBe(t.initial + t.income - t.sold - t.outgoing - t.warranty - t.loaned)
  })
  it('un negativo resta, no se esconde', () => {
    expect(totals([eq('A', 1, { sold: 3 }), eq('B', 1)], 'phone').final).toBe(-1)
  })
  it('sin equipos todo es cero', () => {
    expect(totals(items, 'minor')).toEqual({ initial: 0, income: 0, sold: 0, outgoing: 0, final: 0, warranty: 0, loaned: 0 })
  })
})
