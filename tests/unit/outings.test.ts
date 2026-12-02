import { describe, expect, it } from 'vitest'
import { toAppError } from '@/lib/errors'
import {
  fmtBs,
  fmtDuration,
  lastOuting,
  outingDayLabel,
  outingMinutes,
  overlapping,
  overlapText,
  parseBs,
  plural,
  periodRange,
  summarize,
  validateOuting,
  zoneSuggestions,
  type Outing,
  type OutingDraft,
} from '@/features/team/outings'

// Spec 045 · RF-05: lógica pura de las salidas de volanteras.

const VOL_A = '00000000-0000-4000-8000-0000000000a1'
const VOL_B = '00000000-0000-4000-8000-0000000000b1'

const outing = (over: Partial<Outing>): Outing => ({
  id: crypto.randomUUID(),
  volunteer_id: VOL_A,
  volunteer_name: 'Rosa Vaca',
  work_date: '2026-12-02',
  start_time: '08:00',
  end_time: '12:30',
  minutes: 270,
  paid: 50,
  zone: 'Plaza principal',
  subchannel_id: 1,
  subchannel_name: 'Volanteras semáforos',
  captures: 10,
  can_edit: true,
  updated_by_name: 'Encargada',
  ...over,
})

const draft = (over: Partial<OutingDraft>): OutingDraft => ({
  volunteer_id: VOL_A,
  work_date: '2026-12-02',
  start_time: '08:00',
  end_time: '12:30',
  paid: '50',
  zone: 'Plaza principal',
  subchannel_id: 1,
  ...over,
})

describe('periodRange (D10: Hoy, Semana lunes→hoy, Mes día 1→hoy)', () => {
  it('hoy', () => expect(periodRange('today', '2026-12-02')).toEqual({ from: '2026-12-02', to: '2026-12-02' }))
  it('semana empieza el lunes (2026-12-02 es miércoles)', () =>
    expect(periodRange('week', '2026-12-02')).toEqual({ from: '2026-11-30', to: '2026-12-02' }))
  it('un lunes, la semana es solo ese día', () => expect(periodRange('week', '2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-11-30' }))
  it('un domingo, la semana va desde el lunes anterior', () =>
    expect(periodRange('week', '2026-12-06')).toEqual({ from: '2026-11-30', to: '2026-12-06' }))
  it('mes', () => expect(periodRange('month', '2026-12-02')).toEqual({ from: '2026-12-01', to: '2026-12-02' }))
})

describe('outingMinutes y fmtDuration (H1.2)', () => {
  it('minutos entre dos horas', () => expect(outingMinutes('08:00', '12:30')).toBe(270))
  it('fin antes o igual al inicio → 0', () => {
    expect(outingMinutes('12:00', '08:00')).toBe(0)
    expect(outingMinutes('08:00', '08:00')).toBe(0)
  })
  it('hora vacía → 0', () => expect(outingMinutes('', '12:00')).toBe(0))
  it.each([
    [0, '0 min'],
    [45, '45 min'],
    [60, '1 h'],
    [180, '3 h'],
    [270, '4 h 30 min'],
    [1505, '25 h 5 min'],
  ])('%i → %s', (m, text) => expect(fmtDuration(m)).toBe(text))
})

describe('fmtBs y parseBs (D4: Bs con hasta 2 decimales)', () => {
  it.each([
    [50, 'Bs 50'],
    [52.5, 'Bs 52,50'],
    [0, 'Bs 0'],
    [1250, 'Bs 1.250'],
    [1250.5, 'Bs 1.250,50'],
    [5.166666, 'Bs 5,17'],
  ])('fmtBs(%d) → %s', (n, text) => expect(fmtBs(n)).toBe(text))

  it.each([
    ['50', 50],
    ['52,5', 52.5],
    ['52.50', 52.5],
    [' 40 ', 40],
    ['0', 0],
    ['9999,99', 9999.99],
  ])('parseBs(%s) → %d', (s, n) => expect(parseBs(s)).toBe(n))

  it.each(['', '  ', '-1', 'abc', '10,555', '10000', '1.250,50', '5,'])('parseBs(%s) → null', (s) => expect(parseBs(s)).toBeNull())
})

describe('summarize (H3)', () => {
  const rows = [
    outing({ work_date: '2026-12-02', minutes: 270, paid: 50, captures: 10 }),
    outing({ work_date: '2026-12-02', volunteer_id: VOL_B, start_time: '14:00', end_time: '16:00', minutes: 120, paid: 30, captures: 5 }),
    outing({ work_date: '2026-12-01', minutes: 60, paid: 20.5, captures: 0 }),
    outing({ work_date: '2026-11-20', minutes: 600, paid: 100, captures: 40 }),
  ]

  it('solo cuenta las salidas del rango', () =>
    expect(summarize(rows, { from: '2026-12-02', to: '2026-12-02' })).toEqual({
      outings: 2,
      volunteers: 2,
      minutes: 390,
      paid: 80,
      captures: 15,
      costPerCapture: 5.33,
      capturesPerHour: 2.3,
    }))

  it('varias salidas de la misma volantera cuentan una sola volantera', () =>
    expect(summarize(rows, { from: '2026-12-01', to: '2026-12-02' })).toMatchObject({ outings: 3, volunteers: 2, paid: 100.5 }))

  it('sin captados → costo por captado null', () =>
    expect(summarize(rows, { from: '2026-12-01', to: '2026-12-01' })).toMatchObject({ captures: 0, costPerCapture: null, capturesPerHour: 0 }))

  it('sin salidas → ceros y nulls', () =>
    expect(summarize([], { from: '2026-12-01', to: '2026-12-02' })).toEqual({
      outings: 0,
      volunteers: 0,
      minutes: 0,
      paid: 0,
      captures: 0,
      costPerCapture: null,
      capturesPerHour: null,
    }))
})

describe('validateOuting (H1.4, H1.5)', () => {
  it('borrador completo → sin errores', () => expect(validateOuting(draft({}))).toEqual({}))
  it('sin horario', () => expect(validateOuting(draft({ start_time: '' }))).toEqual({ time: 'Escribe la hora de inicio y de fin.' }))
  it('fin antes del inicio', () =>
    expect(validateOuting(draft({ start_time: '14:00', end_time: '13:00' }))).toEqual({
      time: 'La hora de fin tiene que ser después del inicio.',
    }))
  it('pago inválido', () => expect(validateOuting(draft({ paid: 'abc' }))).toEqual({ paid: 'Escribe cuánto se le pagó (de 0 a 9.999,99 Bs).' }))
  it('zona corta (sin contar espacios)', () => expect(validateOuting(draft({ zone: ' X ' }))).toEqual({ zone: 'Escribe la zona (al menos 2 letras).' }))
  it('sin estrategia', () => expect(validateOuting(draft({ subchannel_id: null }))).toEqual({ strategy: 'Elige la estrategia.' }))
  it('junta todos los errores', () =>
    expect(Object.keys(validateOuting(draft({ end_time: '', paid: '', zone: '', subchannel_id: null }))).sort()).toEqual([
      'paid',
      'strategy',
      'time',
      'zone',
    ]))
})

describe('overlapping y overlapText (D8, H1.6)', () => {
  const existing = [
    outing({ id: 'x1', start_time: '08:00', end_time: '12:00' }),
    outing({ id: 'x2', volunteer_id: VOL_B, start_time: '12:00', end_time: '18:00' }),
    outing({ id: 'x3', work_date: '2026-12-01', start_time: '12:00', end_time: '18:00' }),
  ]
  it('se cruza con la misma volantera el mismo día', () =>
    expect(overlapping(draft({ start_time: '11:00', end_time: '13:00' }), existing)?.id).toBe('x1'))
  it('pegada (empieza cuando termina la otra) no se cruza', () =>
    expect(overlapping(draft({ start_time: '12:00', end_time: '13:00' }), existing)).toBeUndefined())
  it('otra volantera u otro día no cuentan', () =>
    expect(overlapping(draft({ start_time: '13:00', end_time: '15:00' }), existing)).toBeUndefined())
  it('al editar no se cruza consigo misma', () =>
    expect(overlapping(draft({ id: 'x1', start_time: '09:00', end_time: '11:00' }), existing)).toBeUndefined())
  it('texto del aviso', () => expect(overlapText(existing[0]!)).toBe('Se cruza con su salida de 08:00 a 12:00.'))
})

describe('lastOuting y outingDayLabel (tarjeta)', () => {
  const rows = [
    outing({ id: 'old', work_date: '2026-11-30', start_time: '15:00' }),
    outing({ id: 'am', work_date: '2026-12-02', start_time: '08:00' }),
    outing({ id: 'pm', work_date: '2026-12-02', start_time: '14:00' }),
    outing({ id: 'other', volunteer_id: VOL_B, work_date: '2026-12-03' }),
  ]
  it('la más nueva de esa volantera', () => expect(lastOuting(rows, VOL_A)?.id).toBe('pm'))
  it('sin salidas → undefined', () => expect(lastOuting(rows, '00000000-0000-4000-8000-0000000000c1')).toBeUndefined())
  it.each([
    ['2026-12-02', 'Hoy'],
    ['2026-12-01', 'Ayer'],
    ['2026-11-28', '28/11'],
  ])('%s → %s', (day, label) => expect(outingDayLabel(day, '2026-12-02')).toBe(label))
})

describe('zoneSuggestions (D2)', () => {
  const zones = ['Plaza principal', 'Mercado Campesino', 'Plan 3000', 'Pampa de la Isla', 'Plazuela Callejas', 'Parque Urbano', 'Plaza Blacutt']
  it('sin escribir → las primeras 6 (ya vienen por uso)', () => expect(zoneSuggestions(zones, '')).toEqual(zones.slice(0, 6)))
  it('busca sin tildes ni mayúsculas y en cualquier parte', () =>
    expect(zoneSuggestions(['Plaza principal', 'Mercado Campesino', 'Villa Pagador'], 'CAMPÉ')).toEqual(['Mercado Campesino']))
  it('no repite lo que ya está escrito igual', () => expect(zoneSuggestions(['Plaza principal'], 'plaza principal')).toEqual([]))
  it('máximo 6', () => expect(zoneSuggestions(zones, 'p')).toHaveLength(6))
})

describe('toAppError (RF-06)', () => {
  it('outing_overlap tiene su mensaje', () =>
    expect(toAppError({ message: 'outing_overlap', code: 'P0001' }).message).toBe('Se cruza con otra salida de esta volantera ese día.'))
})

describe('plural (correcciones paso 1)', () => {
  it.each([
    [0, '0 salidas'],
    [1, '1 salida'],
    [2, '2 salidas'],
  ])('%i → %s', (n, text) => expect(plural(n, 'salida', 'salidas')).toBe(text))
})
