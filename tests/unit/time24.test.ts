import { describe, expect, it } from 'vitest'
import {
  fitsShift,
  hourOptions,
  joinTime,
  minuteOptions24,
  shiftTimeIssue,
  splitTime,
  timesForShift,
} from '@/lib/time24'

// Tarea 054: hora en 24 h con listas y hora acorde al turno (mañana 05–17, tarde 12–23).
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i).padStart(2, '0'))

describe('hourOptions (C2, C13)', () => {
  it('turno mañana: inicio 05–17, fin 05–18', () => {
    expect(hourOptions('morning')).toEqual(range(5, 17))
    expect(hourOptions('morning', 'end')).toEqual(range(5, 18))
  })
  it('turno tarde: inicio y fin 12–23', () => {
    expect(hourOptions('afternoon')).toEqual(range(12, 23))
    expect(hourOptions('afternoon', 'end')).toEqual(range(12, 23))
  })
  it('sin turno (Agenda): 00–23', () => {
    expect(hourOptions()).toEqual(range(0, 23))
    expect(hourOptions(undefined, 'end')).toEqual(range(0, 23))
  })
})

describe('minuteOptions24 (C5)', () => {
  it('de 5 en 5', () => {
    expect(minuteOptions24()).toEqual(['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'])
  })
  it('el minuto guardado fuera de la lista se agrega en orden, sin redondear', () => {
    expect(minuteOptions24('09:36')).toEqual([
      '00', '05', '10', '15', '20', '25', '30', '35', '36', '40', '45', '50', '55',
    ])
    expect(minuteOptions24('09:30')).toHaveLength(12)
    expect(minuteOptions24('')).toHaveLength(12)
    expect(minuteOptions24(null)).toHaveLength(12)
  })
  it('acepta HH:MM:SS como llega de la base', () => {
    expect(minuteOptions24('09:36:00')).toContain('36')
  })
})

describe('splitTime / joinTime', () => {
  it('separa y une en 24 h', () => {
    expect(splitTime('18:05')).toEqual({ hour: '18', minute: '05' })
    expect(splitTime('06:30:00')).toEqual({ hour: '06', minute: '30' })
    expect(splitTime('')).toEqual({ hour: '', minute: '' })
    expect(splitTime(null)).toEqual({ hour: '', minute: '' })
    expect(joinTime('18', '05')).toBe('18:05')
    expect(joinTime('07', '00')).toBe('07:00')
  })
  it('sin hora o sin minutos queda vacío', () => {
    expect(joinTime('', '30')).toBe('')
    expect(joinTime('18', '')).toBe('')
  })
})

describe('fitsShift (C8)', () => {
  it('tarde desde las 12:00', () => {
    expect(fitsShift('afternoon', '06:00')).toBe(false)
    expect(fitsShift('afternoon', '11:55')).toBe(false)
    expect(fitsShift('afternoon', '12:00')).toBe(true)
    expect(fitsShift('afternoon', '18:00:00')).toBe(true)
    expect(fitsShift('afternoon', '23:30')).toBe(true)
  })
  it('mañana de 05:00 a 17:59', () => {
    expect(fitsShift('morning', '04:55')).toBe(false)
    expect(fitsShift('morning', '05:00')).toBe(true)
    expect(fitsShift('morning', '10:30')).toBe(true)
    expect(fitsShift('morning', '17:30')).toBe(true)
    expect(fitsShift('morning', '18:00')).toBe(false)
  })
  it('sin hora no se puede juzgar: cuenta como que cabe', () => {
    expect(fitsShift('afternoon', '')).toBe(true)
    expect(fitsShift('afternoon', null)).toBe(true)
  })
})

describe('shiftTimeIssue (C4)', () => {
  it('nombra la hora guardada y el turno', () => {
    expect(shiftTimeIssue('afternoon', '06:00:00', '06:30:00')).toBe(
      'La hora guardada (06:00–06:30) no corresponde al turno tarde. Elige la hora correcta.',
    )
    expect(shiftTimeIssue('morning', '18:00', '18:30')).toBe(
      'La hora guardada (18:00–18:30) no corresponde al turno mañana. Elige la hora correcta.',
    )
  })
  it('sin problema: null', () => {
    expect(shiftTimeIssue('afternoon', '18:00', '18:30')).toBeNull()
    expect(shiftTimeIssue('afternoon', '', '')).toBeNull()
  })
})

describe('timesForShift (C3, C4)', () => {
  it('si el inicio no cabe en el turno, inicio y fin quedan vacíos', () => {
    expect(timesForShift('afternoon', '08:00', '09:00')).toEqual({ start_time: '', end_time: '' })
    expect(timesForShift('morning', '18:00', '18:30')).toEqual({ start_time: '', end_time: '' })
  })
  it('si cabe, se conservan (recortados a HH:MM)', () => {
    expect(timesForShift('afternoon', '18:00:00', '18:30:00')).toEqual({ start_time: '18:00', end_time: '18:30' })
    expect(timesForShift('morning', '09:36', '10:00')).toEqual({ start_time: '09:36', end_time: '10:00' })
  })
  it('sin hora, se conserva vacío', () => {
    expect(timesForShift('afternoon', '', '')).toEqual({ start_time: '', end_time: '' })
  })
})

describe('error shift_time (C8)', () => {
  it('la base responde shift_time → mensaje en español', async () => {
    const { toAppError } = await import('@/lib/errors')
    expect(toAppError({ message: 'shift_time', code: 'P0001' }).message).toBe(
      'La hora no corresponde al turno. Revisa la hora (formato 24 h).',
    )
  })
})
