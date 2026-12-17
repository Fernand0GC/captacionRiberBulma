import { describe, expect, it } from 'vitest'
import { canGrantRulebook, canSeeRulebook, hasPermission, permissionApplies, permissionsFrom } from '@/features/auth/access'
import type { AppRole, Permission } from '@/features/auth/types'
import { PERMISSION_INFO, permissionsFor, withPermission, type PermissionRow } from '@/features/permissions/permissions'

// Spec 079 · Permiso por persona «Reglas» (rulebook). La barrera real es la base
// (pgTAP rulebook_permission_079_test.sql); esto es el espejo en la app.
const person = (role: AppRole, permissions: Permission[] = []) => ({ role, permissions })

describe('qué roles admiten «Reglas» (D2)', () => {
  it('jefe de ventas, encargada y supervisor', () => {
    for (const r of ['sales_lead', 'branch_manager', 'field_supervisor'] as AppRole[]) {
      expect(permissionApplies(r, 'rulebook')).toBe(true)
    }
  })
  it('no la auxiliar, la volantera ni Cobros', () => {
    for (const r of ['field_assistant', 'field_volunteer', 'collections'] as AppRole[]) {
      expect(permissionApplies(r, 'rulebook')).toBe(false)
    }
  })
  it('los demás permisos no se le dan al jefe de ventas', () => {
    expect(permissionApplies('sales_lead', 'plan')).toBe(false)
    expect(permissionApplies('sales_lead', 'referrals')).toBe(false)
    expect(permissionApplies('sales_lead', 'replan_past')).toBe(false)
  })
})

describe('quién entra a «Reglas» (C2, C3, C7, C9)', () => {
  it('Gerencia y Sistemas por rol, sin casilla', () => {
    expect(canSeeRulebook(person('general_manager'))).toBe(true)
    expect(canSeeRulebook(person('admin'))).toBe(true)
  })
  it('jefe, encargada y supervisor solo con la casilla', () => {
    for (const r of ['sales_lead', 'branch_manager', 'field_supervisor'] as AppRole[]) {
      expect(canSeeRulebook(person(r))).toBe(false)
      expect(canSeeRulebook(person(r, ['rulebook']))).toBe(true)
    }
  })
  it('otro permiso no abre Reglas', () => {
    expect(canSeeRulebook(person('branch_manager', ['plan', 'referrals', 'replan_past']))).toBe(false)
  })
  it('guardado en un rol que no aplica no vale', () => {
    expect(canSeeRulebook(person('field_assistant', ['rulebook']))).toBe(false)
    expect(hasPermission(person('collections', ['rulebook']), 'rulebook')).toBe(false)
  })
  it('el perfil lo carga desde la base', () => {
    expect(permissionsFrom({ data: [{ permission: 'rulebook' }, { permission: 'otro' }], error: null })).toEqual([
      'rulebook',
    ])
  })
})

describe('quién otorga «Reglas» (C4, D3)', () => {
  it('solo Gerencia y Sistemas', () => {
    expect(canGrantRulebook(person('general_manager'), false)).toBe(true)
    expect(canGrantRulebook(person('admin'), false)).toBe(true)
    expect(canGrantRulebook(person('sales_lead'), false)).toBe(false)
    expect(canGrantRulebook(person('sales_lead', ['rulebook']), false)).toBe(false)
    expect(canGrantRulebook(person('branch_manager', ['rulebook']), false)).toBe(false)
  })
  it('Sistemas actuando como otra persona conserva el poder de otorgar', () => {
    expect(canGrantRulebook(person('sales_lead'), true)).toBe(true)
  })
})

describe('pantalla «Permisos» con la casilla «Reglas» (C1, C4)', () => {
  it('«Reglas» va al final, con su ayuda', () => {
    expect(PERMISSION_INFO.map((p) => p.key)).toEqual(['plan', 'replan_past', 'referrals', 'rulebook'])
    const info = PERMISSION_INFO.find((p) => p.key === 'rulebook')
    expect(info?.label).toBe('Reglas')
    expect(info?.help).toMatch(/reglamento/i)
  })
  it('Gerencia ve la casilla para jefe, encargada y supervisor', () => {
    expect(permissionsFor('sales_lead', true).map((p) => p.key)).toEqual(['rulebook'])
    expect(permissionsFor('branch_manager', true).map((p) => p.key)).toEqual(['plan', 'replan_past', 'referrals', 'rulebook'])
    expect(permissionsFor('field_supervisor', true).map((p) => p.key)).toEqual(['plan', 'referrals', 'rulebook'])
    expect(permissionsFor('field_assistant', true)).toEqual([])
  })
  it('el jefe de ventas no ve la casilla «Reglas»; sus otras casillas siguen igual', () => {
    expect(permissionsFor('branch_manager', false).map((p) => p.key)).toEqual(['plan', 'replan_past', 'referrals'])
    expect(permissionsFor('field_supervisor', false).map((p) => p.key)).toEqual(['plan', 'referrals'])
    expect(permissionsFor('branch_manager').map((p) => p.key)).toEqual(['plan', 'replan_past', 'referrals'])
  })
  it('un jefe de ventas en la lista no tiene sucursal propia', () => {
    const rows: PermissionRow[] = [
      { id: 'j', full_name: 'Jessica', username: 'jefe.jessica', role: 'sales_lead', branch_id: null,
        branch_name: 'San José, Verdolago', permissions: [] },
    ]
    expect(withPermission(rows, 'j', 'rulebook', true)[0]?.permissions).toEqual(['rulebook'])
  })
  it('marcar «Reglas» deja los permisos en el orden de la base (alfabético)', () => {
    const rows: PermissionRow[] = [
      { id: 'a', full_name: 'Ana', username: 'enc.a', role: 'branch_manager', branch_id: 5, branch_name: 'Verdolago',
        permissions: ['plan', 'referrals'] },
    ]
    expect(withPermission(rows, 'a', 'rulebook', true)[0]?.permissions).toEqual(['plan', 'referrals', 'rulebook'])
  })
})
