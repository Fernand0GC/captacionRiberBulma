import { referrerKey, type ReferrerOption } from './referrerPick'

export type BroughtByKind = 'freelance' | 'staff'
export type BroughtByFilter = 'all' | BroughtByKind
export type RecentBroughtBy = { name: string; kind: BroughtByKind; branch_id: number }

export function isBroughtByKind(kind: string): kind is BroughtByKind {
  return kind === 'freelance' || kind === 'staff'
}

const byName = (a: ReferrerOption, b: ReferrerOption) => a.name.localeCompare(b.name, 'es')

export function broughtByList(options: ReferrerOption[], filter: BroughtByFilter, query: string): {
  items: ReferrerOption[]
  counts: { all: number; freelance: number; staff: number }
  emptyText: string | null
} {
  const people = options.filter((o) => isBroughtByKind(o.kind))
  const counts = {
    all: people.length,
    freelance: people.filter((o) => o.kind === 'freelance').length,
    staff: people.filter((o) => o.kind === 'staff').length,
  }
  const words = referrerKey(query).split(' ').filter(Boolean)
  const items = people.filter((o) => (filter === 'all' || o.kind === filter)
    && words.every((word) => referrerKey(o.name).includes(word))).sort(byName)
  return { items, counts, emptyText: query.trim() && !items.length ? `Nadie coincide con «${query.trim()}».` : null }
}

export function pushRecent(list: RecentBroughtBy[], added: RecentBroughtBy): RecentBroughtBy[] {
  let ownCount = 0
  return [added, ...list.filter((r) => r.branch_id !== added.branch_id || referrerKey(r.name) !== referrerKey(added.name))]
    .filter((r) => r.branch_id !== added.branch_id || ++ownCount <= 10)
}

export function recentOptions(list: RecentBroughtBy[], options: ReferrerOption[], branchId: number | null, max = 3): ReferrerOption[] {
  if (branchId === null) return []
  const result: ReferrerOption[] = []
  const seen = new Set<string>()
  for (const recent of list) {
    if (recent.branch_id !== branchId) continue
    const key = referrerKey(recent.name)
    const option = options.find((o) => isBroughtByKind(o.kind) && referrerKey(o.name) === key)
    if (option && !seen.has(key)) {
      result.push(option)
      seen.add(key)
    }
  }
  return result.slice(0, Math.max(0, max))
}

export function similarPeople(options: ReferrerOption[], name: string, max = 3): ReferrerOption[] {
  const key = referrerKey(name)
  const words = new Set(key.split(' ').filter((word) => word.length >= 3))
  return options.filter((o) => isBroughtByKind(o.kind) && referrerKey(o.name) !== key
    && referrerKey(o.name).split(' ').some((word) => words.has(word)))
    .sort(byName).slice(0, Math.max(0, max))
}

const recentKey = (userId: string) => `captacion.${userId}.recentBroughtBy`

export function readRecent(userId: string): RecentBroughtBy[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(recentKey(userId)) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.filter((r): r is RecentBroughtBy => typeof r === 'object' && r !== null
      && typeof r.name === 'string' && isBroughtByKind(r.kind) && Number.isInteger(r.branch_id))
  } catch {
    return []
  }
}

export function saveRecent(userId: string, list: RecentBroughtBy[]): void {
  try {
    localStorage.setItem(recentKey(userId), JSON.stringify(list))
  } catch {
    /* Sin almacenamiento: solo se pierden los atajos. */
  }
}
