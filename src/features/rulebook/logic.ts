import { RESULT_GRACE_MINUTES } from '@/features/organization/logic'
import { matchesAll, normalizeText } from '@/lib/search'

export const RULE_GROUPS = [
  { key: 'capture', name: 'Captación y registro', description: 'Registro de clientes y sus datos.', order: 0 },
  { key: 'followup', name: 'Seguimiento de clientes', description: 'Contacto y atención posterior.', order: 1 },
  { key: 'planning', name: 'Planificación y tareas', description: 'Actividades y horarios.', order: 2 },
  { key: 'results', name: 'Resultados', description: 'Reporte del trabajo realizado.', order: 3 },
  { key: 'goals', name: 'Metas y ventas', description: 'Objetivos y ventas.', order: 4 },
  { key: 'team', name: 'Equipo y turnos', description: 'Personas y turnos.', order: 5 },
  { key: 'general', name: 'General', description: 'Reglas generales.', order: 6 },
] as const

export type RuleGroup = typeof RULE_GROUPS[number]['key']
export type RuleItem = {
  rule_key: string
  group_key: RuleGroup
  title: string
  body: string
  position: number
  updated_by_name?: string | null
  updated_at?: string
}
export type ShownRule = RuleItem & { source: 'management' | 'system'; origin?: string }
export type RuleStatus = 'new' | 'changed' | 'unchanged'

export function diffRules(published: RuleItem[], draft: RuleItem[]): {
  status: Record<string, RuleStatus>
  removed: [RuleItem, ...RuleItem[]]
} {
  const original = new Map(published.map((r) => [r.rule_key, r]))
  const present = new Set(draft.map((r) => r.rule_key))
  const status: Record<string, RuleStatus> = {}
  for (const r of draft) {
    const p = original.get(r.rule_key)
    status[r.rule_key] = !p ? 'new'
      : p.title !== r.title || p.body !== r.body || p.group_key !== r.group_key ? 'changed' : 'unchanged'
  }
  return { status, removed: published.filter((r) => !present.has(r.rule_key)) as [RuleItem, ...RuleItem[]] }
}

export function filterRules<T extends ShownRule>(
  rules: T[],
  filters: { q?: string; group?: string; source?: 'management' | 'system' },
): T[] {
  return rules.filter((r) => {
    if (filters.group && r.group_key !== filters.group) return false
    if (filters.source && r.source !== filters.source) return false
    const group = RULE_GROUPS.find((g) => g.key === r.group_key)?.name ?? ''
    return matchesAll(normalizeText(`${r.title} ${r.body} ${group}`), filters.q ?? '')
  })
}

export type VersionRef = { id: string; status: 'draft' | 'published'; effective_from: string | null }
export function versionState(
  version: VersionRef | undefined, versions: VersionRef[], today: string,
): 'current' | 'scheduled' | 'previous' | 'draft' {
  if (!version) return 'previous'
  if (version.status === 'draft') return 'draft'
  const current = versions.filter((v) => v.status === 'published' && v.effective_from && v.effective_from <= today)
    .sort((a, b) => (b.effective_from ?? '').localeCompare(a.effective_from ?? ''))[0]
  if (current?.id === version.id) return 'current'
  return version.effective_from && version.effective_from > today ? 'scheduled' : 'previous'
}

export function systemRules(shiftCutoff: string): ShownRule[] {
  const rows: [string, RuleGroup, string, string, string][] = [
    ['strikes_lost', 'followup', 'Tres llamadas sin respuesta', 'Después de 3 llamadas sin respuesta, el cliente se da por perdido.', 'Spec 074'],
    ['one_strike_per_day', 'followup', 'Un strike por día', 'Solo cuenta un strike por día. Un mensaje sin respuesta no suma.', 'Spec 074'],
    ['one_client_one_person', 'followup', 'Un cliente, una persona', 'El mismo responsable atiende al cliente hasta la venta o el descarte.', 'Spec 074'],
    ['reassign_uncontacted', 'followup', 'Reasignación de clientes', 'Se puede reasignar un cliente suelto si lleva más de 5 días sin contactar o fue recibido hoy.', 'Spec 074'],
    ['one_task_per_slot', 'planning', 'Una tarea por horario', 'Cada persona tiene una sola tarea en un mismo horario.', 'Spec 051'],
    ['result_outside_schedule', 'results', 'Resultado fuera de horario', `Se marca fuera de horario si se registra antes del inicio, más de ${RESULT_GRACE_MINUTES} min después del fin u otro día.`, 'Spec 076'],
    ['shift_cutoff', 'team', 'Corte de turno', `El turno de mañana termina y el de tarde comienza a las ${shiftCutoff}.`, 'Configuración'],
    ['planning_managers', 'planning', 'Quién planifica', 'Gerencia, jefe de ventas y Sistemas planifican; la tienda necesita la casilla «Planificar».', 'Spec 053'],
    ['referrers_per_day', 'capture', 'Referidores nuevos', 'Cada persona puede registrar hasta 10 referidores nuevos por día.', 'Registro'],
  ]
  return rows.map(([key, group_key, title, body, origin], position) => ({
    rule_key: `system.${key}`, group_key, title, body, origin, position, source: 'system',
  }))
}
export const SYSTEM_RULES = systemRules('13:00')
