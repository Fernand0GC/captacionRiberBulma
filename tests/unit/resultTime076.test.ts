import { describe, expect, it } from 'vitest'
import { formatResultDateTime, registeredLine, resultTiming } from '@/features/organization/logic'

// Spec 076: hora en que se registró el resultado y marca «fuera de horario» (margen de 30 min tras el fin).
// result_at llega en UTC; La Paz es UTC-4 (15:50 en La Paz = 19:50Z).
const task = {
  work_date: '2026-12-16',
  start_time: '15:30',
  end_time: '16:00',
  result_at: '2026-12-16T19:50:00+00:00',
}

describe('resultTiming', () => {
  it('dentro del horario: hora de La Paz sin marca', () => {
    expect(resultTiming(task)).toEqual({ when: '15:50', late: false })
  })
  it('acepta segundos en las horas de la tarea', () => {
    expect(resultTiming({ ...task, start_time: '15:30:00', end_time: '16:00:00' })).toEqual({
      when: '15:50',
      late: false,
    })
  })
  it('hasta 30 minutos después del fin sigue a tiempo; un minuto más ya no', () => {
    expect(resultTiming({ ...task, result_at: '2026-12-16T20:30:00Z' })).toEqual({ when: '16:30', late: false })
    expect(resultTiming({ ...task, result_at: '2026-12-16T20:31:00Z' })).toEqual({ when: '16:31', late: true })
  })
  it('compara por minuto, igual que lo que se muestra: 16:30:45 sigue a tiempo y 15:29:59 no', () => {
    expect(resultTiming({ ...task, result_at: '2026-12-16T20:30:45.500Z' })).toEqual({ when: '16:30', late: false })
    expect(resultTiming({ ...task, result_at: '2026-12-16T19:29:59Z' })).toEqual({ when: '15:29', late: true })
  })
  it('la hora de inicio cuenta como a tiempo; antes del inicio es fuera de horario', () => {
    expect(resultTiming({ ...task, result_at: '2026-12-16T19:30:00Z' })).toEqual({ when: '15:30', late: false })
    expect(resultTiming({ ...task, result_at: '2026-12-16T19:10:00Z' })).toEqual({ when: '15:10', late: true })
  })
  it('en la noche del mismo día es fuera de horario', () => {
    expect(resultTiming({ ...task, result_at: '2026-12-17T02:00:00Z' })).toEqual({ when: '22:00', late: true })
  })
  it('otro día muestra la fecha y es fuera de horario', () => {
    expect(resultTiming({ ...task, result_at: '2026-12-17T13:15:00Z' })).toEqual({
      when: '17/12 09:15',
      late: true,
    })
    expect(resultTiming({ ...task, result_at: '2026-12-15T23:00:00Z' })).toEqual({
      when: '15/12 19:00',
      late: true,
    })
  })
  it('sin horario solo compara el día', () => {
    const free = { ...task, start_time: null, end_time: null }
    expect(resultTiming({ ...free, result_at: '2026-12-17T03:59:00Z' })).toEqual({ when: '23:59', late: false })
    expect(resultTiming({ ...free, result_at: '2026-12-17T04:00:00Z' })).toEqual({ when: '17/12 00:00', late: true })
  })
  it('con solo inicio o solo fin, el lado que falta queda abierto', () => {
    expect(resultTiming({ ...task, end_time: null, result_at: '2026-12-17T02:00:00Z' })).toEqual({
      when: '22:00',
      late: false,
    })
    expect(resultTiming({ ...task, start_time: null, result_at: '2026-12-16T12:00:00Z' })).toEqual({
      when: '08:00',
      late: false,
    })
  })
  it('sin hora registrada o con una fecha inválida no devuelve nada', () => {
    expect(resultTiming({ ...task, result_at: null })).toBeNull()
    expect(resultTiming({ ...task, result_at: 'no-es-fecha' })).toBeNull()
  })
})

describe('registeredLine', () => {
  const mine = { ...task, profile_id: 'aux', result_by: 'aux', result_by_name: 'Aux' }
  it('registrado por la propia persona: solo la hora', () => {
    expect(registeredLine(mine)).toEqual({ text: 'Registrado 15:50', late: false })
  })
  it('fuera de horario lo dice con texto, no solo con color', () => {
    expect(registeredLine({ ...mine, result_at: '2026-12-17T02:00:00Z' })).toEqual({
      text: 'Registrado 22:00 · fuera de horario',
      late: true,
    })
  })
  it('registrado por otra persona: nombre y hora', () => {
    expect(
      registeredLine({ ...mine, result_by: 'sup', result_by_name: 'Jessica', result_at: '2026-12-17T02:00:00Z' }),
    ).toEqual({ text: 'Registrado por Jessica · 22:00 · fuera de horario', late: true })
  })
  it('sin hora conserva el «Registrado por» de siempre', () => {
    expect(registeredLine({ ...mine, result_by: 'sup', result_by_name: 'Jessica', result_at: null })).toEqual({
      text: 'Registrado por Jessica',
      late: false,
    })
  })
  it('sin hora ni otra persona no muestra línea', () => {
    expect(registeredLine({ ...mine, result_at: null })).toBeNull()
  })
})

describe('formatResultDateTime', () => {
  it('exporta la fecha completa y la hora de La Paz aunque en UTC ya sea otro año', () => {
    expect(formatResultDateTime('2027-01-01T03:05:59Z')).toBe('31/12/2026 23:05')
    expect(formatResultDateTime('2027-01-01T04:00:00Z')).toBe('01/01/2027 00:00')
  })
  it('deja vacía la celda si falta la hora o es inválida', () => {
    expect(formatResultDateTime(null)).toBeNull()
    expect(formatResultDateTime('no-es-fecha')).toBeNull()
  })
})
