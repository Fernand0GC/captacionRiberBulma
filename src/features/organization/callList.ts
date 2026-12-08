import type { Assignment, Catalog } from './api'
import { compliance, same, type Id } from './logic'

export function usesCallList(cat: Pick<Catalog, 'channels' | 'subchannels'> | undefined, channelId: Id, subchannelId?: Id): boolean {
  const sub = cat?.subchannels.find((s) => same(s.id, subchannelId))
  return sub ? sub.uses_call_list ?? false : cat?.channels.find((c) => same(c.id, channelId))?.uses_call_list ?? false
}

const valid = (n: number, min = 0) => Number.isInteger(n) && n >= min && n <= 9999

export function callGoalError(list: number | null, goal: number | null): string | null {
  if (list === null || !valid(list, 1)) return 'Escribe cuántos clientes tiene la lista.'
  if (goal === null) return 'Escribe las llamadas efectivas requeridas.'
  if (!valid(goal)) return 'Las llamadas efectivas requeridas tienen que ser un número entero entre 0 y 9999.'
  return goal > list ? 'Las llamadas efectivas requeridas no pueden superar los clientes de la lista.' : null
}

export function callResultError(list: number | null, made: number | null, effective: number | null): string | null {
  if ((made === null) !== (effective === null)) return 'Escribe las llamadas hechas y las efectivas.'
  if (made === null || effective === null) return null
  if (!valid(made) || !valid(effective)) return 'Las llamadas tienen que ser números enteros entre 0 y 9999.'
  if (list !== null && made > list) return 'Las llamadas hechas no pueden superar los clientes de la lista.'
  return effective > made ? 'Las llamadas efectivas no pueden superar las llamadas hechas.' : null
}

type CallTask = Pick<Assignment, 'call_list' | 'calls_made'>
export function isCallTask(a: CallTask): boolean {
  return a.call_list != null || a.calls_made != null
}

export function callText(a: Pick<Assignment, 'call_list' | 'goal'>): string | null {
  if (a.call_list == null) return null
  return `Lista ${a.call_list}${a.goal === null ? '' : ` · Efect. ${a.goal}`}`
}

export function callScore(a: CallTask & Pick<Assignment, 'goal' | 'result'>): { effective: string; made: string } | null {
  if (a.result === null && a.calls_made == null) return null
  const pct = compliance(a.goal, a.result)
  return {
    effective: `Efectivas ${a.result ?? '—'}${a.goal === null ? '' : ` de ${a.goal}`}${pct === null ? '' : ` · ${pct}%`}`,
    made: `Hechas ${a.calls_made ?? '—'}${a.call_list == null ? '' : ` de ${a.call_list}`}`,
  }
}
