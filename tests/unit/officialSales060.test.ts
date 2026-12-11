import { describe, expect, it } from 'vitest'
import {
  salesByChannelBars,
  coverageText,
  tasksText,
  unmappedText,
  strategyDayOptions,
  mediaText,
  supportText,
  type SalesByChannel,
} from '@/features/dashboard/officialSales'

// Specs 060 (Ventas por medio) y 061 (Estrategias del día): lógica pura de la pantalla.
const base: SalesByChannel = {
  since: '2026-12-10',
  from: '2026-12-10',
  to: '2026-12-10',
  total: 20,
  with_channel: 14,
  unknown: 6,
  rows: [
    { id: 26, name: 'Clientes del sistema', units: 6 },
    { id: 28, name: 'Tienda', units: 5 },
  ],
}

describe('salesByChannelBars (060 H3)', () => {
  it('una barra por medio y al final «Sin identificar» si hay ventas sin medio', () => {
    expect(salesByChannelBars(base)).toEqual([
      { label: 'Clientes del sistema', value: 6 },
      { label: 'Tienda', value: 5 },
      { label: 'Sin identificar', value: 6 },
    ])
  })
  it('sin ventas sin medio, no agrega «Sin identificar»', () => {
    expect(salesByChannelBars({ ...base, unknown: 0 })).toEqual([
      { label: 'Clientes del sistema', value: 6 },
      { label: 'Tienda', value: 5 },
    ])
  })
  it('sin filas ni faltantes, lista vacía', () => {
    expect(salesByChannelBars({ ...base, total: 0, with_channel: 0, unknown: 0, rows: [] })).toEqual([])
  })
})

describe('coverageText (060 H3)', () => {
  it('dice cuántas tienen medio', () => {
    expect(coverageText(base)).toBe('Con medio: 14 de 20')
  })
})

describe('tasksText (061 H1)', () => {
  it('hechas de total', () => {
    expect(tasksText(1, 2)).toBe('1 de 2')
    expect(tasksText(3, 3)).toBe('3 de 3')
  })
  it('sin tareas, un 0', () => {
    expect(tasksText(0, 0)).toBe('0')
  })
})

describe('unmappedText (061 H1)', () => {
  it('lista los medios sin estrategia con sus ventas', () => {
    expect(
      unmappedText([
        { id: 26, name: 'Clientes del sistema', units: 6 },
        { id: 11, name: 'Convenio', units: 1 },
      ]),
    ).toBe('Medios sin estrategia: Clientes del sistema 6 · Convenio 1')
  })
  it('sin medios sueltos, null', () => {
    expect(unmappedText([])).toBeNull()
  })
})

describe('mediaText (061 H1, computadora)', () => {
  it('nombres separados por coma; vacío = «—»', () => {
    expect(mediaText([{ id: 5, name: 'Facebook' }, { id: 6, name: 'Messenger' }])).toBe('Facebook, Messenger')
    expect(mediaText([])).toBe('—')
  })
})

describe('strategyDayOptions (061 D4)', () => {
  it('Hoy y Ayer con la fecha corta', () => {
    expect(strategyDayOptions('2026-12-10')).toEqual([
      { day: '2026-12-10', label: 'Hoy' },
      { day: '2026-12-09', label: 'Ayer · 09/12' },
    ])
  })
  it('cruza el mes y el año', () => {
    expect(strategyDayOptions('2027-01-01')).toEqual([
      { day: '2027-01-01', label: 'Hoy' },
      { day: '2026-12-31', label: 'Ayer · 31/12' },
    ])
  })
})

describe('supportText (061 D5)', () => {
  it('singular y plural de canales', () => {
    expect(supportText(1)).toBe('Tareas de apoyo · 1 canal')
    expect(supportText(6)).toBe('Tareas de apoyo · 6 canales')
  })
})
