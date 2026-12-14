import { normalizeText } from '@/lib/search'

export type FreelancerStatus = 'active' | 'missing_ci' | 'blocked' | 'no_branch'
export type FreelancerBranch = {
  referrer_id: number; branch_id: number; branch_name: string; active: boolean
  reason: string | null; needs_review: boolean
}
export type FreelancerRow = {
  key: string; freelancer_id: number | null; referrer_id: number | null; name: string
  ci: string | null; phone: string | null; joined_on: string | null; status: FreelancerStatus
  needs_review: boolean; branches: FreelancerBranch[]; events?: FreelancerEvent[]
}
export type FreelancerEvent = {
  at: string; by_name: string | null; action: string; branch_name: string | null; reason: string | null; note: string | null
}
export type FreelancerDetail = FreelancerRow & { events: FreelancerEvent[] }
export type FreelancerLookup = {
  status: 'new' | 'here' | 'elsewhere' | 'removed_here' | 'blocked' | 'invalid'
  name?: string; branches?: string[]
}
export function ciKey(raw: string): string | null {
  const key = raw.toUpperCase().replace(/[\s.]/g, '').replace(/(LP|SC|CB|OR|PT|CH|TJ|BE|PD|EXT)$/, '')
  return /^\d{4,10}(-[0-9A-Z]{2})?$/.test(key) ? key : null
}
const INVALID_CI = 'El CI no es válido. Ejemplo: 1234567 o 1234567-1B.'
export function ciError(raw: string): string | null {
  return !raw.trim() ? 'Escribe el CI del freelancer.' : ciKey(raw) ? null : INVALID_CI
}
export const FREELANCER_ERRORS: Record<string, string> = {
  referrer_ci: INVALID_CI,
  referrer_inactive: 'Este freelancer fue dado de baja en esta sucursal. Pide a Sistemas que lo reactive.',
  referrer_blocked: 'Este freelancer está bloqueado. Habla con Sistemas.',
  referrer_name_taken: 'Ya hay alguien con ese nombre en la sucursal. Elige de la lista o pide ayuda a Sistemas.',
  ci: INVALID_CI,
  ci_taken: 'Ese CI ya pertenece a otra persona.',
  joined_on: 'La fecha de ingreso no puede ser futura.',
  blocked: 'Este freelancer está bloqueado. Desbloquéalo antes de sumar o reactivar sucursales.',
  reason: 'Elige el motivo.',
  note: 'Escribe el motivo.',
  same_branch: 'Ya está en esta sucursal. Únelos.',
}
export function lookupNotice(result: FreelancerLookup): { tone: 'info' | 'error'; blocking: boolean; text: string } | null {
  if (result.status === 'new') return null
  if (result.status === 'here') return { tone: 'info', blocking: false, text: `Ya está en la lista: ${result.name}` }
  if (result.status === 'elsewhere') return {
    tone: 'info', blocking: false, text: `Ya existe: ${result.name} (${(result.branches ?? []).join(', ')}). Se sumará a esta sucursal.`,
  }
  const text = result.status === 'invalid' ? INVALID_CI : (FREELANCER_ERRORS[result.status === 'blocked' ? 'referrer_blocked' : 'referrer_inactive'] ?? INVALID_CI)
  return { tone: 'error', blocking: true, text }
}
export const REMOVE_REASONS = [
  { value: 'quit', label: 'Renunció' }, { value: 'inactive', label: 'Sin actividad' },
  { value: 'performance', label: 'Mal desempeño' }, { value: 'left_branch', label: 'Ya no trabaja en esta sucursal' },
  { value: 'other', label: 'Otro' },
]
export const BLOCK_REASONS = [
  { value: 'performance', label: 'Mal desempeño' }, { value: 'fraud', label: 'Fraude' },
  { value: 'quit_final', label: 'Renuncia definitiva' }, { value: 'other', label: 'Otro' },
]
export function reasonError(reason: string, note: string): string | null {
  return !reason ? 'Elige el motivo.' : reason === 'other' && !note.trim() ? 'Escribe el motivo.' : null
}
export function statusLabel(status: FreelancerStatus): string {
  return { active: 'Activo', missing_ci: 'Falta CI', blocked: 'Bloqueado', no_branch: 'Sin sucursal activa' }[status]
}
export function filterFreelancerRows(rows: FreelancerRow[], f: { shortcut?: string; branch?: number; q?: string; status?: string }): FreelancerRow[] {
  const q = normalizeText(f.q?.trim() ?? '')
  return rows.filter((r) => (!f.shortcut || (f.shortcut === 'review' ? r.needs_review : r.status === 'missing_ci'))
    && (!f.branch || r.branches.some((b) => b.branch_id === f.branch && b.active))
    && (!f.status || r.status === f.status)
    && (!q || normalizeText(`${r.name} ${r.ci ?? ''}`).includes(q)))
}
