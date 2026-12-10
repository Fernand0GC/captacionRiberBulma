import { describe, expect, it } from 'vitest'
import {
  cellsWithUnits,
  changeMessage,
  channelCoverage,
  channelTotals,
  cleanSplit,
  fillRemaining,
  missingCells,
  remainingText,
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

  it('resumen de la casilla (H1.3, H1.4, H2.4; textos de falta de la spec 059)', () => {
    expect(splitSummary(8, split, 'phones_credit', OPTIONS)).toBe('Visita 4 · Facebook 3 · ⚠ falta 1 · tocar aquí')
    expect(splitSummary(9, split, 'phones_credit', OPTIONS)).toBe('Visita 4 · Facebook 3 · ⚠ faltan 2 · tocar aquí')
    expect(splitSummary(7, split, 'phones_credit', OPTIONS)).toBe('Visita 4 · Facebook 3')
    expect(splitSummary(8, {}, 'phones_credit', OPTIONS)).toBe('⚠ Falta elegir de dónde salieron las 8 · tocar aquí')
    expect(splitSummary(1, {}, 'phones_credit', OPTIONS)).toBe('⚠ Falta elegir de dónde salió 1 · tocar aquí')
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

// Spec 059 · RF-5905: el medio es obligatorio.
describe('medio obligatorio (spec 059)', () => {
  const units = { ...emptyUnits(), phones_credit: 8, appliances_cash: 2, small_appliances_cash: 3 }

  it('casillas que faltan: solo las incompletas, en el orden de las casillas', () => {
    const s: ChannelSplit = { phones_credit: { '5': 5 }, appliances_cash: { '28': 2 }, small_appliances_cash: { '5': 4 } }
    expect(missingCells(units, s)).toEqual([
      { key: 'phones_credit', units: 8, state: 'partial', missing: 3, over: 0 },
      { key: 'small_appliances_cash', units: 3, state: 'over', missing: 0, over: 1 },
    ])
    expect(missingCells(units, {})).toEqual([
      { key: 'phones_credit', units: 8, state: 'empty', missing: 8, over: 0 },
      { key: 'appliances_cash', units: 2, state: 'empty', missing: 2, over: 0 },
      { key: 'small_appliances_cash', units: 3, state: 'empty', missing: 3, over: 0 },
    ])
    expect(missingCells(emptyUnits(), {})).toEqual([])
  })

  it('todas las casillas con cantidad, con su estado (pantalla de faltantes)', () => {
    const s: ChannelSplit = { phones_credit: { '5': 8 }, appliances_cash: { '28': 1 } }
    expect(cellsWithUnits(units, s)).toEqual([
      { key: 'phones_credit', units: 8, state: 'complete', missing: 0, over: 0 },
      { key: 'appliances_cash', units: 2, state: 'partial', missing: 1, over: 0 },
      { key: 'small_appliances_cash', units: 3, state: 'empty', missing: 3, over: 0 },
    ])
  })

  it('tocar el nombre pone lo que falta en ese medio (D3)', () => {
    expect(fillRemaining(8, { '5': 2 }, 28)).toEqual({ '5': 2, '28': 6 })
    expect(fillRemaining(8, { '5': 2, '28': 1 }, 28)).toEqual({ '5': 2, '28': 6 })
    expect(fillRemaining(8, {}, 13)).toEqual({ '13': 8 })
    const full = { '5': 8 }
    expect(fillRemaining(8, full, 28)).toBe(full)
    const over = { '5': 9 }
    expect(fillRemaining(8, over, 28)).toBe(over)
  })

  it('línea del total: «Con medio: X de Y» sin contar lo repartido de más', () => {
    expect(channelCoverage(units, { phones_credit: { '5': 5 }, small_appliances_cash: { '5': 4 } })).toBe('Con medio: 8 de 13')
    expect(channelCoverage(units, {})).toBe('Con medio: 0 de 13')
    expect(channelCoverage(emptyUnits(), {})).toBe('Con medio: 0 de 0')
  })

  it('contador del panel', () => {
    expect(remainingText(8, 0)).toBe('Te faltan 8 por elegir')
    expect(remainingText(8, 7)).toBe('Te falta 1 por elegir')
    expect(remainingText(8, 8)).toBe('✓ Todas elegidas')
    expect(remainingText(8, 10)).toBe('Te pasaste por 2: quita 2.')
  })
})
