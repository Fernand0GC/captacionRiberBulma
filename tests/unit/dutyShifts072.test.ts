import { describe, expect, it } from 'vitest'
import {
  dayKind,
  dayLabel,
  dutyRows,
  filterDutyRows,
  pastRows,
  replaceQuestion,
  upcomingSundays,
  type DutyShift,
} from '@/features/duty/duty'

// Spec 072 · RF-13. Fechas como texto AAAA-MM-DD (hora Bolivia). 2026-12-14 es lunes; 2026-12-20 domingo.

const shift = (work_date: string, full_name: string, profile_id = full_name.toLowerCase()): DutyShift => ({
  id: `id-${work_date}`,
  work_date,
  profile_id,
  full_name,
  created_by_name: 'Gerente',
  updated_by_name: null,
  updated_at: null,
  editable: true,
})

describe('upcomingSundays', () => {
  it('desde un lunes da los domingos siguientes', () => {
    expect(upcomingSundays('2026-12-14', 3)).toEqual(['2026-12-20', '2026-12-27', '2027-01-03'])
  })
  it('incluye hoy si es domingo', () => {
    expect(upcomingSundays('2026-12-20', 2)).toEqual(['2026-12-20', '2026-12-27'])
  })
  it('cruza fin de mes y de año sin saltarse días', () => {
    expect(upcomingSundays('2027-02-27', 2)).toEqual(['2027-02-28', '2027-03-07'])
  })
})

describe('dayKind y dayLabel', () => {
  it('distingue domingo de otro día', () => {
    expect(dayKind('2026-12-20')).toBe('sunday')
    expect(dayKind('2026-12-25')).toBe('other')
  })
  it('rotula «dom 20/12» y «vie 25/12»', () => {
    expect(dayLabel('2026-12-20')).toBe('dom 20/12')
    expect(dayLabel('2026-12-25')).toBe('vie 25/12')
  })
})

describe('dutyRows', () => {
  it('une los próximos domingos vacíos con los turnos reales, sin duplicar y por fecha', () => {
    const rows = dutyRows([shift('2026-12-27', 'Katsuko'), shift('2026-12-25', 'Jessica')], '2026-12-14', 3)
    expect(rows.map((r) => [r.work_date, r.full_name])).toEqual([
      ['2026-12-20', null],
      ['2026-12-25', 'Jessica'],
      ['2026-12-27', 'Katsuko'],
      ['2027-01-03', null],
    ])
    expect(rows[0]?.profile_id).toBeNull()
  })
  it('deja fuera lo pasado', () => {
    const rows = dutyRows([shift('2026-12-13', 'Jessica')], '2026-12-14', 1)
    expect(rows.map((r) => r.work_date)).toEqual(['2026-12-20'])
  })
  it('incluye hoy aunque no sea domingo si tiene turno', () => {
    const rows = dutyRows([shift('2026-12-14', 'Jessica')], '2026-12-14', 1)
    expect(rows.map((r) => r.work_date)).toEqual(['2026-12-14', '2026-12-20'])
  })
})

describe('pastRows', () => {
  it('trae las últimas semanas sin hoy, de la más reciente a la más vieja', () => {
    const all = [shift('2026-12-14', 'Hoy'), shift('2026-12-13', 'A'), shift('2026-10-01', 'Vieja'), shift('2026-11-29', 'B')]
    expect(pastRows(all, '2026-12-14', 8).map((r) => r.full_name)).toEqual(['A', 'B'])
  })
})

describe('replaceQuestion', () => {
  it('pregunta si la fecha ya tenía a otra persona', () => {
    expect(replaceQuestion(shift('2026-12-20', 'Jessica'), 'Katsuko')).toBe(
      'El dom 20/12 ya tiene a Jessica. ¿Reemplazar por Katsuko?',
    )
  })
  it('no pregunta si estaba vacía o es la misma', () => {
    const empty = { ...shift('2026-12-20', 'x'), full_name: null, profile_id: null }
    expect(replaceQuestion(empty, 'Katsuko')).toBeNull()
    expect(replaceQuestion(shift('2026-12-20', 'Jessica'), 'Jessica')).toBeNull()
  })
})

describe('filterDutyRows (H4)', () => {
  const rows = dutyRows(
    [shift('2026-12-20', 'Jéssica Cortez'), shift('2026-12-25', 'Katsuko Chávez')],
    '2026-12-14',
    2,
  ) // 20 Jéssica, 25 Katsuko (viernes), 27 vacío

  it('por día: solo domingos u otros días', () => {
    expect(filterDutyRows(rows, { dia: ['sunday'] }).map((r) => r.work_date)).toEqual(['2026-12-20', '2026-12-27'])
    expect(filterDutyRows(rows, { dia: ['other'] }).map((r) => r.work_date)).toEqual(['2026-12-25'])
  })
  it('por encargada, con «Sin asignar» = none', () => {
    expect(filterDutyRows(rows, { encargada: ['none'] }).map((r) => r.work_date)).toEqual(['2026-12-27'])
    expect(filterDutyRows(rows, { encargada: ['katsuko chávez'] }).map((r) => r.work_date)).toEqual(['2026-12-25'])
  })
  it('buscador sin tildes ni mayúsculas', () => {
    expect(filterDutyRows(rows, { q: 'JESSICA' }).map((r) => r.work_date)).toEqual(['2026-12-20'])
  })
  it('orden por fecha descendente', () => {
    expect(filterDutyRows(rows, { orden: 'desc' }).map((r) => r.work_date)).toEqual([
      '2026-12-27',
      '2026-12-25',
      '2026-12-20',
    ])
  })
})
