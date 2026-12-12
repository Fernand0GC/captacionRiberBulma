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
