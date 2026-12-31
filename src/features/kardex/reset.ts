import {
  addItem,
  balanceChanges,
  findSame,
  income,
  kardexKey,
  outgoing,
  type Balance,
  type KardexItem,
  type Model,
} from './logic'

export function resetItems(items: KardexItem[], previous: Balance[] | null): KardexItem[] {
  return (previous ?? items).map((i) => ({
    ...addItem([], i.class, i.name)[0]!,
    initial: 'units' in i ? i.units : i.initial,
  }))
}

const key = (i: Model) => i.class + ':' + kardexKey(i.name)

export function resetSummary(items: KardexItem[], previous: Balance[] | null) {
  const summary = { sold: 0, income: 0, outgoing: 0, removed: 0 }
  const balances = previous && new Map(previous.map((i) => [key(i), i.units]))
  let changed = false
  for (const i of items) {
    summary.sold += i.sold
    summary.income += income(i)
    summary.outgoing += outgoing(i)
    if (i.initial_reason || i.adjusted_reason || i.from_branch !== null || i.to_branch !== null)
      changed = true
    if (balances) {
      const id = key(i)
      if (!balances.has(id)) summary.removed++
      if (balances.get(id) !== i.initial) changed = true
      balances.delete(id)
    }
  }
  return changed || balances?.size || summary.sold || summary.income || summary.outgoing ? summary : null
}

export function movedChanges(items: KardexItem[], previous: Balance[] | null) {
  return balanceChanges(items, previous).filter((change) => {
    if (change.from === null) return false
    const item = findSame(items, change.class, change.name)
    return item && (item.sold || income(item) || outgoing(item))
  }).length
}
