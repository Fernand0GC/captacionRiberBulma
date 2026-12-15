export type ContactResult =
  | 'no_answer'
  | 'awaiting_reply'
  | 'looking_product'
  | 'visit_store'
  | 'call_later'
  | 'very_interested'
  | 'sold'
  | 'not_interested'
  | 'wrong_number'
  | 'rejected'
export type ContactMethod = 'call' | 'whatsapp_call' | 'message' | 'store'

export const RESULT_LABEL: Record<ContactResult, string> = {
  no_answer: 'No contestó',
  awaiting_reply: 'Esperando respuesta',
  looking_product: 'Busca un producto',
  visit_store: 'Visitará la tienda',
  call_later: 'Volver a contactar',
  very_interested: 'Muy interesado',
  sold: 'Compró',
  not_interested: 'No le interesa',
  wrong_number: 'Número equivocado',
  rejected: 'Rechazado',
}

export const METHOD_LABEL: Record<ContactMethod, string> = {
  call: 'Llamada',
  whatsapp_call: 'Llamada WhatsApp',
  message: 'Mensaje',
  store: 'En tienda',
}

export type RejectReason = 'debtor' | 'other'
export type CoverReason = 'retired' | 'day_off' | 'vacation'
export const COVER_REASON_LABEL: Record<CoverReason, string> = { retired: 'Retirado', day_off: 'Libre', vacation: 'Vacaciones' }

export function resultsForMethod(method: ContactMethod): ContactResult[] {
  const common: ContactResult[] = ['looking_product', 'visit_store', 'call_later', 'very_interested', 'sold', 'not_interested', 'wrong_number', 'rejected']
  return method === 'message' ? ['awaiting_reply', ...common] : method === 'store' ? common : ['no_answer', ...common]
}

export const needsCoverReason = (row: { assigned_to: string | null }, userId: string): boolean =>
  row.assigned_to !== null && row.assigned_to !== userId

export const strikeHint = (attempts: number, strikeToday: boolean): string =>
  strikeToday ? 'hoy ya contó · no suma' : `quedan ${Math.max(0, 3 - attempts)} de 3`

export const REJECT_REASON_LABEL: Record<RejectReason, string> = {
  debtor: 'Cliente moroso',
  other: 'Otro',
}

export function contactResultLabel(result: ContactResult, rejectReason?: RejectReason | null): string {
  return result === 'rejected' && rejectReason
    ? `${RESULT_LABEL[result]} · ${REJECT_REASON_LABEL[rejectReason]}`
    : RESULT_LABEL[result]
}

export type FollowupDraft = {
  result: ContactResult | null
  rejectReason: RejectReason | null
  note: string
  visit: string
  callback: string
  productId: number | null
  coverReason?: CoverReason | null
}

export function followupMissing(draft: FollowupDraft, opts?: { needsCover?: boolean }): boolean {
  const { result, rejectReason, note, visit, callback, productId } = draft
  return (
    !result ||
    (opts?.needsCover === true && !draft.coverReason) ||
    (result === 'visit_store' && !visit) ||
    (result === 'call_later' && !callback) ||
    (result === 'sold' && productId === null) ||
    (result === 'rejected' && (!rejectReason || (rejectReason === 'other' && !note.trim())))
  )
}
