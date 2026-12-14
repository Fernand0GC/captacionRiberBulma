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

export type FreelancerView = {
  tray: 'all' | 'missing_ci' | 'review' | 'blocked'
  q: string
  branch: number | null
  branchState: 'active' | 'removed' | null
  sort: 'name' | 'ci' | 'joined_on'
  dir: 'asc' | 'desc'
}
export const TRAY_LABELS = { all: 'Todos', missing_ci: 'Falta CI', review: 'Altas sin revisar', blocked: 'Bloqueados' }
export function trayCounts(rows: FreelancerRow[]) {
  return {
    all: rows.length,
    missing_ci: rows.filter((r) => r.status === 'missing_ci').length,
    review: rows.filter((r) => r.needs_review).length,
    blocked: rows.filter((r) => r.status === 'blocked').length,
  }
}
export function branchOptions(rows: FreelancerRow[]): { id: number; name: string; count: number }[] {
  const options = new Map<number, { id: number; name: string; count: number }>()
  for (const row of rows) {
    const seen = new Set<number>()
    for (const b of row.branches) {
      if (seen.has(b.branch_id)) continue
      seen.add(b.branch_id)
      const option = options.get(b.branch_id) ?? { id: b.branch_id, name: b.branch_name, count: 0 }
      option.count++
      options.set(b.branch_id, option)
    }
  }
  return [...options.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
}
export function applyFreelancerView(rows: FreelancerRow[], view: FreelancerView): FreelancerRow[] {
  const q = normalizeText(view.q.trim())
  const digits = q.replace(/\D/g, '')
  const ci = q.toUpperCase().replace(/[\s.]/g, '').replace(/(LP|SC|CB|OR|PT|CH|TJ|BE|PD|EXT)$/, '')
  return rows.filter((r) =>
    (view.tray === 'all' || (view.tray === 'review' ? r.needs_review : r.status === view.tray))
    && (!q || normalizeText(r.name).includes(q) || (!!digits && (
      (ciKey(r.ci ?? '') ?? '').includes(ci) || (r.phone ?? '').replace(/\D/g, '').includes(digits))))
    && ((view.branch === null && view.branchState === null) || r.branches.some((b) =>
      (view.branch === null || b.branch_id === view.branch)
      && (view.branchState === null || b.active === (view.branchState === 'active')))),
  ).sort((a, b) => {
    const av = a[view.sort]
    const bv = b[view.sort]
    // Ausentes al final, también en descendente.
    if (!av || !bv) return av ? -1 : bv ? 1 : 0
    return normalizeText(av).localeCompare(normalizeText(bv), 'es', { numeric: true }) * (view.dir === 'asc' ? 1 : -1)
  })
}
export function viewChips(view: FreelancerView, names: Map<number, string>) {
  const chips: { key: 'tray' | 'q' | 'branch' | 'branchState'; label: string }[] = []
  if (view.tray !== 'all') chips.push({ key: 'tray', label: TRAY_LABELS[view.tray] })
  if (view.q.trim()) chips.push({ key: 'q', label: `Búsqueda: ${view.q.trim()}` })
  if (view.branch !== null) chips.push({ key: 'branch', label: `Sucursal: ${names.get(view.branch) ?? view.branch}` })
  if (view.branchState !== null) chips.push({ key: 'branchState', label: `En la sucursal: ${view.branchState === 'active' ? 'Activo' : 'Dado de baja'}` })
  return chips
}
export function formatJoined(value: string | null): string {
  if (!value) return '—'
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}
