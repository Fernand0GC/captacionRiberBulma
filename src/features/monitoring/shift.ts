import { DEFAULT_SHIFT_CUTOFF } from '@/lib/dates'

export type ShiftFilter = 'morning' | 'afternoon'

export function shiftFromParam(v: unknown): ShiftFilter | undefined {
  return v === 'manana' ? 'morning' : v === 'tarde' ? 'afternoon' : undefined
}

export function shiftParam(s: ShiftFilter | undefined): 'manana' | 'tarde' | undefined {
  return s === 'morning' ? 'manana' : s === 'afternoon' ? 'tarde' : undefined
}

export function shiftFilterLabel(s: ShiftFilter | undefined): string {
  return s === 'morning' ? 'Mañana' : s === 'afternoon' ? 'Tarde' : 'Todo el día'
}

export const SHIFT_FILTER_OPTIONS: { value: ShiftFilter | undefined; label: string; hint?: string }[] = [
  { value: undefined, label: 'Todo el día' },
  { value: 'morning', label: 'Mañana', hint: `hasta ${DEFAULT_SHIFT_CUTOFF}` },
  { value: 'afternoon', label: 'Tarde', hint: `desde ${DEFAULT_SHIFT_CUTOFF}` },
]
