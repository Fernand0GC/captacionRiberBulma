export type ReassignReason = 'retired' | 'day_off' | 'vacation' | 'other'

export const REASSIGN_REASON_LABEL: Record<ReassignReason, string> = {
  retired: 'Retirado', day_off: 'Libre', vacation: 'Vacaciones', other: 'Otro',
}

export const reassignNeedsReason = (rows: { assigned_to: string | null }[], to: string): boolean =>
  rows.some((row) => row.assigned_to !== null && row.assigned_to !== to)

export const reassignMissing = (needsReason: boolean, reason: ReassignReason | null, note: string): boolean =>
  needsReason && (!reason || (reason === 'other' && !note.trim()))
