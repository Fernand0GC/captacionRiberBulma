export type Shift = 'morning' | 'afternoon'
export const SHIFT_HOURS = {
  morning: { start: [5, 17], end: [5, 18] },
  afternoon: { start: [12, 23], end: [12, 23] },
} as const
const range = (from: number, to: number, step = 1) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) =>
    String(from + i * step).padStart(2, '0'),
  )

export function hourOptions(shift?: Shift, part: 'start' | 'end' = 'start') {
  const [from, to] = shift ? SHIFT_HOURS[shift][part] : [0, 23]
  return range(from, to)
}

export function splitTime(value: string | null) {
  const match = value?.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/)
  return { hour: match?.[1] ?? '', minute: match?.[2] ?? '' }
}

export function joinTime(hour: string, minute: string) {
  return hour && minute ? `${hour}:${minute}` : ''
}

export function minuteOptions24(current?: string | null) {
  const options = range(0, 55, 5)
  const { minute } = splitTime(current ?? '')
  if (minute && !options.includes(minute)) options.push(minute)
  return options.sort()
}

export function fitsShift(shift: Shift, start: string | null) {
  if (!start) return true
  return hourOptions(shift).includes(splitTime(start).hour)
}

export function shiftTimeIssue(shift: Shift, start: string | null, end: string | null) {
  if (fitsShift(shift, start)) return null
  return `La hora guardada (${start?.slice(0, 5) ?? ''}–${end?.slice(0, 5) ?? ''}) no corresponde al turno ${shift === 'morning' ? 'mañana' : 'tarde'}. Elige la hora correcta.`
}

export function timesForShift(shift: Shift, start: string | null, end: string | null) {
  return fitsShift(shift, start)
    ? { start_time: start?.slice(0, 5) ?? '', end_time: end?.slice(0, 5) ?? '' }
    : { start_time: '', end_time: '' }
}
