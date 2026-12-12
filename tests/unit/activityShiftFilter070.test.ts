import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentActivityRow, BranchActivityRow } from '@/features/monitoring/api'
import { exportActivity, exportBranchActivity } from '@/features/monitoring/exportActivity'
import { SHIFT_FILTER_OPTIONS, shiftFilterLabel, shiftFromParam, shiftParam } from '@/features/monitoring/shift'
import { validateManageSearch } from '@/features/prospects/search'

// Spec 070: filtro de turno en Actividad. El Excel se prueba capturando lo que recibe downloadSheet.
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
const sheet = vi.hoisted(() => ({ calls: [] as unknown[] }))
vi.mock('@/features/monitoring/xlsx', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/monitoring/xlsx')>()),
  downloadSheet: async (opts: unknown) => {
    sheet.calls.push(opts)
  },
}))

type SheetOpts = { title: string; columns: { header: string }[] }

const base = {
  calls: 0,
  calls_morning: 0,
  calls_afternoon: 0,
  messages: 0,
  store: 0,
  effective: 0,
  no_answer: 0,
  visits: 0,
  sales: 0,
  clients: 0,
  clients_morning: 0,
  clients_afternoon: 0,
  assigned: 0,
  assigned_contacted: 0,
  total: 0,
  first_contacts: 0,
  recontacts: 0,
}
const person: AgentActivityRow = { actor_id: 'a', full_name: 'Ana', role: 'field_assistant', active: true, ...base }
const branch: BranchActivityRow = { branch_id: 5, name: 'San José', staff: 2, actors: 1, ...base }

describe('turno en la URL', () => {
  it('manana → mañana, tarde → tarde', () => {
    expect(shiftFromParam('manana')).toBe('morning')
    expect(shiftFromParam('tarde')).toBe('afternoon')
  })
  it('cualquier otro valor = todo el día', () => {
    expect(shiftFromParam('noche')).toBeUndefined()
    expect(shiftFromParam(undefined)).toBeUndefined()
    expect(shiftFromParam(3)).toBeUndefined()
  })
  it('ida y vuelta', () => {
    expect(shiftParam('morning')).toBe('manana')
    expect(shiftParam('afternoon')).toBe('tarde')
    expect(shiftParam(undefined)).toBeUndefined()
  })
  it('validateManageSearch conserva turno válido y descarta el inválido', () => {
    expect(validateManageSearch({ ver: 'actividad', turno: 'tarde' }).turno).toBe('tarde')
    expect(validateManageSearch({ ver: 'actividad', turno: 'noche' }).turno).toBeUndefined()
  })
})

describe('textos del filtro', () => {
  it('etiqueta corta para el encabezado', () => {
    expect(shiftFilterLabel(undefined)).toBe('Todo el día')
    expect(shiftFilterLabel('morning')).toBe('Mañana')
    expect(shiftFilterLabel('afternoon')).toBe('Tarde')
  })
  it('tres botones, en orden, con el corte visible', () => {
    expect(SHIFT_FILTER_OPTIONS.map((o) => o.value)).toEqual([undefined, 'morning', 'afternoon'])
    expect(SHIFT_FILTER_OPTIONS.map((o) => o.label)).toEqual(['Todo el día', 'Mañana', 'Tarde'])
    expect(SHIFT_FILTER_OPTIONS[1]!.hint).toBe('hasta 13:00')
    expect(SHIFT_FILTER_OPTIONS[2]!.hint).toBe('desde 13:00')
  })
})

describe('Excel con filtro de turno', () => {
  beforeEach(() => {
    sheet.calls.length = 0
  })
  it('el título dice el turno', async () => {
    await exportActivity([person], { from: '2026-12-12', to: '2026-12-12', shift: 'afternoon' }, 'SAN JOSÉ')
    expect((sheet.calls[0] as SheetOpts).title).toContain('Tarde')
  })
  it('sin turno, el título no menciona turno', async () => {
    await exportActivity([person], { from: '2026-12-12', to: '2026-12-12' }, 'SAN JOSÉ')
    const title = (sheet.calls[0] as SheetOpts).title
    expect(title).not.toContain('Mañana')
    expect(title).not.toContain('Tarde')
  })
  it('ya no hay columnas mañana/tarde (lo filtra el turno)', async () => {
    await exportActivity([person], { from: '2026-12-12', to: '2026-12-12', shift: 'morning' }, 'SAN JOSÉ')
    await exportBranchActivity([branch], { from: '2026-12-12', to: '2026-12-12', shift: 'morning' }, 'Todas')
    for (const c of sheet.calls) {
      const headers = (c as SheetOpts).columns.map((x) => x.header)
      expect(headers.some((h) => /mañana|tarde/i.test(h))).toBe(false)
    }
    expect((sheet.calls[1] as SheetOpts).title).toContain('Mañana')
  })
})
