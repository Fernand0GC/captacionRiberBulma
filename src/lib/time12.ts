export type Half = 'am' | 'pm'

export function to12(value: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null
  const hour = Number(value.slice(0, 2))
  const minute = Number(value.slice(3, 5))
  return { hour: hour % 12 || 12, minute, half: hour < 12 ? ('am' as const) : ('pm' as const) }
}

export function to24(hour: number | null, minute: number, half: Half | null): string {
  if (
    hour === null ||
    half === null ||
    !Number.isInteger(hour) ||
    hour < 1 ||
    hour > 12 ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute > 59
  )
    return ''
  return `${String((hour % 12) + (half === 'pm' ? 12 : 0)).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function minuteOptions(minute?: number): number[] {
  const options = [0, 15, 30, 45]
  if (
    minute !== undefined &&
    Number.isInteger(minute) &&
    minute >= 0 &&
    minute < 60 &&
    !options.includes(minute)
  )
    options.push(minute)
  return options.sort((a, b) => a - b)
}

export function spokenTime(value: string): string {
  const parts = to12(value)
  if (!parts) return ''
  const hour = Number(value.slice(0, 2))
  const time = `${parts.hour}${parts.minute ? `:${String(parts.minute).padStart(2, '0')}` : ''}`
  const period =
    hour === 0
      ? 'de la noche'
      : hour < 6
        ? 'de la madrugada'
        : hour < 12
          ? 'de la mañana'
          : hour === 12
            ? 'del mediodía'
            : hour < 19
              ? 'de la tarde'
              : 'de la noche'
  return `${time} ${period}`
}

export function suggestEnd(start: string, end: string): string | null {
  const parts = to12(end)
  if (!to12(start) || !parts || end > start || parts.half === 'pm') return null
  const suggested = to24(parts.hour, parts.minute, 'pm')
  return suggested > start ? suggested : null
}

export function unusualHours(start: string, end: string): boolean {
  return !!((to12(start) && start < '06:00') || (to12(end) && end > '22:00'))
}
