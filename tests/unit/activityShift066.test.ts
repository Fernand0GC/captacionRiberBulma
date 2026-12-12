import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activityTotals, branchTotals, shiftCallsLabel } from '@/features/monitoring/activity'
import type { AgentActivityFilters, AgentActivityRow, BranchActivityRow } from '@/features/monitoring/api'
import { exportActivity, exportBranchActivity } from '@/features/monitoring/exportActivity'

// Spec 066: llamadas por turno. El Excel se prueba capturando lo que recibe downloadSheet (sin generar el archivo).
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
const sheet = vi.hoisted(() => ({ calls: [] as unknown[] }))
vi.mock('@/features/monitoring/xlsx', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/monitoring/xlsx')>()),
  downloadSheet: async (opts: unknown) => {
    sheet.calls.push(opts)
  },
}))

type SheetOpts<T> = { columns: { header: string; value: (r: T) => unknown }[]; footer?: unknown[] }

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

const person = (full_name: string, n: Partial<AgentActivityRow> = {}): AgentActivityRow => ({
  actor_id: full_name,
  full_name,
  role: 'field_assistant',
  active: true,
  ...base,
  ...n,
})

const branch = (name: string, n: Partial<BranchActivityRow> = {}): BranchActivityRow => ({
  branch_id: 5,
  name,
  staff: 2,
  actors: 1,
  ...base,
  ...n,
})

const filters: AgentActivityFilters = { from: '2026-12-10', to: '2026-12-10' }

describe('shiftCallsLabel', () => {
  it('muestra mañana y tarde', () => expect(shiftCallsLabel(25, 15)).toBe('M 25 · T 15'))
  it('muestra el turno en cero si el otro tiene llamadas', () => expect(shiftCallsLabel(0, 3)).toBe('M 0 · T 3'))
  it('sin llamadas: no hay línea', () => expect(shiftCallsLabel(0, 0)).toBeNull())
})

describe('totales por turno', () => {
  it('la fila Total suma mañana y tarde por persona', () => {
    const t = activityTotals([
      person('Ana', { calls: 5, calls_morning: 3, calls_afternoon: 2 }),
      person('Beto', { calls: 4, calls_morning: 1, calls_afternoon: 3 }),
    ])
    expect(t.calls_morning).toBe(4)
    expect(t.calls_afternoon).toBe(5)
    expect(t.calls).toBe(9)
  })
  it('la fila Total por sucursal también', () => {
    const t = branchTotals([
      branch('Verdolago', { calls: 2, calls_morning: 2 }),
      branch('Trinidad', { branch_id: 7, calls: 3, calls_morning: 1, calls_afternoon: 2 }),
    ])
    expect(t.calls_morning).toBe(3)
    expect(t.calls_afternoon).toBe(2)
  })
})

describe('Excel con llamadas por turno', () => {
  beforeEach(() => {
    sheet.calls.length = 0
  })

  it('hoja por persona: «Llamadas mañana» y «Llamadas tarde» justo después de «Llamadas»', async () => {
    const r = person('Ana', { calls: 5, calls_morning: 3, calls_afternoon: 2, total: 5 })
    await exportActivity([r], filters, 'GUAYARAMERÍN')
    const opts = sheet.calls[0] as SheetOpts<AgentActivityRow>
    const headers = opts.columns.map((c) => c.header)
    const i = headers.indexOf('Llamadas')
    expect(headers.slice(i, i + 3)).toEqual(['Llamadas', 'Llamadas mañana', 'Llamadas tarde'])
    expect(opts.columns[i + 1]!.value(r)).toBe(3)
    expect(opts.columns[i + 2]!.value(r)).toBe(2)
    expect(opts.footer?.slice(i, i + 3)).toEqual([5, 3, 2])
  })

  it('hoja por sucursal: las mismas dos columnas', async () => {
    const r = branch('Verdolago', { calls: 4, calls_morning: 1, calls_afternoon: 3, total: 4 })
    await exportBranchActivity([r], filters, 'Todas')
    const opts = sheet.calls[0] as SheetOpts<BranchActivityRow>
    const headers = opts.columns.map((c) => c.header)
    const i = headers.indexOf('Llamadas')
    expect(headers.slice(i, i + 3)).toEqual(['Llamadas', 'Llamadas mañana', 'Llamadas tarde'])
    expect(opts.columns[i + 1]!.value(r)).toBe(1)
    expect(opts.columns[i + 2]!.value(r)).toBe(3)
  })
})
