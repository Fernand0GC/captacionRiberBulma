import { describe, expect, it } from 'vitest'
import { hasPermission, permissionApplies, permissionsFrom } from '@/features/auth/access'
import type { AppRole, Permission } from '@/features/auth/types'
import { PERMISSION_INFO, permissionsFor, withPermission, type PermissionRow } from '@/features/permissions/permissions'

// Spec 053 · Planificación solo para gerentes, con la casilla «Planificar» (plan) por persona para la tienda.
// La barrera real es la base (pgTAP plan_permission_053_test.sql); esto es el espejo en la app.
const person = (role: AppRole, permissions: Permission[] = []) => ({ role, permissions })

describe('permiso «plan» (E15, E16)', () => {
  it('se le puede dar a la encargada y al supervisor', () => {
    expect(permissionApplies('branch_manager', 'plan')).toBe(true)
    expect(permissionApplies('field_supervisor', 'plan')).toBe(true)
  })
  it('no a la auxiliar, la volantera ni Cobros', () => {
    for (const r of ['field_assistant', 'field_volunteer', 'collections'] as AppRole[]) {
      expect(permissionApplies(r, 'plan')).toBe(false)
    }
  })
  it('guardado en una auxiliar no vale (E17: el rol manda)', () => {
    expect(hasPermission(person('field_assistant', ['plan']), 'plan')).toBe(false)
    expect(hasPermission(person('branch_manager', ['plan']), 'plan')).toBe(true)
  })
  it('el perfil lo carga desde la base', () => {
    expect(permissionsFrom({ data: [{ permission: 'plan' }, { permission: 'referrals' }], error: null })).toEqual([
      'plan',
      'referrals',
    ])
  })
})

describe('pantalla «Permisos» con la casilla «Planificar»', () => {
  it('Planificar va primero, antes de «días pasados» y Referidos', () => {
    expect(PERMISSION_INFO.map((p) => p.key)).toEqual(['plan', 'replan_past', 'referrals', 'rulebook']) // spec 079 suma «Reglas» al final
    expect(PERMISSION_INFO[0]?.label).toBe('Planificar')
  })
  it('«días pasados» avisa que necesita Planificar (A4)', () => {
    expect(PERMISSION_INFO.find((p) => p.key === 'replan_past')?.help).toMatch(/Planificar/)
  })
  it('la encargada ve las tres casillas; el supervisor, Planificar y Referidos', () => {
    expect(permissionsFor('branch_manager').map((p) => p.key)).toEqual(['plan', 'replan_past', 'referrals'])
    expect(permissionsFor('field_supervisor').map((p) => p.key)).toEqual(['plan', 'referrals'])
    expect(permissionsFor('field_assistant')).toEqual([])
  })
  it('marcar Planificar deja los permisos en el orden de la base (alfabético)', () => {
    const rows: PermissionRow[] = [
      { id: 'a', full_name: 'Ana', username: 'enc.a', role: 'branch_manager', branch_id: 5, branch_name: 'Verdolago',
        permissions: ['referrals', 'replan_past'] },
    ]
    expect(withPermission(rows, 'a', 'plan', true)[0]?.permissions).toEqual(['plan', 'referrals', 'replan_past'])
  })
})
