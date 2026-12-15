export type TransferReason = 'vacation' | 'day_off' | 'retired'
export const TRANSFER_REASON_LABEL: Record<TransferReason, string> = {
  vacation: 'Vacaciones', day_off: 'Libre', retired: 'Retirado',
}
export const UNCONTACTED_LIMIT = 5

export function suggestTransferQuotas<T extends string>(total: number, recipients: { id: T; load: number }[]): Record<T, number> {
  const quotas = Object.fromEntries(recipients.map(({ id }) => [id, 0])) as Record<T, number>
  for (let i = 0; i < total && recipients.length; i++) {
    const next = recipients.reduce((best, person) =>
      person.load + quotas[person.id] < best.load + quotas[best.id] ? person : best)
    quotas[next.id]++
  }
  return quotas
}

export function transferReady(total: number, quotas: Record<string, number>, reason: TransferReason | null): boolean {
  return reason !== null && total > 0 && Object.values(quotas).every((n) => Number.isInteger(n) && n >= 0) &&
    Object.values(quotas).reduce((sum, n) => sum + n, 0) === total
}

export function uncontactedLabel(days: number | null): string | null {
  return days !== null && days > UNCONTACTED_LIMIT ? `Sin contactar · ${days} días` : null
}

export function assignBlockMessage(detail: string | null): string | null {
  if (detail === 'too_soon') return 'Algunos clientes todavía están dentro de los 5 días de su responsable. Se pueden reasignar cuando aparezcan en «Sin contactar +5 días».'
  if (detail === 'in_followup') return 'Algunos clientes ya están en seguimiento con su responsable. Para moverlos usa «Traspasar clientes» desde Actividad.'
  return null
}
