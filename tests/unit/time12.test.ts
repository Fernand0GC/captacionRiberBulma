import { describe, expect, it } from 'vitest'
import { minuteOptions, spokenTime, suggestEnd, to12, to24, unusualHours } from '@/lib/time12'

// Spec 045 · D11: hora con «Mañana / Tarde» explícito; por dentro siempre HH:MM en 24 h.

describe('to12: de HH:MM a hora, minutos y mañana/tarde', () => {
  it.each([
    ['00:00', { hour: 12, minute: 0, half: 'am' }],
    ['00:15', { hour: 12, minute: 15, half: 'am' }],
    ['03:00', { hour: 3, minute: 0, half: 'am' }],
    ['11:45', { hour: 11, minute: 45, half: 'am' }],
    ['12:00', { hour: 12, minute: 0, half: 'pm' }],
    ['15:30', { hour: 3, minute: 30, half: 'pm' }],
    ['23:07', { hour: 11, minute: 7, half: 'pm' }],
  ])('%s', (hhmm, parts) => expect(to12(hhmm)).toEqual(parts))
  it.each(['', '25:00', '3:00', 'abc'])('%s → null', (v) => expect(to12(v)).toBeNull())
})

describe('to24: de partes a HH:MM', () => {
  it.each([
    [12, 0, 'am', '00:00'],
    [3, 0, 'am', '03:00'],
    [11, 45, 'am', '11:45'],
    [12, 0, 'pm', '12:00'],
    [3, 0, 'pm', '15:00'],
    [11, 30, 'pm', '23:30'],
  ] as const)('%i:%i %s → %s', (h, m, half, out) => expect(to24(h, m, half)).toBe(out))
  it('faltan datos → cadena vacía (el horario cuenta como vacío)', () => {
    expect(to24(null, 0, 'pm')).toBe('')
    expect(to24(3, 0, null)).toBe('')
  })
  it('ida y vuelta', () => {
    for (const v of ['00:00', '06:15', '12:45', '18:30', '23:45']) {
      const p = to12(v)!
      expect(to24(p.hour, p.minute, p.half)).toBe(v)
    }
  })
})

describe('minuteOptions: de 15 en 15, más el minuto guardado si es otro', () => {
  it('sin valor', () => expect(minuteOptions()).toEqual([0, 15, 30, 45]))
  it('minuto de la lista', () => expect(minuteOptions(30)).toEqual([0, 15, 30, 45]))
  it('minuto guardado fuera de la lista (11:07)', () => expect(minuteOptions(7)).toEqual([0, 7, 15, 30, 45]))
})

describe('spokenTime: como se dice en la sucursal', () => {
  it.each([
    ['03:00', '3 de la madrugada'],
    ['06:00', '6 de la mañana'],
    ['11:30', '11:30 de la mañana'],
    ['12:00', '12 del mediodía'],
    ['15:00', '3 de la tarde'],
    ['18:45', '6:45 de la tarde'],
    ['19:00', '7 de la noche'],
    ['00:00', '12 de la noche'],
  ])('%s → %s', (hhmm, text) => expect(spokenTime(hhmm)).toBe(text))
})

describe('suggestEnd: «¿Terminó a las 3 de la tarde?»', () => {
  it('11:00 → 03:00 sugiere 15:00 (el caso del usuario)', () => expect(suggestEnd('11:00', '03:00')).toBe('15:00'))
  it('08:00 → 07:30 sugiere 19:30', () => expect(suggestEnd('08:00', '07:30')).toBe('19:30'))
  it('fin de tarde antes del inicio: sumar 12 h no sirve → null', () => expect(suggestEnd('14:00', '13:00')).toBeNull())
  it('horario correcto → null', () => expect(suggestEnd('08:00', '12:30')).toBeNull())
  it('falta una hora → null', () => expect(suggestEnd('', '03:00')).toBeNull())
  it('sumando 12 h sigue antes del inicio → null', () => expect(suggestEnd('20:00', '05:00')).toBeNull())
})

describe('unusualHours: aviso de madrugada o noche (no bloquea)', () => {
  it.each([
    ['05:00', '09:00', true],
    ['06:00', '22:00', false],
    ['08:00', '22:15', true],
    ['08:00', '12:00', false],
    ['', '', false],
  ])('%s–%s → %s', (a, b, out) => expect(unusualHours(a, b)).toBe(out))
})
