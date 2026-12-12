import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activityTotals, branchTotals } from '@/features/monitoring/activity'
import type { AgentActivityFilters, AgentActivityRow, BranchActivityRow } from '@/features/monitoring/api'
import { exportActivity, exportBranchActivity } from '@/features/monitoring/exportActivity'

// Spec 069: clientes por turno. El Excel se prueba capturando lo que recibe downloadSheet.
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

const filters: AgentActivityFilters = { from: '2026-12-12', to: '2026-12-12' }

describe('totales de clientes por turno', () => {
  it('la fila Total suma mañana y tarde de cada persona (M + T puede superar Clientes)', () => {
    const t = activityTotals([
      person('Yasser', { clients: 69, clients_morning: 64, clients_afternoon: 6 }),
      person('Lissy', { clients: 49, clients_morning: 25, clients_afternoon: 24 }),
    ])
    expect(t.clients).toBe(118)
    expect(t.clients_morning).toBe(89)
    expect(t.clients_afternoon).toBe(30)
  })
  it('la fila Total por sucursal también', () => {
    const t = branchTotals([
      branch('San José', { clients: 3, clients_morning: 2, clients_afternoon: 2 }),
      branch('Trinidad', { branch_id: 7, clients: 1, clients_afternoon: 1 }),
    ])
    expect(t.clients_morning).toBe(2)
    expect(t.clients_afternoon).toBe(3)
  })
})

describe('Excel con clientes por turno', () => {
  beforeEach(() => {
    sheet.calls.length = 0
  })

  it('hoja por persona: «Clientes mañana» y «Clientes tarde» justo después de «Clientes contactados»', async () => {
    const r = person('Ana', { clients: 4, clients_morning: 3, clients_afternoon: 2, total: 6 })
    await exportActivity([r], filters, 'SAN JOSÉ')
    const opts = sheet.calls[0] as SheetOpts<AgentActivityRow>
    const headers = opts.columns.map((c) => c.header)
    const i = headers.indexOf('Clientes contactados')
    expect(headers.slice(i, i + 3)).toEqual(['Clientes contactados', 'Clientes mañana', 'Clientes tarde'])
    expect(opts.columns[i + 1]!.value(r)).toBe(3)
    expect(opts.columns[i + 2]!.value(r)).toBe(2)
    expect(opts.footer?.slice(i, i + 3)).toEqual([4, 3, 2])
  })

  it('hoja por sucursal: las mismas dos columnas', async () => {
    const r = branch('San José', { clients: 5, clients_morning: 4, clients_afternoon: 2, total: 7 })
    await exportBranchActivity([r], filters, 'Todas')
    const opts = sheet.calls[0] as SheetOpts<BranchActivityRow>
    const headers = opts.columns.map((c) => c.header)
    const i = headers.indexOf('Clientes contactados')
    expect(headers.slice(i, i + 3)).toEqual(['Clientes contactados', 'Clientes mañana', 'Clientes tarde'])
    expect(opts.columns[i + 1]!.value(r)).toBe(4)
    expect(opts.columns[i + 2]!.value(r)).toBe(2)
  })

  it('las columnas de llamadas por turno (066) siguen en su lugar', async () => {
    await exportActivity([person('Ana', { calls: 2, calls_morning: 1, calls_afternoon: 1 })], filters, 'SAN JOSÉ')
    const headers = (sheet.calls[0] as SheetOpts<AgentActivityRow>).columns.map((c) => c.header)
    const i = headers.indexOf('Llamadas')
    expect(headers.slice(i, i + 3)).toEqual(['Llamadas', 'Llamadas mañana', 'Llamadas tarde'])
  })
})
