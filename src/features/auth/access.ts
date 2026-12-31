import { BRANCH_LEAD_ROLES, GLOBAL_ROLES, MANAGER_ROLES, REFERRAL_ROLES, type AppRole, type Permission, type Profile } from './types'

// Reglas de acceso de la app (spec 029). Deciden qué se muestra; la barrera real es la base (constitución IV):
// has_permission, manages_org, can_see_referrals, org_can_replan y permission_set dicen lo mismo en el servidor.

type Who = Pick<Profile, 'role' | 'permissions'>

/** Quienes otorgan y quitan permisos por persona. */
export const GRANT_ROLES: AppRole[] = ['admin', 'general_manager', 'sales_lead']

/** Roles que pueden recibir cada permiso (specs 048 y 053; espejo de permission_applies en la base). */
const PERMISSION_ROLES: Record<Permission, AppRole[]> = {
  plan: ['branch_manager', 'field_supervisor'],
  referrals: ['branch_manager', 'field_supervisor'],
  replan_past: ['branch_manager'],
  rulebook: ['sales_lead', 'branch_manager', 'field_supervisor'],
}

/** ¿Este permiso se le puede dar a este rol? */
export function permissionApplies(role: AppRole, permission: Permission): boolean {
  return PERMISSION_ROLES[permission].includes(role)
}

/** Un permiso solo vale si el rol actual lo admite: si cambia de rol, lo guardado deja de valer (como en la base). */
export function hasPermission(p: Who, permission: Permission): boolean {
  return permissionApplies(p.role, permission) && (p.permissions ?? []).includes(permission)
}

/** Referidos: por el rol (jefe, gerencia, Sistemas) o por el permiso de la encargada o el supervisor. */
export function canSeeReferrals(p: Who): boolean {
  return REFERRAL_ROLES.includes(p.role) || hasPermission(p, 'referrals')
}

/** Reglamento: Gerencia y Sistemas por rol; jefe, encargada y supervisor por permiso. */
export function canSeeRulebook(p: Who): boolean {
  return GLOBAL_ROLES.includes(p.role) || hasPermission(p, 'rulebook')
}

/** Solo Gerencia y Sistemas pueden conceder el permiso, incluso Sistemas actuando. */
export function canGrantRulebook(p: Who, acting: boolean): boolean {
  return acting || GLOBAL_ROLES.includes(p.role)
}

export function canManageVolunteerAccounts(role: AppRole): boolean {
  return MANAGER_ROLES.includes(role)
}

/** Pantalla «Permisos». Sistemas actuando como otra persona la conserva (criterio 8). */
export function canGrantPermissions(p: Who, acting: boolean): boolean {
  return acting || GRANT_ROLES.includes(p.role)
}

/** Sucursales que se le ofrecen: gerencia todas, el jefe las suyas, el resto solo la propia. */
export function branchOptions<B extends { id: number }>(
  p: Pick<Profile, 'role' | 'branch_id' | 'branch_ids'>,
  branches: B[] | undefined,
): B[] | undefined {
  if (!branches) return undefined
  if (GLOBAL_ROLES.includes(p.role)) return branches
  if (p.role === 'sales_lead') return branches.filter((b) => p.branch_ids?.includes(b.id))
  return branches.filter((b) => b.id === p.branch_id)
}

/** Si los permisos no están disponibles, el perfil carga sin permisos extra. */
export function permissionsFrom(r: { data: { permission: string }[] | null; error: unknown }): Permission[] {
  if (r.error || !r.data) return []
  return r.data.map((row) => row.permission).filter((p): p is Permission =>
    p === 'plan' || p === 'replan_past' || p === 'referrals' || p === 'rulebook')
}

export function canManageTransit(p: Who): boolean {
  return p.role === 'purchasing' || GLOBAL_ROLES.includes(p.role)
}

export function canSeeTransit(p: Who): boolean {
  return canManageTransit(p) || p.role === 'sales_lead' || p.role === 'branch_manager'
}

export function canSeeNight(p: Who): boolean {
  return GLOBAL_ROLES.includes(p.role) || p.role === 'sales_lead'
}

export function canChangeNightCutover(p: Who): boolean {
  return GLOBAL_ROLES.includes(p.role)
}

export function canFillKardex(p: Who): boolean {
  return BRANCH_LEAD_ROLES.includes(p.role)
}
