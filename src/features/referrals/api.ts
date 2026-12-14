import { FREELANCER_ERRORS, type FreelancerLookup, type FreelancerRow, type FreelancerDetail } from './freelancerPeople'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toAppError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import type { ContactMethod, ContactResult } from '@/features/followup/api'
import type { AskMethod, AskResult, FollowupData } from './asks'
import type { Assignee, BatchItem, PhoneHit } from './load'
import type { Counts, ReferrerKind } from './logic'

// Referidos (spec 005). Contratos en specs/005-referidos/contracts/rpc.md.

export type Stage = 'capture' | 'recapture' | 'followup' | 'interested' | 'sale' | 'lost'

export type ReportRow = Counts & {
  id: number
  name: string
  kind: ReferrerKind
  active: boolean
  sort: number
  /** Meta vigente del mes (propia o arrastrada). null = sin meta. */
  goal: number | null
  /** Mes de la fila de meta usada ("2026-10-01"); distinto del mes del reporte = arrastrada. */
  goal_from: string | null
  /** Día del mes ("1".."31") → llegados y compras. Solo días con movimiento. */
  by_day: Record<string, { arrived: number; sold: number }>
}

export type ReportContact = {
  id: string
  referrer_id: number
  full_name: string
  phone: string
  product: string | null
  assigned_to: string | null
  stage: Stage
  arrived_at: string
  sold_at: string | null
}

export type ReferralReport = { branch: string; month: string; days: number; referrers: ReportRow[]; contacts: ReportContact[] }

export type Referrer = {
  id: number
  branch_id: number
  name: string
  kind: ReferrerKind
  sort: number
  active: boolean
  /** manager = cargado por un jefe; capture = escrito al registrar una captación (spec 010). */
  source?: 'manager' | 'capture'
  created_at?: string
  /** Quién lo agregó; null si quien consulta no puede ver ese perfil. */
  creator?: { full_name: string } | null
  /** Unido a otro referidor (spec 014): desactivado, no se edita. */
  merged_into?: number | null
}

const reportKey = (branch: number, month: string) => ['referrals', 'report', branch, month]

export function useReferralReport(branch: number | undefined, month: string) {
  return useQuery({
    queryKey: reportKey(branch ?? 0, month),
    enabled: branch !== undefined,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('referral_report', { p_branch: branch, p_month: month })
      if (error) throw toAppError(error)
      return data as ReferralReport
    },
  })
}

/** Todos los referidores de la sucursal, también los desactivados (para administrarlos). */
export function useReferrers(branch: number | undefined) {
  return useQuery({
    queryKey: ['referrals', 'referrers', branch],
    enabled: branch !== undefined,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('referrers')
        .select('id, branch_id, name, kind, sort, active, source, created_at, merged_into, creator:profiles!referrers_created_by_fkey(full_name)')
        .eq('branch_id', branch ?? 0)
        .order('sort')
        .order('name')
      if (error) throw toAppError(error)
      return data as unknown as Referrer[]
    },
  })
}

const INVALID_DETAIL: Record<string, string> = {
  ...FREELANCER_ERRORS,
  name: 'El nombre debe tener entre 2 y 60 caracteres.',
  name_taken: 'Ya hay un referidor con ese nombre en la sucursal.',
  kind: 'Elige el tipo de referidor.',
  branch_id: 'Elige una sucursal.',
  goal: 'La meta debe ser un número entre 0 y 9999.',
  month: 'Elige un mes válido.',
  referrer_id: 'El referidor no es de esta sucursal.',
  merged: 'Este referidor está unido a otro: ya no se edita.',
  into_id: 'Elige otro referidor de la misma sucursal (que no esté unido).',
  from_id: 'Este referidor ya está unido a otro.',
  phone: 'El celular debe ser un número boliviano de 8 dígitos (6… o 7…).',
}

/** Error de la RPC → mensaje en español (con el campo de invalid_input cuando lo hay). */
function rpcError(error: { message: string; details?: string | null; hint?: string | null }): Error {
  const detail = error.details ?? ''
  if (error.message === 'invalid_input' && detail === 'same_branch') return new Error(`Ya está en esta sucursal como ${error.hint ?? 'otra persona'}. Únelos.`)
  if (error.message === 'invalid_input' && detail === 'name_taken' && error.hint) return new Error(`Ya hay alguien con ese nombre en ${error.hint}.`)
  if (error.message === 'invalid_input' && detail === 'phone_taken') return new Error(`Ese celular ya es de «${error.hint ?? 'otro referidor'}».`)
  if (error.message === 'invalid_input' && detail in INVALID_DETAIL) return new Error(INVALID_DETAIL[detail])
  return toAppError(error)
}

export type ReferrerInput = {
  id?: number
  branch_id: number
  name: string
  kind: ReferrerKind
  sort: number
  active: boolean
  /** Spec 017: ausente = no cambia; '' = se borra. */
  phone?: string
}

export async function saveReferrer(input: ReferrerInput): Promise<number> {
  const { data, error } = await supabase.rpc('referrer_save', { p: input })
  if (error) throw rpcError(error)
  return data as number
}

export type GoalsInput = { branch_id: number; month: string; referrers: { id: number; goal: number | null }[] }

export async function saveReferralGoals(input: GoalsInput): Promise<void> {
  const { error } = await supabase.rpc('referral_goals_save', { p: input })
  if (error) throw rpcError(error)
}

/** Mutación que refresca referidores, reporte y el catálogo del registro. */
export function useReferralMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['referrals'] })
    },
  })
}

// Spec 014: reporte por rango y sucursales, unir referidores --------------------------------------------

export type RangeRow = Counts & {
  id: number
  name: string
  kind: ReferrerKind
  active: boolean
  sort: number
  source: 'manager' | 'capture'
  /** Meta del rango (con un decimal si se prorrateó). null = sin meta. */
  goal: number | null
  /** Fecha ISO ("2026-11-04") → llegados y compras. Solo días con movimiento. */
  by_day: Record<string, { arrived: number; sold: number }>
}

export type BranchRow = Counts & { id: number; name: string; referrers: number; goal: number | null; captures: number }

export type RangeContact = {
  id: string
  branch_id: number
  branch_name: string
  referrer_id: number
  referrer_name: string
  full_name: string
  phone: string
  product: string | null
  assigned_to: string | null
  registered_by: string | null
  stage: Stage
  arrived_at: string
  sold_at: string | null
  last_contact_at: string | null
  /** Spec 016 (opcionales hasta que la base tenga la migración): contactos registrados y el último. */
  contacts?: number
  first_contact_at?: string | null
  last_method?: ContactMethod | null
  last_result?: ContactResult | null
  last_note?: string | null
  /** Días desde que llegó, solo si sigue sin contactar. */
  days_waiting: number | null
}

export type Registrar = { id: string; name: string; role: string; branch_name: string; captures: number; referred: number }

export type RangeReport = {
  branch_id: number | null
  branch: string | null
  from: string
  to: string
  days: number
  goal_prorated: boolean
  totals: Counts & { goal: number | null; captures: number }
  by_branch: BranchRow[]
  referrers: RangeRow[]
  contacts: RangeContact[]
  registrars: Registrar[]
}

export type RangeFilters = { branch_id?: number; from: string; to: string; lists?: boolean }

export function useReferralRange(filters: RangeFilters, enabled = true) {
  return useQuery({
    queryKey: ['referrals', 'range', filters],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('referral_report_range', { p: filters })
      if (error) throw toAppError(error)
      return data as RangeReport
    },
  })
}

export async function mergeReferrer(input: { from_id: number; into_id: number }): Promise<void> {
  const { error } = await supabase.rpc('referrer_merge', { p: input })
  if (error) throw rpcError(error)
}

/** Metas propias de un mes (sin arrastre), para «Copiar metas del mes anterior» y la edición en bloque. */
export function useOwnGoals(branch: number | undefined, month: string) {
  return useQuery({
    queryKey: ['referrals', 'goals', branch, month],
    enabled: branch !== undefined,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('referral_report', { p_branch: branch, p_month: month })
      if (error) throw toAppError(error)
      const report = data as ReferralReport
      return report.referrers.map((r) => ({ id: r.id, goal: r.goal, own: r.goal_from === report.month }))
    },
  })
}

// Spec 016: cargar y asignar en lote ---------------------------------------------------------------------

/** Responsables posibles de la sucursal con sus pendientes (auxiliares, supervisores y encargado activos). */
export function useReferralAssignees(branch: number | undefined) {
  return useQuery({
    queryKey: ['referrals', 'assignees', branch],
    enabled: branch !== undefined,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('referral_assignees', { p_branch: branch })
      if (error) throw toAppError(error)
      return data as Assignee[]
    },
  })
}

/** Celulares que ya existen (aviso antes de guardar). `phones` ya normalizados y válidos. */
export function usePhoneCheck(branch: number | undefined, phones: string[]) {
  const key = [...new Set(phones)].sort()
  return useQuery({
    queryKey: ['referrals', 'phones', branch, key],
    enabled: branch !== undefined && key.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('referral_phone_check', { p_branch: branch, p_phones: key.slice(0, 50) })
      if (error) throw toAppError(error)
      return data as PhoneHit[]
    },
  })
}

export type BatchInput = {
  branch_id: number
  referrer_id?: number
  referrer_new?: { name: string; kind: string; ci?: string }
  items: BatchItem[]
}

export type BatchResultItem =
  | { id: string; result: 'accepted'; assigned_to: string | null }
  | { id: string; result: 'duplicate'; branch_name: string; full_name: string | null; assigned_to_name: string | null }

export type BatchResult = { referrer_id: number; referrer_name: string; accepted: number; duplicates: number; items: BatchResultItem[] }

const BATCH_DETAIL: Record<string, string> = {
  items: 'Revisa las filas: entre 1 y 50 contactos.',
  assigned_to: 'Alguno de los responsables ya no se puede asignar en esta sucursal. Vuelve a elegir.',
  referrer_id: 'Elige quién pasó los contactos.',
  referrer_new: 'Escribe el nombre (2 a 60 letras) y elige quién es.',
  branch_id: 'Elige una sucursal.',
}

export async function saveReferralBatch(input: BatchInput): Promise<BatchResult> {
  const { data, error } = await supabase.rpc('referral_batch_save', { p: input })
  if (error) {
    const detail = error.details ?? ''
    if (error.message === 'invalid_input' && detail in BATCH_DETAIL) throw new Error(BATCH_DETAIL[detail])
    throw rpcError(error)
  }
  return data as BatchResult
}

/** Guardar en lote refresca Referidos, Captaciones, Seguimientos y Actividad. */
export function useSaveReferralBatch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: saveReferralBatch,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['referrals'] }),
        qc.invalidateQueries({ queryKey: ['prospects'] }),
        qc.invalidateQueries({ queryKey: ['monitoring'] }),
      ])
    },
  })
}

// Spec 017: seguimiento a referidores ----------------------------------------------------------------------

export type FollowupFilters = { branch_id?: number; from: string; to: string }

/** Datos de la pestaña Seguimiento (también da el celular de cada referidor al padrón). */
export function useReferrerFollowup(filters: FollowupFilters, enabled = true) {
  return useQuery({
    queryKey: ['referrals', 'followup', filters],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('referrer_followup', { p: filters })
      if (error) throw toAppError(error)
      return data as FollowupData
    },
  })
}

export type AskInput = { referrer_ids: number[]; method: AskMethod; result: AskResult; note?: string; next_on: string | null }

const ASK_DETAIL: Record<string, string> = {
  referrer_ids: 'Elige entre 1 y 50 referidores.',
  method: 'Elige cómo le pediste.',
  result: 'Elige qué respondió.',
  note: 'La observación puede tener hasta 500 caracteres.',
  next_on: 'La fecha para volver a pedir debe ser de hoy a 90 días.',
}

export async function saveReferrerAsks(input: AskInput): Promise<number> {
  const { data, error } = await supabase.rpc('referrer_ask_save', { p: input })
  if (error) {
    const detail = error.details ?? ''
    if (error.message === 'invalid_input' && detail in ASK_DETAIL) throw new Error(ASK_DETAIL[detail])
    throw toAppError(error)
  }
  return data as number
}

export type HistoryItem = {
  at: string
  method: AskMethod | null
  result: AskResult
  next_on: string | null
  note: string | null
  auto: boolean
  kept: boolean | null
  actor_name: string | null
}

/** Pedidos de un referidor (últimos 100), para su ventana de detalle. */
export function useReferrerHistory(referrerId: number | undefined) {
  return useQuery({
    queryKey: ['referrals', 'history', referrerId],
    enabled: referrerId !== undefined,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('referrer_history', { p_referrer: referrerId })
      if (error) throw toAppError(error)
      return data as HistoryItem[]
    },
  })
}

// Spec 073: CI y ficha únicamente por RPC; nunca por lectura de tablas.
export async function freelancerLookup(branch: number, ci: string): Promise<FreelancerLookup> {
  const { data, error } = await supabase.rpc('freelancer_lookup', { p_branch: branch, p_ci: ci })
  if (error) throw rpcError(error)
  return data as FreelancerLookup
}
async function freelancerRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error?.message === 'invalid_input' && error.details === 'phone') throw new Error('El celular debe tener 8 dígitos.')
  if (error) throw rpcError(error)
  return data as T
}
export function useFreelancerPeople() {
  return useQuery({ queryKey: ['referrals', 'freelancers'], queryFn: () => freelancerRpc<FreelancerRow[]>('freelancer_list') })
}
export const getFreelancer = (id: number) => freelancerRpc<FreelancerDetail>('freelancer_get', { p_id: id })
export function useFreelancerDetail(id: number | null) {
  return useQuery({ queryKey: ['referrals', 'freelancer', id], enabled: id !== null,
    queryFn: () => freelancerRpc<FreelancerDetail>('freelancer_get', { p_id: id }) })
}
export type FreelancerInput = { id?: number; referrer_id?: number; full_name: string; ci: string; phone?: string; joined_on?: string }
export const saveFreelancer = (p: FreelancerInput) => freelancerRpc<number>('freelancer_save', { p })
export const addFreelancerBranch = (id: number, branch: number) => freelancerRpc<number>('freelancer_branch_add', { p_freelancer: id, p_branch: branch })
export const removeFreelancerBranch = (id: number, reason: string, note: string) => freelancerRpc<void>('freelancer_branch_remove', { p_referrer: id, p_reason: reason, p_note: note })
export const reactivateFreelancerBranch = (id: number) => freelancerRpc<void>('freelancer_branch_reactivate', { p_referrer: id })
export const blockFreelancer = (id: number, reason: string, note: string) => freelancerRpc<void>('freelancer_block', { p_freelancer: id, p_reason: reason, p_note: note })
export const unblockFreelancer = (id: number, note: string) => freelancerRpc<void>('freelancer_unblock', { p_freelancer: id, p_note: note })
export const reviewFreelancer = (id: number) => freelancerRpc<void>('freelancer_mark_reviewed', { p_referrer: id })
