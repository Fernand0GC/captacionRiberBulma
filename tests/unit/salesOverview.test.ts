import { describe, expect, it } from 'vitest'
import {
  branchProgress,
  filterOverview,
  loadStatus,
  overviewSummary,
  parseOverviewFilters,
  shiftLabel,
  sortOverview,
  type OverviewBranch,
} from '@/features/goals/overview'

// Spec 055: Metas › Ventas del día con «Todas las sucursales» (solo lectura, una fila por sucursal).

function branch(p: Partial<OverviewBranch> & { branch_id: number; branch_name: string }): OverviewBranch {
  return {
    morning: false,
    afternoon: false,
    full_day: false,
    lines: {
      phones: { credit: 0, cash: 0 },
      appliances: { credit: 0, cash: 0 },
      small_appliances: { credit: 0, cash: 0 },
    },
    total: 0,
    day_goal: null,
    ...p,
  }
}

const rurre = branch({
  branch_id: 1,
  branch_name: 'RURRE',
  morning: true,
  afternoon: true,
  lines: {
    phones: { credit: 3, cash: 0 },
    appliances: { credit: 0, cash: 2 },
    small_appliances: { credit: 1, cash: 0 },
  },
  total: 6,
  day_goal: 10,
})
const reyes = branch({
  branch_id: 3,
  branch_name: 'REYES',
  morning: true,
  lines: {
    phones: { credit: 1, cash: 1 },
    appliances: { credit: 0, cash: 0 },
    small_appliances: { credit: 0, cash: 0 },
  },
  total: 2,
  day_goal: 8,
})
const sanJose = branch({ branch_id: 6, branch_name: 'SAN JOSÉ' })
const trinidad = branch({
  branch_id: 7,
  branch_name: 'TRINIDAD',
  morning: true,
  afternoon: true,
  full_day: true,
  lines: {
    phones: { credit: 0, cash: 4 },
    appliances: { credit: 0, cash: 0 },
    small_appliances: { credit: 0, cash: 0 },
  },
  total: 4,
})
const rows = [rurre, reyes, sanJose, trinidad]

describe('estado de carga por sucursal (D9, vocabulario)', () => {
  it('mañana y tarde = completa; una = a medias; ninguna = sin cargar', () => {
    expect(loadStatus(rurre)).toBe('complete')
    expect(loadStatus(reyes)).toBe('partial')
    expect(loadStatus(sanJose)).toBe('none')
  })

  it('el día completo cuenta como completa', () => {
    expect(loadStatus(trinidad)).toBe('complete')
  })

  it('texto de cada turno', () => {
    expect(shiftLabel(rurre, 'morning')).toBe('Cargado')
    expect(shiftLabel(reyes, 'afternoon')).toBe('Sin cargar')
    expect(shiftLabel(trinidad, 'morning')).toBe('Cargado')
    expect(shiftLabel(trinidad, 'afternoon')).toBe('Día completo')
  })
})

describe('avance por sucursal (H1)', () => {
  it('porcentaje redondeado contra su meta', () => {
    expect(branchProgress(rurre)).toBe(60)
    expect(branchProgress(reyes)).toBe(25)
  })

  it('sin meta no hay avance', () => {
    expect(branchProgress(trinidad)).toBeNull()
    expect(branchProgress(branch({ branch_id: 9, branch_name: 'X', day_goal: 0 }))).toBeNull()
  })
})

describe('resumen de todas (H2, D8)', () => {
  const s = overviewSummary(rows)

  it('cuenta sucursales completas, a medias y sin cargar', () => {
    expect(s).toMatchObject({ count: 4, complete: 2, partial: 1, none: 1 })
  })

  it('suma por línea (crédito + contado) y el total', () => {
    expect(s.lines).toEqual({ phones: 9, appliances: 2, small_appliances: 1 })
    expect(s.total).toBe(12)
  })

  it('meta = suma de las metas que existen; avance = total de todas ÷ esa suma', () => {
    expect(s.goal).toBe(18)
    expect(s.progress).toEqual({ pct: 67, remaining: 6, over: 0 })
  })

  it('sin ninguna meta: sin meta ni avance', () => {
    const none = overviewSummary([sanJose, trinidad])
    expect(none.goal).toBeNull()
    expect(none.progress).toBeNull()
  })

  it('lista vacía', () => {
    expect(overviewSummary([])).toMatchObject({ count: 0, complete: 0, partial: 0, none: 0, total: 0, goal: null })
  })
})

describe('filtros en la URL (H5)', () => {
  it('sin parámetros: sin filtros ni orden', () => {
    expect(parseOverviewFilters(new URLSearchParams())).toEqual({ q: '', status: [], sort: null })
  })

  it('lee q, estado y orden; ignora valores desconocidos', () => {
    const f = parseOverviewFilters(new URLSearchParams('q=san&estado=none,partial,otro&orden=-avance'))
    expect(f).toEqual({ q: 'san', status: ['none', 'partial'], sort: { key: 'progress', dir: 'desc' } })
    expect(parseOverviewFilters(new URLSearchParams('orden=total')).sort).toEqual({ key: 'total', dir: 'asc' })
    expect(parseOverviewFilters(new URLSearchParams('orden=raro')).sort).toBeNull()
  })

  it('busca la sucursal sin distinguir mayúsculas ni tildes', () => {
    const f = { q: 'san jose', status: [], sort: null }
    expect(filterOverview(rows, f).map((r) => r.branch_id)).toEqual([6])
    expect(filterOverview(rows, { ...f, q: 'RE' }).map((r) => r.branch_id)).toEqual([1, 3])
  })

  it('filtra por estado de carga', () => {
    const f = parseOverviewFilters(new URLSearchParams('estado=none,partial'))
    expect(filterOverview(rows, f).map((r) => r.branch_id)).toEqual([3, 6])
  })

  it('sin orden conserva el orden por número de sucursal (D10)', () => {
    expect(sortOverview([trinidad, rurre, sanJose], null).map((r) => r.branch_id)).toEqual([1, 6, 7])
  })

  it('ordena por total y por avance; sin meta va al final en ambos sentidos', () => {
    expect(sortOverview(rows, { key: 'total', dir: 'desc' }).map((r) => r.branch_id)).toEqual([1, 7, 3, 6])
    expect(sortOverview(rows, { key: 'progress', dir: 'desc' }).map((r) => r.branch_id)).toEqual([1, 3, 6, 7])
    expect(sortOverview(rows, { key: 'progress', dir: 'asc' }).map((r) => r.branch_id)).toEqual([3, 1, 6, 7])
  })

  it('no modifica la lista recibida', () => {
    const copy = [...rows]
    sortOverview(rows, { key: 'total', dir: 'asc' })
    expect(rows).toEqual(copy)
  })
})
