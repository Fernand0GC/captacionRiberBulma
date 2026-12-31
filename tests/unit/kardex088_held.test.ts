import { describe, expect, it } from 'vitest'
import { finalOf, moved, outgoing, problems, refreshInitials, tomorrow, totals, type KardexItem } from '@/features/kardex/logic'
import { movedChanges, resetItems, resetSummary } from '@/features/kardex/reset'

// Spec 088, D21: garantía y prestados, aparte y de un día al otro.
const eq = (name: string, initial: number, extra: Partial<KardexItem> = {}): KardexItem => ({
  class: 'phone', name, initial, initial_reason: '', supplier: 0, collections: 0, other_branch: 0, from_branch: null,
  sold: 0, sent: 0, to_branch: null, adjusted: 0, adjusted_reason: '', warranty: 0, loaned: 0, ...extra,
})
const was = (name: string, units: number, warranty = 0, loaned = 0) => ({ class: 'phone' as const, name, units, warranty, loaned })
const R = 'XIAOMI REDMI 14C 4-128'

describe('088 · no son salidas', () => {
  it.each([{ warranty: 1 }, { loaned: 1 }])('%o: otras salidas 0, final 0, mañana 1', (extra) => {
    const item = eq(R, 1, extra)
    expect([outgoing(item), finalOf(item), tomorrow(item)]).toEqual([0, 0, 1])
  })
  it('enviados y ajuste sí', () => expect(outgoing(eq(R, 5, { sent: 1, adjusted: 2 }))).toBe(3))
  it('la planilla de Jessica: 46 inicial, 12 vendidos, 33 final y 1 en garantía', () => {
    expect(totals([eq('RESTO', 45, { sold: 12 }), eq(R, 1, { warranty: 1 })], 'phone')).toEqual({
      initial: 46, income: 0, sold: 12, outgoing: 0, final: 33, warranty: 1, loaned: 0,
    })
  })
  it('más de lo disponible: negativo y no cierra', () => {
    const item = eq(R, 1, { warranty: 1, loaned: 1 })
    expect(finalOf(item)).toBe(-1)
    expect(problems([item], [was(R, 1)]).map((p) => p.code)).toEqual(['negative'])
  })
})

describe('088 · qué es un movimiento', () => {
  const previous = [was(R, 1, 1)]
  it('seguir en garantía no lo es; volver, sí', () => {
    expect(moved(eq(R, 1, { warranty: 1 }), previous)).toBe(false)
    expect(moved(eq(R, 1), previous)).toBe(true)
    expect(moved(eq(R, 1, { loaned: 1 }), previous)).toBe(true)
  })
  it('sin cierre anterior, tener garantía lo es', () => {
    expect(moved(eq('A', 0, { warranty: 1 }), null)).toBe(true)
    expect(moved(eq('A', 0), null)).toBe(false)
  })
  it('los demás siguen contando', () => {
    for (const extra of [{ sold: 1 }, { supplier: 1 }, { sent: 1 }, { adjusted: 1 }, { initial: 2 }])
      expect(moved(eq(R, 1, { warranty: 1, ...extra }), previous)).toBe(true)
  })
})

describe('088 · empezar de nuevo vuelve al último cierre', () => {
  const previous = [was(R, 3, 1, 1)]
  const open = eq(R, 3, { warranty: 1, loaned: 1 })
  it('con su garantía y sus prestados', () => expect(resetItems([eq(R, 3, { sold: 1 })], previous)).toEqual([open]))
  it('recién abierto no hay nada que borrar; si cambió la garantía, sí', () => {
    expect(resetSummary([open], previous)).toBeNull()
    expect(resetSummary([eq(R, 3, { loaned: 1 })], previous)).toEqual({ sold: 0, income: 0, outgoing: 0, held: 1, removed: 0 })
  })
  it('sin cierre anterior quedan en cero', () => {
    expect(resetItems([open], null)).toEqual([eq(R, 3)])
    expect(resetSummary([open], null)).toMatchObject({ held: 1 })
  })
})

describe('088 · actualizar iniciales', () => {
  it('trae la garantía de los equipos que agrega', () => {
    expect(refreshInitials([], [was(R, 2, 1, 1)])).toEqual([eq(R, 2, { warranty: 1, loaned: 1 })])
  })
  it('no toca la de los que ya están', () => {
    expect(refreshInitials([eq(R, 1)], [was(R, 2, 1)])).toEqual([eq(R, 2)])
    expect(refreshInitials([eq(R, 1, { warranty: 1 })], [was(R, 2)])).toEqual([eq(R, 2, { warranty: 1 })])
  })
  it('no borra un equipo que solo tiene garantía o préstamo', () => {
    for (const extra of [{ warranty: 1 }, { loaned: 1 }])
      expect(refreshInitials([eq(R, 1, extra)], [])).toEqual([eq(R, 0, extra)])
  })
  it('la garantía arrastrada no dispara el aviso de doble descuento', () => {
    expect(movedChanges([eq(R, 1, { warranty: 1 })], [was(R, 2, 1)])).toBe(0)
  })
})
