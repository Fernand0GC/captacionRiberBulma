import {
  newItem,
  balanceChanges,
  findSame,
  income,
  kardexKey,
  outgoing,
  type Previous,
  type KardexItem,
  type Model,
} from './logic'

export function resetItems(items: KardexItem[], previous: Previous[] | null): KardexItem[] {
  if (previous) return previous.map((i) => newItem(i.class, i.name, i))
  return items.map((i) => ({ ...newItem(i.class, i.name), initial: i.initial }))
}

const key = (i: Model) => i.class + ':' + kardexKey(i.name)

export function resetSummary(items: KardexItem[], previous: Previous[] | null) {
  const summary = { sold: 0, income: 0, outgoing: 0, held: 0, removed: 0 }
  const balances = previous && new Map(previous.map((i) => [key(i), i]))
  let changed = false
  for (const i of items) {
    summary.sold += i.sold
    summary.income += income(i)
    summary.outgoing += outgoing(i)
    if (i.initial_reason || i.adjusted_reason || i.from_branch !== null || i.to_branch !== null)
      changed = true
    const id = key(i)
    const before = balances?.get(id)
    if (i.warranty !== (before?.warranty ?? 0) || i.loaned !== (before?.loaned ?? 0)) summary.held++
    if (balances) {
      if (!before) summary.removed++
      if (before?.units !== i.initial) changed = true
      balances.delete(id)
    }
  }
  for (const missing of balances?.values() ?? []) if (missing.warranty || missing.loaned) summary.held++
  return changed || balances?.size || summary.sold || summary.income || summary.outgoing || summary.held
    ? summary
    : null
}

export function movedChanges(items: KardexItem[], previous: Previous[] | null) {
  return balanceChanges(items, previous).filter((change) => {
    if (change.from === null) return false
    const item = findSame(items, change.class, change.name)
    return item && (item.sold || income(item) || outgoing(item))
  }).length
}
