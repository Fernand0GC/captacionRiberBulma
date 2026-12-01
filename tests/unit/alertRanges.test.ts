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

// Casos extra propuestos por Codex en la corrección C5 (límites, fin de mes y año bisiesto).
describe('alertRanges · casos de borde', () => {
  it.each([
    ['2026-12-15', '2026-12-08', '2026-12-14', '2026-11-16'],
    ['2026-12-01', '2026-11-24', '2026-11-30', '2026-11-02'],
    ['2027-01-01', '2026-12-25', '2026-12-31', '2026-12-03'],
    ['2026-03-01', '2026-02-22', '2026-02-28', '2026-01-31'],
    ['2024-03-01', '2024-02-23', '2024-02-29', '2024-02-01'],
  ])('calcula los límites inclusivos para %s', (today, qualityFrom, qualityTo, performanceFrom) => {
    const ranges = alertRanges(today)
    expect(ranges).toEqual({ quality: { from: qualityFrom, to: qualityTo }, performance: { from: performanceFrom, to: today } })
    const inclusiveDays = ({ from, to }: { from: string; to: string }) => (Date.parse(to) - Date.parse(from)) / 86400000 + 1
    expect(inclusiveDays(ranges.quality)).toBe(7)
    expect(inclusiveDays(ranges.performance)).toBe(30)
  })
})
