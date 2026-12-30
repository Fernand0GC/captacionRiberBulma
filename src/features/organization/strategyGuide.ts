export type GuideSource = {
  uses_call_list?: boolean
  uses_goal: boolean
  uses_share_goal: boolean
  instructions?: string | null
  list_per_hour?: number | null
  goal_per_hour?: number | null
  goal_fixed?: number | null
  share_per_hour?: number | null
  share_fixed?: number | null
}

export function guideMinutes(start: string, end: string) {
  const minutes = (s: string) =>
    /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(s)
      ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
      : NaN
  const duration = minutes(end) - minutes(start)
  return duration > 0 ? duration : null
}

export function splitMinutes(minutes: number | null, sources: GuideSource[]) {
  const hourly = (s: GuideSource) =>
    (s.uses_call_list && s.list_per_hour) ||
    (s.uses_goal && s.goal_per_hour) ||
    (s.uses_share_goal && s.share_per_hour)
  const count = sources.filter(hourly).length
  return sources.map((s) => (minutes && hourly(s) ? minutes / count : minutes))
}

type BatchTask = {
  id: string
  batch_id: string | null
  strategy_id: number
  channel_id: number
  subchannel_id: number | null
}
type ActiveItem = { id: number; active: boolean }

export function editMinutes(
  minutes: number | null,
  current: GuideSource,
  task: Pick<BatchTask, 'id' | 'batch_id'> | undefined,
  sameDay: BatchTask[],
  catalog?: {
    strategies: ActiveItem[]
    channels: ActiveItem[]
    subchannels: (ActiveItem & GuideSource)[]
  },
) {
  if (!task?.batch_id || !catalog) return minutes
  const sources = [current]
  for (const other of sameDay) {
    if (other.id === task.id || other.batch_id !== task.batch_id) continue
    const sub = catalog.subchannels.find((s) => s.id === other.subchannel_id)
    if (
      sub?.active &&
      catalog.channels.some((c) => c.id === other.channel_id && c.active) &&
      catalog.strategies.some((s) => s.id === other.strategy_id && s.active)
    )
      sources.push(sub)
  }
  return splitMinutes(minutes, sources)[0] ?? null
}

function instructions(s: GuideSource, list: string) {
  return s.instructions?.replaceAll('[lista]', list).replace(/ {2,}/g, ' ').trim() || null
}

export function guideValues(s: GuideSource, minutes: number | null, manualList?: string) {
  function hourly(rate?: number | null, list = false) {
    if (!minutes || minutes <= 0 || !rate) return null
    const n = (rate * minutes) / 60
    return Math.min(9999, Math.max(1, list ? Math.ceil(n - 1e-9) : Math.round(n + 1e-9)))
  }
  const call_list =
    manualList !== undefined
      ? Number(manualList) || null
      : s.uses_call_list
        ? hourly(s.list_per_hour, true)
        : null
  const goal = s.uses_goal ? (s.goal_fixed ?? hourly(s.goal_per_hour)) : null
  return {
    call_list,
    goal: goal && call_list ? Math.min(goal, call_list) : goal,
    share_goal: s.uses_share_goal ? (s.share_fixed ?? hourly(s.share_per_hour)) : null,
    notes: instructions(s, String(call_list ?? '')),
  }
}

export type GuideField = keyof ReturnType<typeof guideValues>
export type Draft = { values: Record<GuideField, string>; auto: GuideField[]; manual: GuideField[] }
export function emptyDraft(): Draft {
  return { values: { call_list: '', goal: '', share_goal: '', notes: '' }, auto: [], manual: [] }
}

export function applyGuide(d: Draft, s: GuideSource | undefined, minutes: number | null): Draft {
  if (!s) {
    const cleared = emptyDraft()
    for (const key of d.manual) cleared.values[key] = d.values[key]
    return { ...cleared, manual: d.manual }
  }
  const suggested = guideValues(s, minutes, d.manual.includes('call_list') ? d.values.call_list : undefined)
  const values = { ...d.values }
  const auto: GuideField[] = []
  for (const key of Object.keys(suggested) as GuideField[]) {
    if (d.manual.includes(key)) continue
    values[key] = String(suggested[key] ?? '')
    if (values[key]) auto.push(key)
  }
  return { values, auto, manual: d.manual }
}

export function editField(d: Draft, key: GuideField, value: string, s?: GuideSource): Draft {
  const auto = d.auto.filter((k) => k !== key)
  const values = { ...d.values, [key]: value }
  if (key === 'call_list' && s?.instructions && auto.includes('notes'))
    values.notes = instructions(s, value) ?? ''
  return { values, auto, manual: [...new Set([...d.manual, key])] }
}

export const resetDraft = (s: GuideSource, minutes: number | null) => applyGuide(emptyDraft(), s, minutes)

export function guideIssue(items: { name: string; notes: string; placeRequired: boolean }[], place: string) {
  const index = items.findIndex((i) => !i.notes.trim())
  if (index >= 0)
    return { index, field: 'notes', message: `Escribe las indicaciones de «${items[index]?.name}».` }
  const required = items.findIndex((i) => i.placeRequired)
  if (required >= 0 && !place.trim())
    return { index: required, field: 'place', message: 'Escribe el lugar: barrio y calles.' }
  return null
}
