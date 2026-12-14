import { describe, expect, it } from 'vitest'
import { filterAssigned, hiddenBadge, hideToggle, type AssignedFilter } from '@/features/monitoring/assigned'
import { ALL_TAB_NOTE } from '@/features/monitoring/labels'
import type { AgentAssignedRow } from '@/features/monitoring/api'

// Spec 068: los «Sin interés» se ocultan solos (auto_hidden lo calcula el servidor: etapa lost).
const row = (full_name: string, n: Partial<AgentAssignedRow> = {}): AgentAssignedRow => ({
  prospect_id: full_name,
  full_name,
  phone_raw: '7000 0000',
  phone_norm: '70000000',
  branch_id: 5,
  assigned_at: '2026-11-20T18:10:00Z',
  self_assigned: false,
  assigned_by: 'Enc. Isabel',
  stage_at: 'capture',
  stage_now: 'capture',
  stage_left: 'capture',
  outcome: 'none',
  counted: true,
  contacts: 1,
  first_at: null,
  last_at: null,
  last_method: null,
  last_result: null,
  last_note: null,
  reassigned: false,
  reassigned_to: null,
  reassigned_at: null,
  hidden: false,
  auto_hidden: false,
  ...n,
})

const lost = row('Perdido', { stage_now: 'lost', stage_left: 'lost', outcome: 'lost', hidden: true, auto_hidden: true })
const manual = row('A mano', { hidden: true })
const visible = row('Visible')

describe('hiddenBadge', () => {
  it('Sin interés para el oculto por su estado', () => expect(hiddenBadge(lost)).toBe('Sin interés'))
  it('Oculto para el ocultado a mano', () => expect(hiddenBadge(manual)).toBe('Oculto'))
  it('nada para el visible', () => expect(hiddenBadge(visible)).toBeNull())
})

describe('hideToggle', () => {
  it('sin botón para el oculto por su estado (no se puede «Mostrar»)', () => expect(hideToggle(lost)).toBeNull())
  it('Mostrar para el ocultado a mano', () => expect(hideToggle(manual)).toBe('Mostrar'))
  it('Ocultar para el visible', () => expect(hideToggle(visible)).toBe('Ocultar'))
})

describe('filterAssigned con auto_hidden', () => {
  const base: AssignedFilter = { contact: 'all', origin: null, outcome: null, q: '', showHidden: false }
  it('sin «Ver ocultos» no sale el Sin interés', () =>
    expect(filterAssigned([lost, visible], base).map((r) => r.full_name)).toEqual(['Visible']))
  it('con «Ver ocultos» sale', () =>
    expect(filterAssigned([lost, visible], { ...base, showHidden: true }).map((r) => r.full_name)).toEqual([
      'Perdido',
      'Visible',
    ]))
})

it('nota de la pestaña Todos de Seguimientos', () => expect(ALL_TAB_NOTE).toBe('sin contar Sin interés'))
