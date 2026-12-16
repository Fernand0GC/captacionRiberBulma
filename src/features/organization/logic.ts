import { BUSINESS_TZ, laPazDate, shiftFor } from '@/lib/dates'
import type { Assignment, Catalog, Shift, Subchannel } from './api'

// Lógica pura de la organización: sin React ni red, para probarla con Vitest.

/** spec 032, obs. 8: explica los resultados pendientes con fecha y cantidad si el detalle es válido. */
export function resultsPendingMessage(detail: string): string {
  const fallback = 'Faltan resultados del último día trabajado. Cárgalos antes de planificar un día nuevo.'
  const match = /^(\d{4}-\d{2}-\d{2})\|([1-9]\d*)$/.exec(detail)
  if (!match) return fallback
  const date = match[1]!
  const count = Number(match[2])
  const parsed = new Date(`${date}T00:00:00Z`)
  if (
    !Number.isSafeInteger(count) ||
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date ||
    date.startsWith('0000-')
  )
    return fallback
  return `Faltan resultados del ${date.slice(8, 10)}/${date.slice(5, 7)} (${count} ${count === 1 ? 'asignación' : 'asignaciones'}). Cárgalos antes de planificar un día nuevo.`
}

/** Horario sugerido del subcanal para el turno, o null si no tiene (FR-011). */
export function suggestedTimes(
  sub: Subchannel | undefined,
  shift: Shift,
): { start: string; end: string } | null {
  if (!sub) return null
  const start = shift === 'morning' ? sub.morning_start : sub.afternoon_start
  const end = shift === 'morning' ? sub.morning_end : sub.afternoon_end
  return start && end ? { start: start.slice(0, 5), end: end.slice(0, 5) } : null
}

type Slot = Pick<Assignment, 'id' | 'profile_id' | 'work_date' | 'start_time' | 'end_time'>

/**
 * Otras asignaciones de la misma persona ese día con horario que se cruza (FR-015). Sin horario completo no se
 * puede saber si se cruzan, así que no cuentan. Que una termine justo cuando empieza la otra no es cruce.
 */
export function overlaps<T extends Slot>(candidate: Slot, others: T[]): T[] {
  const { start_time: s, end_time: e } = candidate
  if (!s || !e) return []
  return others.filter(
    (o) =>
      o.id !== candidate.id &&
      o.profile_id === candidate.profile_id &&
      o.work_date === candidate.work_date &&
      !!o.start_time &&
      !!o.end_time &&
      o.start_time < e &&
      s < o.end_time,
  )
}

type Placed = Pick<Assignment, 'shift' | 'start_time' | 'end_time' | 'channel_id' | 'subchannel_id'>

/**
 * Asignación «igual» (spec 007, research R2): misma persona y día (lo da `overlaps`) y además mismo turno, horario,
 * canal y subcanal. Es la misma regla con la que la copia de días salta las que ya existen.
 */
export function sameSlot(a: Placed, b: Placed): boolean {
  return (
    a.shift === b.shift &&
    (a.start_time ?? '') === (b.start_time ?? '') &&
    (a.end_time ?? '') === (b.end_time ?? '') &&
    a.channel_id === b.channel_id &&
    (a.subchannel_id ?? null) === (b.subchannel_id ?? null)
  )
}

/** «Llamadas a clientes de pedidos (tarde, 16:20–19:00)»: para encontrar la otra asignación del aviso de cruce (FR-008). */
export function clashLabel(
  o: Pick<Assignment, 'channel' | 'subchannel' | 'shift' | 'start_time' | 'end_time'>,
): string {
  return `${o.subchannel ?? o.channel} (${o.shift === 'morning' ? 'mañana' : 'tarde'}, ${o.start_time?.slice(0, 5) ?? ''}–${o.end_time?.slice(0, 5) ?? ''})`
}

/** Columnas por las que se filtra (FR-022). La fecha se filtra con el rango. */
export type FilterKey = 'lead' | 'branch' | 'shift' | 'person' | 'strategy' | 'channel' | 'subchannel'
export type Filters = Partial<Record<FilterKey, string>>

/** Valor de la fila para un filtro; vacío se muestra como «(sin dato)». */
export const NONE = '(sin dato)'
export function valueOf(r: Assignment, k: FilterKey): string {
  const v = r[k]
  return v === null || v === '' ? NONE : String(v)
}

export function applyFilters(rows: Assignment[], f: Filters): Assignment[] {
  const active = (Object.entries(f) as [FilterKey, string | undefined][]).filter(([, v]) => !!v)
  return active.length ? rows.filter((r) => active.every(([k, v]) => valueOf(r, k) === v)) : rows
}

/** Valores presentes en las filas para cada filtro, ordenados. */
export function filterOptions(rows: Assignment[], k: FilterKey): string[] {
  return [...new Set(rows.map((r) => valueOf(r, k)))].sort((a, b) => a.localeCompare(b, 'es'))
}

export type Totals = {
  goal: number
  result: number
  shareGoal: number
  shareResult: number
  count: number
  withResult: number
}

/**
 * Totales de las filas visibles, con captación y compartidas por separado (FR-008 de la 004). Sin resultado no suma
 * ni cuenta como 0. withResult = filas con algún resultado (captación o compartidas).
 */
export function totals(rows: Assignment[]): Totals {
  return rows.reduce<Totals>(
    (t, r) => ({
      goal: t.goal + (r.goal ?? 0),
      result: t.result + (r.result ?? 0),
      shareGoal: t.shareGoal + (r.share_goal ?? 0),
      shareResult: t.shareResult + (r.share_result ?? 0),
      count: t.count + 1,
      withResult: t.withResult + (r.result === null && r.share_result === null ? 0 : 1),
    }),
    { goal: 0, result: 0, shareGoal: 0, shareResult: 0, count: 0, withResult: 0 },
  )
}

/** Cumplimiento en % (resultado ÷ meta), o null si falta alguno o la meta es 0 (FR-019). */
export function compliance(goal: number | null, result: number | null): number | null {
  if (goal === null || result === null || goal === 0) return null
  return Math.round((result / goal) * 100)
}

export type Id = number | string | null | undefined
export const same = (a: number, b: Id) => b !== null && b !== undefined && b !== '' && String(a) === String(b)

/** Metas que usa una asignación (spec 004, FR-002). */
export type GoalFlags = { goal: boolean; share: boolean }

/**
 * Marca efectiva de metas: la del subcanal si hay subcanal; si no, la del canal. Sin canal elegido se pide solo la
 * de captación (como antes de la 004). La base aplica la misma regla al guardar.
 */
export function goalFlags(
  cat: Pick<Catalog, 'channels' | 'subchannels'> | undefined,
  channelId: Id,
  subchannelId?: Id,
): GoalFlags {
  const sub = cat?.subchannels.find((x) => same(x.id, subchannelId))
  if (sub) return { goal: sub.uses_goal, share: sub.uses_share_goal }
  const c = cat?.channels.find((x) => same(x.id, channelId))
  return { goal: c?.uses_goal ?? true, share: c?.uses_share_goal ?? false }
}

/**
 * Qué campos opcionales pide el formulario según el catálogo. Sin estrategia elegida se muestra la ubicación
 * (no se esconde nada antes de saber); las metas siguen la marca efectiva (goalFlags).
 */
export function formFields(
  cat:
    | (Pick<Catalog, 'channels' | 'subchannels'> & { strategies: { id: number; uses_place: boolean }[] })
    | undefined,
  strategyId: string,
  channelId: string,
  subchannelId?: string,
): { place: boolean } & GoalFlags {
  const s = cat?.strategies.find((x) => String(x.id) === strategyId)
  return { place: s?.uses_place ?? true, ...goalFlags(cat, channelId, subchannelId) }
}

/**
 * Valida una meta escrita en el formulario. Vacía: falta (mensaje) o, si es opcional, null (spec 007: la de
 * compartidas). Devuelve el número, null o un mensaje de error.
 */
export function parseGoal(raw: string, label: string, optional = false): number | null | string {
  if (raw.trim() === '') return optional ? null : `Escribe la ${label}.`
  const n = Number(raw)
  return Number.isInteger(n) && n >= 0 && n <= 9999
    ? n
    : `La ${label} tiene que ser un número entero entre 0 y 9999.`
}

/** Días entre dos fechas ISO (inclusive el primero: mismo día = 0). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Subcanales activos del canal (spec 008): si hay alguno, la asignación tiene que tener subcanal (FR-001). */
function activeSubchannels(cat: Pick<Catalog, 'subchannels'> | undefined, channelId: Id): Subchannel[] {
  return (cat?.subchannels ?? []).filter((s) => s.active && same(s.channel_id, channelId))
}

/** El canal tiene al menos un subcanal activo: hay que elegir subcanal (spec 008, FR-001). La base aplica lo mismo. */
export function hasSubchannels(cat: Pick<Catalog, 'subchannels'> | undefined, channelId: Id): boolean {
  return activeSubchannels(cat, channelId).length > 0
}

/** Id del subcanal si el canal tiene exactamente uno activo, para marcarlo solo (spec 008, FR-002); si no, null. */
export function onlySubchannel(cat: Pick<Catalog, 'subchannels'> | undefined, channelId: Id): number | null {
  const subs = activeSubchannels(cat, channelId)
  return subs.length === 1 ? subs[0]!.id : null
}

/** El canal pide «Volanteras que van» (spec 006, FR-008). */
export function usesFlyers(cat: Pick<Catalog, 'channels'> | undefined, channelId: Id): boolean {
  return cat?.channels.find((x) => same(x.id, channelId))?.uses_flyers ?? false
}

type PersonRow = Pick<Assignment, 'work_date' | 'branch_id' | 'profile_id'>

/** Grupo de filas de una misma persona en un día y sucursal (spec 006, FR-003). */
export type PersonGroup<T extends PersonRow> = { key: string; rows: T[] }

/**
 * Agrupa por persona respetando el orden de llegada (la base ya ordena por fecha, sucursal, persona y hora). Si una
 * persona aparece separada (p. ej. tras filtrar), sus filas se juntan en el primer grupo donde apareció.
 */
export function groupByPerson<T extends PersonRow>(rows: T[]): PersonGroup<T>[] {
  const groups = new Map<string, PersonGroup<T>>()
  for (const r of rows) {
    const key = `${r.work_date}|${r.branch_id}|${r.profile_id}`
    const g = groups.get(key)
    if (g) g.rows.push(r)
    else groups.set(key, { key, rows: [r] })
  }
  return [...groups.values()]
}

/** Personas de una sucursal, con sus filas; cada línea junta los subcanales de una tarea (spec 051). */
export type PersonBlock<T> = { key: string; person: string; work_date: string; count: number; lines: T[][] }
export type BranchBlock<T> = {
  key: string
  branch_id: number
  branch: string
  lead: string | null
  people: PersonBlock<T>[]
}

/** Spec 051: la identidad de una tarea no depende del catálogo ni de la carga. */
export type TaskSlot = Pick<
  Assignment,
  'id' | 'branch_id' | 'profile_id' | 'work_date' | 'shift' | 'start_time' | 'end_time'
>

export function taskKey(r: Omit<TaskSlot, 'id'>): string {
  return [
    r.branch_id,
    r.work_date,
    r.profile_id,
    r.shift,
    r.start_time?.slice(0, 5) ?? '',
    r.end_time?.slice(0, 5) ?? '',
  ].join('|')
}

function taskOverlap(a: Omit<TaskSlot, 'id'>, b: TaskSlot): boolean {
  return (
    a.branch_id === b.branch_id &&
    a.work_date === b.work_date &&
    a.profile_id === b.profile_id &&
    !!a.start_time &&
    !!a.end_time &&
    !!b.start_time &&
    !!b.end_time &&
    a.start_time.slice(0, 5) < b.end_time.slice(0, 5) &&
    a.end_time.slice(0, 5) > b.start_time.slice(0, 5)
  )
}

export function placement<T extends TaskSlot>(
  candidate: Omit<TaskSlot, 'id'>,
  others: T[],
  exclude: string[] = [],
): { kind: 'free' } | { kind: 'join'; task: T[] } | { kind: 'clash'; with: T[] } {
  if (!candidate.start_time || !candidate.end_time) return { kind: 'free' }
  const available = others.filter((r) => !exclude.includes(r.id))
  const task = available.filter((r) => taskKey(r) === taskKey(candidate))
  if (task.length) return { kind: 'join', task }
  const clashes = available.filter((r) => taskOverlap(candidate, r))
  return clashes.length ? { kind: 'clash', with: clashes } : { kind: 'free' }
}

export function crossingKeys<T extends TaskSlot>(rows: T[]): Set<string> {
  const tasks = [...new Map(rows.map((r) => [taskKey(r), r])).values()]
  const keys = new Set<string>()
  for (let i = 0; i < tasks.length; i++) {
    for (let j = i + 1; j < tasks.length; j++) {
      if (taskOverlap(tasks[i]!, tasks[j]!)) {
        keys.add(taskKey(tasks[i]!))
        keys.add(taskKey(tasks[j]!))
      }
    }
  }
  return keys
}

type CompactRow = PersonRow &
  Pick<Assignment, 'branch' | 'person' | 'lead' | 'batch_id' | 'shift' | 'start_time' | 'end_time'>

/** Spec 051: sucursal → persona → tareas por horario; filas sin horario quedan solas al final. */
export function groupRows<T extends CompactRow & { id: string }>(rows: T[]): BranchBlock<T>[] {
  const branches = new Map<number, BranchBlock<T>>()
  for (const g of groupByPerson(rows)) {
    const first = g.rows[0]!
    let b = branches.get(first.branch_id)
    if (!b) {
      b = {
        key: String(first.branch_id),
        branch_id: first.branch_id,
        branch: first.branch,
        lead: null,
        people: [],
      }
      branches.set(first.branch_id, b)
    }
    b.lead ??= g.rows.find((r) => r.lead)?.lead ?? null
    const lines = new Map<string, T[]>()
    for (const r of g.rows) {
      const k = r.start_time && r.end_time ? taskKey(r) : r.id
      const line = lines.get(k)
      if (line) line.push(r)
      else lines.set(k, [r])
    }
    b.people.push({
      key: g.key,
      person: first.person,
      work_date: first.work_date,
      count: g.rows.length,
      lines: [...lines.values()].sort((a, b) => {
        const time = (r: T) =>
          r.start_time && r.end_time ? `${r.start_time.slice(0, 5)}|${r.end_time.slice(0, 5)}` : '~'
        return time(a[0]!).localeCompare(time(b[0]!))
      }),
    })
  }
  return [...branches.values()]
}

/**
 * Filtro Turno al abrir (spec 007, FR-010): el día de hoy, desde las 13:00 de La Paz y si hay asignaciones de la
 * tarde, «Tarde»; en otro caso, sin filtro.
 */
export function defaultShiftFilter(
  from: string,
  to: string,
  now: Date,
  rows: Pick<Assignment, 'shift'>[],
): Shift | undefined {
  const today = laPazDate(now)
  return from === today &&
    to === today &&
    shiftFor(now) === 'afternoon' &&
    rows.some((r) => r.shift === 'afternoon')
    ? 'afternoon'
    : undefined
}

/** «Capt 10 · Comp 30», o null si no tiene metas (spec 007, FR-014). */
export function goalsText(r: Pick<Assignment, 'goal' | 'share_goal'>): string | null {
  const parts = [r.goal !== null && `Capt ${r.goal}`, r.share_goal !== null && `Comp ${r.share_goal}`].filter(
    Boolean,
  )
  return parts.length ? parts.join(' · ') : null
}

/** «15 · verificadas 12» o null si no hay verificación (spec 006, FR-014). */
export function verifiedText(r: Pick<Assignment, 'share_verified'>): string | null {
  return r.share_verified === null ? null : `verificadas ${r.share_verified}`
}

/** spec 035: el canal pide «Freelancers que van». */
export function usesFreelancers(cat: Pick<Catalog, 'channels'> | undefined, channelId: Id): boolean {
  return cat?.channels.find((x) => same(x.id, channelId))?.uses_freelancers ?? false
}

/** spec 040: las tareas por cumplimiento solo piden números si ya tienen resultados guardados. */
export function resultFields(a: {
  goal_na?: boolean
  share_goal_na?: boolean
  uses_goal: boolean
  uses_share_goal: boolean
  goal: number | null
  share_goal: number | null
  result: number | null
  share_result: number | null
}): { done: boolean; capture: boolean; share: boolean } {
  return {
    done:
      (!a.uses_goal || !!a.goal_na) &&
      (!a.uses_share_goal || !!a.share_goal_na) &&
      a.goal === null &&
      a.share_goal === null,
    capture: a.uses_goal || a.goal !== null || a.result !== null,
    share: a.uses_share_goal || a.share_goal !== null || a.share_result !== null,
  }
}

/** spec 039: los números tienen prioridad sobre la marca de tarea hecha. */
export function resultState(a: {
  result: number | null
  share_result: number | null
  done: boolean | null
}): 'score' | 'done' | 'not_done' | 'pending' {
  if (a.result !== null || a.share_result !== null) return 'score'
  if (a.done === true) return 'done'
  if (a.done === false) return 'not_done'
  return 'pending'
}

export type ExecutionStatus = 'done' | 'not_done' | 'pending'
export type SummaryCounts = { done: number; notDone: number; pending: number; rate: number | null }
export type StrategySummaryRow = SummaryCounts & {
  strategy: string
  channels: (SummaryCounts & { channel: string })[]
}

/** Spec 047: un día pasado sin registro cuenta como no realizado. */
export function executionStatus(a: Assignment, today: string): ExecutionStatus {
  const state = resultState(a)
  if (state === 'score' || state === 'done') return 'done'
  return state === 'not_done' || a.work_date < today ? 'not_done' : 'pending'
}

export function strategySummary(
  rows: Assignment[],
  today: string,
): { rows: StrategySummaryRow[]; total: SummaryCounts } {
  const empty = (): SummaryCounts => ({ done: 0, notDone: 0, pending: 0, rate: null })
  const total = empty()
  const strategies = new Map<string, StrategySummaryRow>()
  const increment = (counts: SummaryCounts, status: ExecutionStatus) => {
    counts[status === 'not_done' ? 'notDone' : status]++
    const completed = counts.done + counts.notDone
    counts.rate = completed ? Math.round((counts.done / completed) * 100) : null
  }
  for (const row of rows) {
    let strategy = strategies.get(row.strategy)
    if (!strategy) {
      strategy = { ...empty(), strategy: row.strategy, channels: [] }
      strategies.set(row.strategy, strategy)
    }
    let channel = strategy.channels.find((c) => c.channel === row.channel)
    if (!channel) {
      channel = { ...empty(), channel: row.channel }
      strategy.channels.push(channel)
    }
    const status = executionStatus(row, today)
    for (const counts of [total, strategy, channel]) increment(counts, status)
  }
  const summary = [...strategies.values()].sort((a, b) => a.strategy.localeCompare(b.strategy, 'es'))
  for (const row of summary) row.channels.sort((a, b) => a.channel.localeCompare(b.channel, 'es'))
  return { rows: summary, total }
}

export function rateText(rate: number | null): string {
  return rate === null ? '—' : `${rate} %`
}

/** spec 039: solo se identifica a otra persona cuando se conoce su nombre. */
export function registeredBy(a: {
  profile_id: string
  result_by: string | null
  result_by_name: string | null
}): string | null {
  return a.result_by && a.result_by !== a.profile_id && a.result_by_name
    ? `Registrado por ${a.result_by_name}`
    : null
}

type ResultSchedule = Pick<Assignment, 'work_date' | 'start_time' | 'end_time' | 'result_at'>

export const RESULT_GRACE_MINUTES = 30
const resultClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TZ,
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
})

function localResultTime(resultAt: string | null) {
  if (!resultAt) return null
  const date = new Date(resultAt)
  if (!Number.isFinite(date.getTime())) return null
  return { day: laPazDate(date), clock: resultClock.format(date) }
}

function clockMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':', 2).map(Number)
  return hours * 60 + minutes
}

export function resultTiming(a: ResultSchedule): { when: string; late: boolean } | null {
  const local = localResultTime(a.result_at)
  if (!local) return null
  const time = local.clock
  if (local.day !== a.work_date) {
    return { when: `${local.day.slice(8, 10)}/${local.day.slice(5, 7)} ${time}`, late: true }
  }
  const minutes = clockMinutes(time)
  const late =
    (a.start_time !== null && minutes < clockMinutes(a.start_time)) ||
    (a.end_time !== null && minutes > clockMinutes(a.end_time) + RESULT_GRACE_MINUTES)
  return { when: time, late }
}

export function formatResultDateTime(resultAt: string | null): string | null {
  const local = localResultTime(resultAt)
  return local ? `${local.day.split('-').reverse().join('/')} ${local.clock}` : null
}

export function registeredLine(
  a: ResultSchedule & Pick<Assignment, 'profile_id' | 'result_by' | 'result_by_name'>,
): { text: string; late: boolean } | null {
  const by = registeredBy(a)
  const timing = resultTiming(a)
  if (!timing) return by ? { text: by, late: false } : null
  const text = by ? `${by} · ${timing.when}` : `Registrado ${timing.when}`
  return { text: timing.late ? `${text} · fuera de horario` : text, late: timing.late }
}

/** Comentario del resultado, con autor solo cuando es otra persona. */
export function resultComment(
  a: Pick<Assignment, 'profile_id' | 'result_notes' | 'result_notes_by' | 'result_notes_by_name'>,
): string | null {
  if (!a.result_notes) return null
  const text = `“${a.result_notes}”`
  return a.result_notes_by && a.result_notes_by !== a.profile_id && a.result_notes_by_name
    ? `${text} — ${a.result_notes_by_name}`
    : text
}
