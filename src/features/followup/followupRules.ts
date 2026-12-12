export type ContactResult =
  | 'no_answer'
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
}

export function followupMissing(draft: FollowupDraft): boolean {
  const { result, rejectReason, note, visit, callback, productId } = draft
  return (
    !result ||
    (result === 'visit_store' && !visit) ||
    (result === 'call_later' && !callback) ||
    (result === 'sold' && productId === null) ||
    (result === 'rejected' && (!rejectReason || (rejectReason === 'other' && !note.trim())))
  )
}
