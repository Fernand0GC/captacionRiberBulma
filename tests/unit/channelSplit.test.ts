import { describe, expect, it } from 'vitest'
import {
  changeMessage,
  channelTotals,
  cleanSplit,
  shouldAsk,
  splitAssigned,
  splitState,
  splitSummary,
  splitUnknown,
  visibleOptions,
  type ChannelOption,
  type ChannelSplit,
} from '@/features/goals/channelSplit'
import { emptyUnits } from '@/features/goals/sales'

// Spec 057 · RF-5707. Opciones en el orden que manda la base (más usados primero, D6).
const opt = (id: number, name: string, uses = 0, active = true): ChannelOption => ({ id, name, active, uses })
const OPTIONS: ChannelOption[] = [
  opt(13, 'Visita', 9),
  opt(5, 'Facebook', 6),
  opt(27, 'WhatsApp', 2),
  opt(1, 'Volanteo', 1),
  opt(4, 'TikTok'),
  opt(6, 'Messenger'),
  opt(28, 'Tienda'),
  opt(8, 'E-commerce', 0, false),
]
const split: ChannelSplit = { phones_credit: { '5': 3, '13': 4 } }

describe('reparto por medio (spec 057)', () => {
  it('suma lo repartido y calcula «Sin identificar» sin negativos', () => {
    expect(splitAssigned(split, 'phones_credit')).toBe(7)
    expect(splitAssigned(split, 'phones_cash')).toBe(0)
    expect(splitUnknown(8, split, 'phones_credit')).toBe(1)
    expect(splitUnknown(6, split, 'phones_credit')).toBe(0)
  })

  it('estado de la casilla', () => {
    expect(splitState(0, split, 'phones_credit')).toBe('none')
    expect(splitState(8, {}, 'phones_credit')).toBe('empty')
    expect(splitState(8, split, 'phones_credit')).toBe('partial')
    expect(splitState(7, split, 'phones_credit')).toBe('complete')
    expect(splitState(6, split, 'phones_credit')).toBe('over')
  })

  it('resumen de la casilla (H1.3, H1.4, H2.4)', () => {
    expect(splitSummary(8, split, 'phones_credit', OPTIONS)).toBe('Visita 4 · Facebook 3 · 1 sin identificar')
    expect(splitSummary(7, split, 'phones_credit', OPTIONS)).toBe('Visita 4 · Facebook 3')
    expect(splitSummary(8, {}, 'phones_credit', OPTIONS)).toBe('8 sin identificar · repartir')
    expect(splitSummary(6, split, 'phones_credit', OPTIONS)).toBe('Repartiste de más: revisar')
    expect(splitSummary(0, split, 'phones_credit', OPTIONS)).toBeNull()
    // Empate: por nombre.
    expect(splitSummary(4, { phones_cash: { '27': 2, '5': 2 } }, 'phones_cash', OPTIONS)).toBe('Facebook 2 · WhatsApp 2')
  })

  it('opciones visibles: 5 activos primero y los que tienen valor siempre (D6, H1.8)', () => {
    expect(visibleOptions(OPTIONS, undefined, false).map((o) => o.id)).toEqual([13, 5, 27, 1, 4])
    expect(visibleOptions(OPTIONS, { '28': 1 }, false).map((o) => o.id)).toEqual([13, 5, 27, 1, 4, 28])
    expect(visibleOptions(OPTIONS, undefined, true).map((o) => o.id)).toEqual([13, 5, 27, 1, 4, 6, 28])
    expect(visibleOptions(OPTIONS, { '8': 2 }, true).map((o) => o.id)).toEqual([13, 5, 27, 1, 4, 6, 28, 8])
  })

  it('aviso al cambiar el número (H2.1, H2.2)', () => {
    expect(changeMessage(8, 6, 7)).toBe('Cambiaste de 8 a 6: quita 1.')
    expect(changeMessage(8, 10, 7)).toBe('Cambiaste de 8 a 10: reparte 3 más.')
    expect(changeMessage(8, 10, 0)).toBeNull()
    expect(changeMessage(0, 8, 0)).toBeNull()
    expect(changeMessage(8, 7, 7)).toBeNull()
  })

  it('pregunta solo si cambió y no es 0 (H1.6, D3)', () => {
    expect(shouldAsk(0, 8)).toBe(true)
    expect(shouldAsk(8, 8)).toBe(false)
    expect(shouldAsk(8, 0)).toBe(false)
    expect(shouldAsk(8, 6)).toBe(true)
  })

  it('limpia lo que se envía: sin ceros ni casillas en 0', () => {
    const units = { ...emptyUnits(), phones_credit: 8 }
    expect(cleanSplit(units, { phones_credit: { '5': 3, '13': 0 }, phones_cash: { '5': 2 }, appliances_cash: {} })).toEqual({
      phones_credit: { '5': 3 },
    })
  })

  it('totales por medio de uno o varios turnos (H3.3, H3.4)', () => {
    const morning = { ...emptyUnits(), phones_credit: 8, appliances_credit: 10 }
    const afternoon = { ...emptyUnits(), phones_cash: 2 }
    const res = channelTotals(
      [morning, afternoon],
      [{ phones_credit: { '5': 3, '13': 4 }, appliances_credit: { '13': 6 } }, { phones_cash: { '5': 2 } }],
      OPTIONS,
    )
    expect(res.rows).toEqual([
      { id: 13, name: 'Visita', units: 10 },
      { id: 5, name: 'Facebook', units: 5 },
    ])
    expect(res.unknown).toBe(5)
  })
})
