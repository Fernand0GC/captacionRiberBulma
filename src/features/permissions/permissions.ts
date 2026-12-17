import { permissionApplies } from '@/features/auth/access'
import type { AppRole, Permission } from '@/features/auth/types'

// Lógica pura de la pantalla «Permisos» (spec 029): sin React ni Supabase.

/** Una encargada o un supervisor (spec 048) tal como lo devuelve permissions_list. */
export type PermissionRow = {
  id: string
  full_name: string
  username: string
  role: AppRole
  branch_id: number | null
  branch_name: string
  permissions: Permission[]
}

/** Orden de las columnas en pantalla y sus textos. */
export const PERMISSION_INFO: { key: Permission; label: string; help: string }[] = [
  {
    key: 'plan',
    label: 'Planificar',
    help: 'Crear, editar, copiar y quitar tareas de la Planificación de su sucursal.',
  },
  {
    key: 'replan_past',
    label: 'Planificar días pasados',
    // spec 032, obs. 7: el permiso también permite cargar resultados de días pasados.
    help: 'Solo encargadas. Necesita «Planificar». Editar y quitar asignaciones de días anteriores a hoy en su sucursal, y cargar sus resultados.',
  },
  {
    key: 'referrals',
    label: 'Referidos',
    help: 'Reporte, carga y seguimiento de referidos de su sucursal.',
  },
  {
    key: 'rulebook',
    label: 'Reglas',
    help: 'Ver, escribir y publicar el reglamento de Captación, como Gerencia.',
  },
]

/** Los permisos que se le pueden dar a esa persona según su rol (el supervisor, Planificar y Referidos). */
export function permissionsFor(role: AppRole, globalGrantor = false): typeof PERMISSION_INFO {
  return PERMISSION_INFO.filter((p) => permissionApplies(role, p.key) && (p.key !== 'rulebook' || globalGrantor))
}

// Mismo orden que permissions_list (alfabético): lo marcado al instante coincide con lo que vuelve del servidor.
const ORDER = PERMISSION_INFO.map((p) => p.key).sort()

/** Lista nueva con el permiso marcado o desmarcado para esa persona. No toca la original (para volver si falla). */
export function withPermission(rows: PermissionRow[], id: string, permission: Permission, on: boolean): PermissionRow[] {
  return rows.map((r) => {
    if (r.id !== id) return r
    const set = new Set(r.permissions)
    if (on) set.add(permission)
    else set.delete(permission)
    return { ...r, permissions: ORDER.filter((k) => set.has(k)) }
  })
}

/** Deshace solo la casilla que falló, conservando los demás cambios de la lista actual. */
export function undoOne(rows: PermissionRow[], v: { id: string; permission: Permission; on: boolean }): PermissionRow[] {
  return withPermission(rows, v.id, v.permission, !v.on)
}
