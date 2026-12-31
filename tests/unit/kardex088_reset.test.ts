import { describe, expect, it } from 'vitest'
import type { KardexItem } from '@/features/kardex/logic'
import { movedChanges, resetItems, resetSummary } from '@/features/kardex/reset'

// Spec 088, D18 y D19.
const eq = (name: string, initial: number, extra: Partial<KardexItem> = {}): KardexItem => ({
  class: 'phone', name, initial, initial_reason: '', supplier: 0, collections: 0, other_branch: 0, from_branch: null,
  sold: 0, sent: 0, to_branch: null, adjusted: 0, adjusted_reason: '', warranty: 0, loaned: 0, ...extra,
})
const previous = [
  { class: 'phone' as const, name: 'HONOR X7D 6-256', units: 1, warranty: 0, loaned: 0 },
  { class: 'major' as const, name: 'LG TV 43', units: 2, warranty: 0, loaned: 0 },
]
const loaded = [
  eq('HONOR X7D 6-256', 3, { sold: 2 }),
  eq('HONOR PLAY 20A 4-128', 1, { sold: 1 }),
  eq('NUEVO', 0, { supplier: 3, sent: 1, to_branch: 7, adjusted: 1, adjusted_reason: 'se rompió', warranty: 1 }),
]

describe('088 · empezar de nuevo (D18)', () => {
  it('queda igual que un día recién abierto desde el último cierre', () => {
    expect(resetItems(loaded, previous)).toEqual([eq('HONOR X7D 6-256', 1), eq('LG TV 43', 2, { class: 'major' })])
  })
  it('borra también un inicial cambiado con motivo', () => {
    expect(resetItems([eq('HONOR X7D 6-256', 9, { initial_reason: 'conteo físico' })], [previous[0]!])).toEqual([eq('HONOR X7D 6-256', 1)])
  })
  it('último cierre sin saldo: queda vacío', () => expect(resetItems(loaded, [])).toEqual([]))
  it('sin cierre anterior conserva equipos e iniciales y borra lo demás', () => {
    expect(resetItems(loaded, null)).toEqual([eq('HONOR X7D 6-256', 3), eq('HONOR PLAY 20A 4-128', 1), eq('NUEVO', 0)])
  })
  it('no muta lo cargado, para poder deshacer', () => {
    const copy = structuredClone(loaded)
    resetItems(loaded, previous); resetItems(loaded, null)
    expect(loaded).toEqual(copy)
  })
})

describe('088 · qué se borra', () => {
  it('suma movimientos y cuenta los equipos que se van', () => {
    expect(resetSummary(loaded, previous)).toEqual({ sold: 3, income: 3, outgoing: 2, held: 1, removed: 2 })
  })
  it('null si no hay nada que borrar', () => {
    expect(resetSummary(resetItems(loaded, previous), previous)).toBeNull()
    expect(resetSummary([eq('A', 4)], null)).toBeNull()
    expect(resetSummary([], [])).toBeNull()
  })
  it('un inicial distinto, un motivo, un destino suelto o un equipo que falta también cuentan', () => {
    const p = [previous[0]!]
    const zero = { sold: 0, income: 0, outgoing: 0, held: 0, removed: 0 }
    expect(resetSummary([eq('HONOR X7D 6-256', 5)], p)).toEqual(zero)
    expect(resetSummary([eq('HONOR X7D 6-256', 1, { to_branch: 7 })], p)).toEqual(zero)
    expect(resetSummary([eq('HONOR X7D 6-256', 1, { initial_reason: 'algo' })], p)).toEqual(zero)
    expect(resetSummary([], p)).toEqual(zero)
  })
  it('el orden y la forma de escribir el nombre no cuentan', () => {
    expect(resetSummary([eq('LG TV-43', 2, { class: 'major' }), eq('Honor X7D 6GB/256GB', 1)], previous)).toBeNull()
  })
})

describe('088 · doble descuento (D19)', () => {
  it('cuenta los equipos cuyo inicial cambia y ya tienen movimientos', () => {
    expect(movedChanges(loaded, previous)).toBe(2)
  })
  it('no avisa si cambian equipos sin movimientos o si el inicial ya coincide', () => {
    expect(movedChanges([eq('HONOR X7D 6-256', 5)], previous)).toBe(0)
    expect(movedChanges([eq('HONOR X7D 6-256', 1, { sold: 1 })], previous)).toBe(0)
    expect(movedChanges([eq('HONOR X7D 6-256', 5, { sold: 1, initial_reason: 'conteo físico' })], previous)).toBe(0)
    expect(movedChanges(loaded, null)).toBe(0)
  })
})
