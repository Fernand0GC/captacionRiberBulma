import { describe, expect, it } from 'vitest'
import type { KardexItem } from '@/features/kardex/logic'
import { printSections } from '@/features/kardex/print'

// Spec 088, D20.
const eq = (name: string, initial: number, extra: Partial<KardexItem> = {}): KardexItem => ({
  class: 'phone', name, initial, initial_reason: '', supplier: 0, collections: 0, other_branch: 0, from_branch: null,
  sold: 0, sent: 0, to_branch: null, adjusted: 0, adjusted_reason: '', warranty: 0, loaned: 0, ...extra,
})
const branches = [{ id: 7, name: 'TRINIDAD' }]

describe('088 · hoja impresa (D20)', () => {
  const items = [
    eq('SPARK 40', 5, { supplier: 2, other_branch: 1, from_branch: 7, sold: 3, sent: 1, to_branch: 7, warranty: 1, loaned: 1, adjusted: 1, adjusted_reason: 'se rompió' }),
    eq('SPARK 5', 9, { initial_reason: 'conteo físico' }),
    eq('LG TV', 2, { class: 'major', sold: 3 }),
  ]
  const sections = printSections(items, branches)
  it('solo secciones con equipos, en el orden de la pantalla', () => {
    expect(sections.map((s) => s.class)).toEqual(['phone', 'major'])
    expect(printSections([], branches)).toEqual([])
  })
  it('ordena por nombre como la pantalla y no muta', () => {
    expect(sections[0]!.rows.map((r) => r.name)).toEqual(['SPARK 5', 'SPARK 40'])
    expect(items[0]!.name).toBe('SPARK 40')
  })
  it('separa las salidas: inicial, ingresos, vendidos, enviados, ajuste, final y, aparte, garantía y prestados (D21)', () => {
    expect(sections[0]!.rows[1]!.values).toEqual([5, 3, 3, 1, 1, 1, 1, 1])
    expect(sections[0]!.total).toEqual([14, 3, 3, 1, 1, 10, 1, 1])
  })
  it('un final negativo se imprime negativo', () => expect(sections[1]!.total[5]).toBe(-1))
  it('explica sucursales y motivos', () => {
    expect(sections[0]!.rows[1]!.details).toEqual(['Desde TRINIDAD: 1', 'Hacia TRINIDAD: 1', 'Ajuste: se rompió'])
    expect(sections[0]!.rows[0]!.details).toEqual(['Inicial: conteo físico'])
    expect(sections[1]!.rows[0]!.details).toEqual([])
  })
  it('no inventa la sucursal que falta elegir', () => {
    expect(printSections([eq('A', 1, { sent: 1 })], branches)[0]!.rows[0]!.details).toEqual(['Hacia sucursal sin elegir: 1'])
  })
})
