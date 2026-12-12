import { shiftCallsLabel } from './activity'

/** Desglose por turno bajo el total de llamadas, compartido por ambas tablas. */
export function ShiftCallsLine({ morning, afternoon }: { morning: number; afternoon: number }) {
  const label = shiftCallsLabel(morning, afternoon)
  if (label === null) return null
  return (
    <span className="block whitespace-nowrap text-[11px] font-medium text-ink/45" aria-label={`${morning} de mañana, ${afternoon} de tarde`}>
      {label}
    </span>
  )
}
