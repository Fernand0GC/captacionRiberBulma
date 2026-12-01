import { describe, expect, it } from 'vitest'
import { alertRanges } from '@/lib/dates'

// Spec 044, corrección C5 (QA): la campanita, el envío de las 8:00, el Panel y el tablero usan los mismos períodos;
// si no, los números no cuadran (en la QA la campanita decía 19 ventas y el tablero 15).
describe('alertRanges', () => {
  it('calidad: 7 días terminados (de hoy − 7 a ayer); rendimiento: últimos 30 días con hoy (de hoy − 29 a hoy)', () => {
    expect(alertRanges('2026-12-20')).toEqual({
      quality: { from: '2026-12-13', to: '2026-12-19' },
      performance: { from: '2026-11-21', to: '2026-12-20' },
    })
  })
  it('cruza meses y años', () => {
    expect(alertRanges('2027-01-05')).toEqual({
      quality: { from: '2026-12-29', to: '2027-01-04' },
      performance: { from: '2026-12-07', to: '2027-01-05' },
    })
  })
})
