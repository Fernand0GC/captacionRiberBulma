import { FREELANCER_ERRORS } from '@/features/referrals/freelancerPeople'

// code estable de las RPC (contracts/rpc.md) → mensaje en español.
export type RpcErrorCode =
  | 'past_date'
  | 'not_sales_lead'
  | 'range_too_long'
  | 'schedule_overlap'
  | 'outing_overlap'
  | 'channel_split'
  | 'channel_required'
  | 'shift_order'
  | 'shift_time'
  | 'day_closed'
  | 'duplicate_assignment'
  | 'forbidden'
  | 'invalid_input'
  | 'invalid_phone'
  | 'invalid_transition'
  | 'not_found'
  | 'rate_limited'

export const DAY_CLOSED_MESSAGE = 'Este día ya cerró. Solo el jefe de ventas o gerencia puede corregirlo.'

const MESSAGES: Record<RpcErrorCode, string> = {
  past_date: 'No se puede cambiar un turno de un día pasado.',
  not_sales_lead: 'Solo una gerente nacional activa puede quedar de turno.',
  range_too_long: 'El rango de fechas es demasiado largo.',
  schedule_overlap:
    'Esta persona ya tiene una tarea que se cruza en ese horario. Usa el mismo horario para sumarla o elige otro.',
  outing_overlap: 'Se cruza con otra salida de esta volantera ese día.',
  channel_required:
    'Falta elegir de dónde salieron algunas ventas. Si no ves la pregunta, cierra la app y ábrela de nuevo.',
  channel_split: 'El reparto por medio no cuadra con las ventas. Revísalo.',
  day_closed: DAY_CLOSED_MESSAGE,
  shift_time: 'La hora no corresponde al turno. Revisa la hora (formato 24 h).',
  shift_order: 'Primero va el reporte de la mañana y después el de la tarde.',
  duplicate_assignment:
    'Ya existe una asignación igual para esta persona (mismo turno, horario, canal y subcanal). Cambia el horario o el subcanal.',
  forbidden: 'No tienes permiso para esta acción.',
  invalid_input: 'Revisa los datos ingresados.',
  invalid_phone:
    'El teléfono no es válido. Usa un celular de 8 dígitos (6 o 7…) o un fijo con código de área.',
  invalid_transition: 'Ese cambio de etapa no está permitido.',
  not_found: 'No se encontró el registro.',
  rate_limited: 'Demasiados intentos seguidos. Espera un momento.',
}

const RULEBOOK_DETAILS: Record<string, string> = {
  rulebook_not_draft: 'Esta versión ya se publicó; abre el borrador de nuevo.',
  rulebook_effective_from: 'Elige una fecha desde hoy, posterior a la última publicación.',
  rulebook_empty: 'Agrega al menos una regla antes de publicar.',
  rulebook_title: 'El título debe tener entre 3 y 120 caracteres.',
  rulebook_body: 'La explicación debe tener entre 5 y 4000 caracteres.',
  rulebook_group: 'Elige un grupo de la lista.',
  rulebook_position: 'Elige una posición válida para la regla.',
}

export class AppError extends Error {
  constructor(
    public code: RpcErrorCode | 'network' | 'unknown',
    message?: string,
  ) {
    super(
      message ?? (code in MESSAGES ? MESSAGES[code as RpcErrorCode] : 'Ocurrió un error. Intenta de nuevo.'),
    )
  }
}

/** Las RPC lanzan `raise exception '<code>'` con errcode P0001; PostgREST lo devuelve en `message`. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err
  const e = err as { message?: string; code?: string; status?: number; details?: string } | null
  const msg = e?.message ?? ''
  if (msg === 'invalid_input' && e?.details && RULEBOOK_DETAILS[e.details])
    return new AppError('invalid_input', RULEBOOK_DETAILS[e.details])
  if (msg === 'invalid_input' && e?.details && FREELANCER_ERRORS[e.details]) return new AppError('invalid_input', FREELANCER_ERRORS[e.details])
  if (msg in MESSAGES) return new AppError(msg as RpcErrorCode)
  if (e?.code === '42501') return new AppError('forbidden')
  if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || e?.status === 0)
    return new AppError('network')
  return new AppError('unknown')
}

export function isTransient(err: AppError): boolean {
  return err.code === 'network' || err.code === 'rate_limited' || err.code === 'unknown'
}
