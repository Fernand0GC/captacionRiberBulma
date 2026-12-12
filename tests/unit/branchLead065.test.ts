import { describe, expect, it } from 'vitest'
import { BRANCH_LEAD_ROLES, MANAGER_ROLES, type AppRole } from '@/features/auth/types'
import { canManageVolunteerAccounts } from '@/features/auth/access'

// Spec 065: el supervisor gestiona el seguimiento, el reparto y las salidas de su sucursal (D1, D2),
// pero no administra cuentas de volanteras (D4).
describe('BRANCH_LEAD_ROLES (spec 065)', () => {
  it('suma al supervisor a los roles de gestión', () => {
    expect(BRANCH_LEAD_ROLES).toContain('field_supervisor')
    for (const r of MANAGER_ROLES) expect(BRANCH_LEAD_ROLES).toContain(r)
  })

  it('no incluye al personal de campo sin gestión ni a Cobros', () => {
    const fuera: AppRole[] = ['field_assistant', 'field_volunteer', 'collections']
    for (const r of fuera) expect(BRANCH_LEAD_ROLES).not.toContain(r)
  })

  it('no cambia MANAGER_ROLES (el supervisor no pasa a ser gestor en el resto de la app)', () => {
    expect(MANAGER_ROLES).not.toContain('field_supervisor')
  })
})

describe('canManageVolunteerAccounts (spec 065 D4)', () => {
  it('la encargada y los jefes administran cuentas de volanteras', () => {
    for (const r of MANAGER_ROLES) expect(canManageVolunteerAccounts(r)).toBe(true)
  })

  it('el supervisor no', () => {
    expect(canManageVolunteerAccounts('field_supervisor')).toBe(false)
  })
})
