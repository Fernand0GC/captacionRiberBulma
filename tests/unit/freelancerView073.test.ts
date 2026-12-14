import { describe, expect, it } from 'vitest'
import {
  applyFreelancerView,
  branchOptions,
  formatJoined,
  trayCounts,
  viewChips,
  type FreelancerRow,
  type FreelancerView,
} from '@/features/referrals/freelancerPeople'

// Spec 073 · H6: barra de filtros visible en Referidos → Freelancers (decisión del usuario 2026-12-14).

const branch = (id: number, name: string, active: boolean) =>
  ({ referrer_id: id * 10, branch_id: id, branch_name: name, active, reason: active ? null : 'quit', needs_review: false })

const rows: FreelancerRow[] = [
  { key: 'p1', freelancer_id: 1, referrer_id: null, name: 'Dalia Noé Soria', ci: '7300869', phone: '76517073',
    joined_on: '2026-11-01', status: 'active', needs_review: true,
    branches: [branch(5, 'VERDOLAGO', true), branch(7, 'TRINIDAD', false)] },
  { key: 'r20', freelancer_id: null, referrer_id: 20, name: 'walker', ci: null, phone: null, joined_on: null,
    status: 'missing_ci', needs_review: false, branches: [branch(5, 'VERDOLAGO', true)] },
  { key: 'p2', freelancer_id: 2, referrer_id: null, name: 'Ana Tamara', ci: '1234567-1B', phone: null,
    joined_on: '2026-10-01', status: 'blocked', needs_review: false, branches: [branch(7, 'TRINIDAD', false)] },
  { key: 'p3', freelancer_id: 3, referrer_id: null, name: 'Beto Rurre', ci: '5550001', phone: '71112222',
    joined_on: '2026-12-10', status: 'active', needs_review: false, branches: [branch(1, 'RURRE', true)] },
]

const base: FreelancerView = { tray: 'all', q: '', branch: null, branchState: null, sort: 'name', dir: 'asc' }
const keys = (v: Partial<FreelancerView>) => applyFreelancerView(rows, { ...base, ...v }).map((r) => r.key)

describe('bandejas (H6.1)', () => {
  it('cuenta cada bandeja', () => {
    expect(trayCounts(rows)).toEqual({ all: 4, missing_ci: 1, review: 1, blocked: 1 })
  })
  it('filtra por bandeja', () => {
    expect(keys({ tray: 'missing_ci' })).toEqual(['r20'])
    expect(keys({ tray: 'review' })).toEqual(['p1'])
    expect(keys({ tray: 'blocked' })).toEqual(['p2'])
  })
})

describe('buscador (H6.2)', () => {
  it('por nombre sin tildes ni mayúsculas', () => {
    expect(keys({ q: 'NOE' })).toEqual(['p1'])
    expect(keys({ q: 'tamara' })).toEqual(['p2'])
  })
  it('por CI con puntos, espacios o extensión', () => {
    expect(keys({ q: '7.300.869' })).toEqual(['p1'])
    expect(keys({ q: '7300869 LP' })).toEqual(['p1'])
    expect(keys({ q: '7300' })).toEqual(['p1'])
    expect(keys({ q: '1234567-1b' })).toEqual(['p2'])
  })
  it('por celular con espacios', () => {
    expect(keys({ q: '7651 7073' })).toEqual(['p1'])
  })
  it('vacío o solo espacios no filtra', () => {
    expect(keys({ q: '   ' })).toHaveLength(4)
  })
})

describe('sucursal y estado en la sucursal (H6.3)', () => {
  it('opciones de sucursal con cantidad, ordenadas por nombre', () => {
    expect(branchOptions(rows)).toEqual([
      { id: 1, name: 'RURRE', count: 1 },
      { id: 7, name: 'TRINIDAD', count: 2 },
      { id: 5, name: 'VERDOLAGO', count: 2 },
    ])
  })
  it('sucursal: todos los que pasaron por ella', () => {
    expect(keys({ branch: 7 })).toEqual(['p2', 'p1'])
  })
  it('sucursal + activo en ella', () => {
    expect(keys({ branch: 5, branchState: 'active' })).toEqual(['p1', 'r20'])
    expect(keys({ branch: 7, branchState: 'active' })).toEqual([])
  })
  it('sucursal + dado de baja en ella', () => {
    expect(keys({ branch: 7, branchState: 'removed' })).toEqual(['p2', 'p1'])
  })
  it('estado sin sucursal: en alguna sucursal', () => {
    expect(keys({ branchState: 'removed' })).toEqual(['p2', 'p1'])
  })
  it('se combina con la bandeja y el buscador', () => {
    expect(keys({ tray: 'review', branch: 5, q: 'dalia' })).toEqual(['p1'])
    expect(keys({ tray: 'blocked', branch: 5 })).toEqual([])
  })
})

describe('orden (H6.5)', () => {
  it('por nombre, sin importar mayúsculas ni tildes', () => {
    expect(keys({})).toEqual(['p2', 'p3', 'p1', 'r20'])
    expect(keys({ dir: 'desc' })).toEqual(['r20', 'p1', 'p3', 'p2'])
  })
  it('por CI: los sin CI al final en los dos sentidos', () => {
    expect(keys({ sort: 'ci' })).toEqual(['p2', 'p3', 'p1', 'r20'])
    expect(keys({ sort: 'ci', dir: 'desc' })).toEqual(['p1', 'p3', 'p2', 'r20'])
  })
  it('por ingreso: los sin fecha al final', () => {
    expect(keys({ sort: 'joined_on' })).toEqual(['p2', 'p1', 'p3', 'r20'])
    expect(keys({ sort: 'joined_on', dir: 'desc' })).toEqual(['p3', 'p1', 'p2', 'r20'])
  })
})

describe('línea de filtros (H6.4)', () => {
  const names = new Map([[7, 'TRINIDAD']])
  it('sin filtros, sin etiquetas', () => {
    expect(viewChips(base, names)).toEqual([])
  })
  it('una etiqueta por filtro, en orden', () => {
    expect(viewChips({ ...base, tray: 'missing_ci', q: ' 7300 ', branch: 7, branchState: 'removed' }, names)).toEqual([
      { key: 'tray', label: 'Falta CI' },
      { key: 'q', label: 'Búsqueda: 7300' },
      { key: 'branch', label: 'Sucursal: TRINIDAD' },
      { key: 'branchState', label: 'En la sucursal: Dado de baja' },
    ])
  })
  it('bandejas con su nombre', () => {
    expect(viewChips({ ...base, tray: 'review' }, names)).toEqual([{ key: 'tray', label: 'Altas sin revisar' }])
    expect(viewChips({ ...base, tray: 'blocked' }, names)).toEqual([{ key: 'tray', label: 'Bloqueados' }])
  })
  it('estado activo', () => {
    expect(viewChips({ ...base, branchState: 'active' }, names)).toEqual([{ key: 'branchState', label: 'En la sucursal: Activo' }])
  })
})

describe('fecha de ingreso (H6.7)', () => {
  it('dd/mm/aaaa', () => {
    expect(formatJoined('2026-12-14')).toBe('14/12/2026')
    expect(formatJoined(null)).toBe('—')
  })
})
