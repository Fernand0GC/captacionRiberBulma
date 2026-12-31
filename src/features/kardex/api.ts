import { supabase } from '@/lib/supabase'
import type { Balance, KardexItem, Kind, Model, Previous } from './logic'
export type Branch = { id: number; name: string }
export type Draft = { items: KardexItem[]; note: string }
export type Entry = Draft & {
  day: string
  branch_id: number
  revision: number
  in_report: boolean
  status: 'none' | 'draft' | 'closed'
  closed_by_name: string | null
  closed_at: string | null
  updated_at: string | null
  balance_changed: boolean
  can_edit: boolean
  can_reopen: boolean
  previous: { day: string; source: 'riber' | 'captacion'; items: Previous[] } | null
  unclosed_day: string | null
  sales: Record<Kind, number> | null
  sales_read_at: string | null
  riber: { status: string; closed_by: string | null } | null
  incoming: (Balance & { branch: string })[]
  arrived: { phones: number; appliances: number }
}
type Responses = {
  kardex_get: Entry
  kardex_catalog: Model[]
  kardex_save: { revision: number; updated_at: string }
  kardex_close: { revision: number; closed_at: string }
  kardex_reopen: { revision: number }
}
const messages: Record<string, string> = {
  session_expired: 'Tu sesión venció. Vuelve a iniciar sesión.',
  income: 'Revisa los ingresos de proveedor y de cobros.',
  note: 'Revisa la observación del día.',
  forbidden: 'No tienes permiso para esta sucursal.',
  day_closed: 'Se venció el plazo de edición.',
  already_closed: 'El kárdex ya se cerró. Recarga para verlo.',
  not_closed: 'El kárdex ya está abierto. Recarga para verlo.',
  stale_revision: 'Otra persona lo cambió. Recarga para continuar.',
  invalid_input: 'Revisa los datos del kárdex.',
  missing_item: 'Cambió el saldo anterior. Recarga para revisar los equipos.',
  reason: 'Revisa el motivo y el saldo anterior.',
  items: 'Revisa los nombres y las cantidades de los equipos.',
  branch: 'Revisa la sucursal elegida.',
  day: 'Revisa el día elegido.',
}
export class EntryError extends Error {
  constructor(
    code: string,
    readonly detail: string,
    readonly hint: string,
    readonly status = 0,
  ) {
    super(code)
  }
}
export function isRejection(error: unknown) {
  return (
    error instanceof EntryError &&
    (['forbidden', 'day_closed', 'invalid_input', 'session_expired'].includes(error.message) ||
      (error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429))
  )
}
export function explain(error: unknown) {
  if (error instanceof EntryError) {
    const message = messages[error.detail] ?? messages[error.message]
    if (message) return [error.hint, message].filter(Boolean).join(' · ')
  }
  return 'No se pudo completar la operación. Revisa la conexión e inténtalo de nuevo.'
}
export async function request<K extends keyof Responses>(name: K, args: Record<string, unknown>) {
  const { data, error, status } = await supabase.rpc(name, args)
  if (error) {
    if (status === 401 || ['PGRST301', 'PGRST303'].includes(error.code) || /jwt expired/i.test(error.message))
      throw new EntryError('session_expired', '', '', status)
    throw new EntryError(status === 403 ? 'forbidden' : error.message, error.details, error.hint, status)
  }
  if (!data) throw new Error()
  return data as Responses[K]
}
