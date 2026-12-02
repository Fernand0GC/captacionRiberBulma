import { describe, expect, it } from 'vitest'
import {
  STATE_LABEL,
  activityState,
  applyFilters,
  calendarAlerts,
  dayCounts,
  dayList,
  isDone,
  laPazClock,
  monthGrid,
  monthOf,
  monthTitle,
  shiftMonth,
  type CalendarRow,
} from '@/features/calendar/logic'

// Spec 046, RF-04: lógica pura del calendario de calle. Bolivia es UTC−4 todo el año (D10).
const at = (laPaz: string) => new Date(`${laPaz}:00-04:00`) // '2026-12-02T14:40' en La Paz

const row = (over: Partial<CalendarRow> = {}): CalendarRow => ({
  id: 'a',
  branch_id: 5,
  branch: 'VERDOLAGO',
  work_date: '2026-12-02',
  shift: 'afternoon',
  start_time: '15:00',
  end_time: '17:00',
  profile_id: 'p4',
  person: 'Auxiliar Verdolago',
  channel_id: 1,
  channel: 'Volantes',
  subchannel_id: 11,
  subchannel: 'Volanteras semáforos',
  place: 'Plaza principal',
  goal: 20,
  result: null,
  share_goal: null,
  share_result: null,
  done: null,
  is_done: false,
  ...over,
})

describe('laPazClock (D10)', () => {
  it('fecha y minutos del día en La Paz', () => {
    expect(laPazClock(new Date('2026-12-03T02:30:00Z'))).toEqual({ date: '2026-12-02', minutes: 22 * 60 + 30 })
    expect(laPazClock(at('2026-12-02T14:40'))).toEqual({ date: '2026-12-02', minutes: 14 * 60 + 40 })
  })
})

describe('isDone (D2)', () => {
  it('«Hecho» es hecha; «No hecho» no, salvo que tenga número: el número manda (spec 047, D5)', () => {
    expect(isDone({ done: true, result: null, share_result: null })).toBe(true)
    expect(isDone({ done: false, result: null, share_result: null })).toBe(false)
    expect(isDone({ done: false, result: 5, share_result: null })).toBe(true)
  })
  it('sin «Hecho»: hecha si registró captados o compartidas, también 0', () => {
    expect(isDone({ done: null, result: 0, share_result: null })).toBe(true)
    expect(isDone({ done: null, result: null, share_result: 3 })).toBe(true)
    expect(isDone({ done: null, result: null, share_result: null })).toBe(false)
  })
})

describe('activityState (D4)', () => {
  const r = row()
  it('hoy: programada, pronto (≤ 30 min), en curso, sin resultado', () => {
    expect(activityState(r, at('2026-12-02T14:00'))).toBe('scheduled')
    expect(activityState(r, at('2026-12-02T14:29'))).toBe('scheduled')
    expect(activityState(r, at('2026-12-02T14:30'))).toBe('soon')
    expect(activityState(r, at('2026-12-02T14:59'))).toBe('soon')
    expect(activityState(r, at('2026-12-02T15:00'))).toBe('in_progress')
    expect(activityState(r, at('2026-12-02T16:59'))).toBe('in_progress')
    expect(activityState(r, at('2026-12-02T17:00'))).toBe('overdue')
  })
  it('hecha manda siempre', () => {
    expect(activityState(row({ done: true, is_done: true }), at('2026-12-02T14:40'))).toBe('done')
    expect(activityState(row({ result: 0, is_done: true }), at('2026-12-02T18:00'))).toBe('done')
  })
  it('otro día: futuro programado, pasado sin hacer', () => {
    expect(activityState(row({ work_date: '2026-12-03' }), at('2026-12-02T23:59'))).toBe('scheduled')
    expect(activityState(row({ work_date: '2026-12-01' }), at('2026-12-02T08:00'))).toBe('missed')
  })
  it('sin hora: programada todo el día; sin fin: en curso desde el inicio y nunca sin resultado', () => {
    expect(activityState(row({ start_time: null, end_time: null }), at('2026-12-02T23:00'))).toBe('scheduled')
    expect(activityState(row({ end_time: null }), at('2026-12-02T23:00'))).toBe('in_progress')
  })
  it('etiquetas de la pantalla (H1.6)', () => {
    expect(STATE_LABEL).toEqual({
      done: 'Hecha',
      scheduled: 'Programada',
      soon: 'Empieza pronto',
      in_progress: 'En curso',
      overdue: 'Sin resultado',
      missed: 'No hecha',
    })
  })
})

describe('meses (D9)', () => {
  it('cuadrícula de 42 días desde el lunes', () => {
    const dec = monthGrid('2026-12')
    expect(dec).toHaveLength(42)
    expect(dec[0]).toBe('2026-11-30')
    expect(dec[1]).toBe('2026-12-01')
    expect(dec[41]).toBe('2027-01-10')
    expect(monthGrid('2026-02')[0]).toBe('2026-01-26')
    expect(monthGrid('2026-06')[0]).toBe('2026-06-01')
  })
  it('mes de una fecha, cambiar de mes y título', () => {
    expect(monthOf('2026-12-02')).toBe('2026-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(monthTitle('2026-12')).toBe('diciembre 2026')
  })
})

describe('días y filtros (H1)', () => {
  const rows = [
    row({ id: 'a' }),
    row({ id: 'b', start_time: '09:00', end_time: '11:00' }),
    row({ id: 'c', work_date: '2026-12-01', done: true, is_done: true }),
    row({ id: 'd', start_time: null, end_time: null, person: 'Ana' }),
    row({ id: 'e', profile_id: 'p5', person: 'Supervisor Verdolago', channel_id: 2, channel: 'Activación', branch_id: 7, branch: 'TRINIDAD' }),
  ]
  it('cuenta por día: total, hechas y sin resultado', () => {
    expect(dayCounts(rows, at('2026-12-02T14:40'))).toEqual({
      '2026-12-02': { total: 4, done: 0, overdue: 1 },
      '2026-12-01': { total: 1, done: 1, overdue: 0 },
    })
  })
  it('lista del día por hora, sin hora al final', () => {
    expect(dayList(rows, '2026-12-02').map((r) => r.id)).toEqual(['b', 'a', 'e', 'd'])
    expect(dayList(rows, '2026-12-05')).toEqual([])
  })
  it('filtros por persona, canal y sucursal; vacíos no filtran', () => {
    expect(applyFilters(rows, {}).length).toBe(5)
    expect(applyFilters(rows, { person: 'p5' }).map((r) => r.id)).toEqual(['e'])
    expect(applyFilters(rows, { channel: 1 }).map((r) => r.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(applyFilters(rows, { branch: 7, channel: 2 }).map((r) => r.id)).toEqual(['e'])
  })
})

describe('calendarAlerts (H3)', () => {
  const now = at('2026-12-02T14:40')
  const rows = [
    row({ id: 'a' }),
    row({ id: 'b', start_time: '09:00', end_time: '11:00' }),
    row({ id: 'c', start_time: '14:00', end_time: '16:00', person: 'Supervisor Verdolago', channel: 'Activación', subchannel: null, place: 'Mercado' }),
    row({ id: 'd', start_time: '14:00', end_time: '16:00', done: true, is_done: true }),
    row({ id: 'e', work_date: '2026-12-03', start_time: '08:00', end_time: '10:00' }),
    row({ id: 'f', work_date: '2026-12-01', start_time: '08:00', end_time: '10:00' }),
    row({ id: 'g', start_time: '14:41', end_time: '15:00', place: null }),
  ]
  it('pronto, en curso y sin resultado, rojas primero y luego por hora; sin alertas de hechas ni de otros días', () => {
    expect(calendarAlerts(rows, now)).toEqual([
      {
        key: 'calendar:b:overdue',
        kind: 'calendar_overdue',
        severity: 'high',
        text: 'Terminó sin resultado: Volantes · Volanteras semáforos — Auxiliar Verdolago (09:00–11:00)',
        url: '/calendario',
        branch: 'VERDOLAGO',
      },
      {
        key: 'calendar:g:soon',
        kind: 'calendar_soon',
        severity: 'medium',
        text: 'En 1 min: Volantes · Volanteras semáforos — Auxiliar Verdolago (14:41–15:00)',
        url: '/calendario',
        branch: 'VERDOLAGO',
      },
      {
        key: 'calendar:a:soon',
        kind: 'calendar_soon',
        severity: 'medium',
        text: 'En 20 min: Volantes · Volanteras semáforos — Auxiliar Verdolago en Plaza principal (15:00–17:00)',
        url: '/calendario',
        branch: 'VERDOLAGO',
      },
      {
        key: 'calendar:c:in_progress',
        kind: 'calendar_in_progress',
        severity: 'info',
        text: 'En curso: Activación — Supervisor Verdolago en Mercado (14:00–16:00)',
        url: '/calendario',
        branch: 'VERDOLAGO',
      },
    ])
  })
  it('la clave cambia con el estado para volver a avisar (H3.7)', () => {
    const later = calendarAlerts([row({ id: 'a' })], at('2026-12-02T17:05'))
    expect(later.map((a) => a.key)).toEqual(['calendar:a:overdue'])
  })
  it('sin filas, sin alertas', () => {
    expect(calendarAlerts([], now)).toEqual([])
  })
})
