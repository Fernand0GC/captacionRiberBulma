import type { Shift } from '@/lib/dates'

export type TaskOption = {
  id: string
  shift: Shift
  org_channel_id: number
  channel: string
  subchannel: string | null
  place: string | null
  start_time: string | null
}

export function pickTask(tasks: TaskOption[], shift: Shift, originChannelId: number | null, map: Record<number, number[]>): {
  mode: 'none' | 'auto' | 'choose'
  options: TaskOption[]
  preselected: string | null
} {
  const current = tasks.filter((t) => t.shift === shift)
  const options = current.length ? current : tasks
  if (!options.length) return { mode: 'none', options, preselected: null }
  if (options.length === 1) return { mode: 'auto', options, preselected: options[0]!.id }
  const channels = originChannelId === null ? [] : map[originChannelId] ?? []
  const matches = options.filter((t) => channels.includes(t.org_channel_id))
  return { mode: 'choose', options, preselected: matches.length === 1 ? matches[0]!.id : null }
}

export function taskLabel(t: TaskOption): string {
  return [t.channel, t.subchannel, t.place].filter(Boolean).join(' · ')
}
