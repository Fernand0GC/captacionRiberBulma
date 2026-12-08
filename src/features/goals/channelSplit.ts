import { SALES_KEYS, type SalesKey, type SalesUnits } from './sales'

export type ChannelOption = { id: number; name: string; active: boolean; uses: number }
export type ChannelSplit = Partial<Record<SalesKey, Record<string, number>>>

export function splitAssigned(split: ChannelSplit, key: SalesKey): number {
  return Object.values(split[key] ?? {}).reduce((sum, n) => sum + n, 0)
}

export function splitUnknown(units: number, split: ChannelSplit, key: SalesKey): number {
  return Math.max(0, units - splitAssigned(split, key))
}

export function splitState(units: number, split: ChannelSplit, key: SalesKey) {
  const assigned = splitAssigned(split, key)
  if (!units) return 'none'
  if (assigned > units) return 'over'
  if (!assigned) return 'empty'
  return assigned === units ? 'complete' : 'partial'
}

function sortedRows(cell: Record<string, number>, options: ChannelOption[]) {
  return Object.entries(cell)
    .filter(([, units]) => units > 0)
    .map(([id, units]) => ({
      id: Number(id),
      name: options.find((o) => o.id === Number(id))?.name ?? id,
      units,
    }))
    .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name, 'es'))
}

export function splitSummary(
  units: number,
  split: ChannelSplit,
  key: SalesKey,
  options: ChannelOption[],
): string | null {
  const state = splitState(units, split, key)
  if (state === 'none') return null
  if (state === 'over') return 'Repartiste de más: revisar'
  if (state === 'empty') return `${units} sin identificar · repartir`
  const parts = sortedRows(split[key] ?? {}, options).map((r) => `${r.name} ${r.units}`)
  const unknown = splitUnknown(units, split, key)
  if (unknown) parts.push(`${unknown} sin identificar`)
  return parts.join(' · ')
}

export function visibleOptions(
  options: ChannelOption[],
  cell: Record<string, number> | undefined,
  showAll: boolean,
) {
  const active = options.filter((o) => o.active)
  const shown = new Set((showAll ? active : active.slice(0, 5)).map((o) => o.id))
  return options.filter((o) => shown.has(o.id) || (cell?.[o.id] ?? 0) > 0)
}

export function changeMessage(prev: number, next: number, assigned: number): string | null {
  if (!assigned || prev === next || next === assigned) return null
  return next < assigned
    ? `Cambiaste de ${prev} a ${next}: quita ${assigned - next}.`
    : `Cambiaste de ${prev} a ${next}: reparte ${next - assigned} más.`
}

export function shouldAsk(prev: number, next: number): boolean {
  return next > 0 && next !== prev
}

export function cleanSplit(units: SalesUnits, split: ChannelSplit): ChannelSplit {
  const clean: ChannelSplit = {}
  for (const key of SALES_KEYS) {
    const cell = Object.fromEntries(Object.entries(split[key] ?? {}).filter(([, n]) => n !== 0))
    if (units[key] > 0 && Object.keys(cell).length) clean[key] = cell
  }
  return clean
}

export function channelTotals(units: SalesUnits[], splits: ChannelSplit[], options: ChannelOption[]) {
  const totals: Record<string, number> = {}
  let unknown = 0
  units.forEach((u, index) => {
    const split = splits[index] ?? {}
    for (const key of SALES_KEYS) {
      unknown += splitUnknown(u[key], split, key)
      for (const [id, n] of Object.entries(split[key] ?? {})) totals[id] = (totals[id] ?? 0) + n
    }
  })
  return { rows: sortedRows(totals, options), unknown }
}
