import { describe, expect, it } from 'vitest'
import { activityTotals, branchTotals } from '@/features/monitoring/activity'
import type { AgentActivityRow, BranchActivityRow } from '@/features/monitoring/api'

// Spec 066/069: totales por turno. Las líneas M·T y las columnas del Excel se retiraron en la spec 070 (filtro de turno).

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
