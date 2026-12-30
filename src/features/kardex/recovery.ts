import { classes } from '../night/logic'
import type { Draft, Entry } from './api'
import { clean, type KardexItem } from './logic'

export type Pending = { key: string; revision: number; at: number; draft: Draft }

export function storageKey(actor: string, profile: string, entry: Pick<Entry, 'branch_id' | 'day'>) {
  return ['captacion.kardex', actor, profile, entry.branch_id, entry.day].join(':')
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const countFields = [
  'initial',
  'supplier',
  'collections',
  'other_branch',
  'sold',
  'sent',
  'adjusted',
  'warranty',
  'loaned',
] as const
function integer(n: unknown, max: number): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max
}
function validItem(i: unknown, branch: number): i is KardexItem {
  if (
    !record(i) ||
    !classes.some((c) => c === i.class) ||
    typeof i.name !== 'string' ||
    clean(i.name).length < 2 ||
    i.name.length > 160 ||
    Object.keys(i).length !== 15
  )
    return false
  return (
    countFields.every((k) => integer(i[k], 9999)) &&
    [i.initial_reason, i.adjusted_reason].every((v) => typeof v === 'string' && v.length <= 200) &&
    [i.from_branch, i.to_branch].every((v) => v === null || (integer(v, 32767) && v > 0 && v !== branch)) &&
    (i.class === 'phone_used' || i.class === 'appliance_used' ? i.supplier === 0 : i.collections === 0)
  )
}

function sameContent(a: Draft, b: Draft) {
  return (
    a.note === b.note &&
    a.items.length === b.items.length &&
    a.items.every((item, n) => {
      const other = b.items[n]!
      return (Object.keys(item) as (keyof KardexItem)[]).every((k) =>
        k === 'name' || k === 'initial_reason' || k === 'adjusted_reason'
          ? clean(item[k]) === clean(other[k])
          : item[k] === other[k],
      )
    })
  )
}

export function recover(
  raw: string | null,
  key: string,
  entry: Pick<Entry, 'branch_id' | 'revision' | 'can_edit' | 'status' | 'items' | 'note'>,
) {
  if (!raw) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (
    !record(value) ||
    value.key !== key ||
    !integer(value.revision, 2147483647) ||
    !integer(value.at, 8640000000000000) ||
    !record(value.draft)
  )
    return null
  const { items, note } = value.draft
  if (
    typeof note !== 'string' ||
    note.length > 500 ||
    !Array.isArray(items) ||
    items.length > 500 ||
    !items.every((i) => validItem(i, entry.branch_id))
  )
    return null
  const pending: Pending = { key, revision: value.revision, at: value.at, draft: { items, note } }
  const action = sameContent(pending.draft, entry)
    ? 'clear'
    : entry.status === 'closed' || !entry.can_edit
      ? 'locked'
      : pending.revision === entry.revision
        ? 'apply'
        : 'ask'
  return { action, pending }
}
