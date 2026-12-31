import { classes, labels } from '../night/logic'

export type Kind = keyof typeof labels
export type Model = { class: Kind; name: string }
export type Balance = Model & { units: number }
export type Previous = Balance & { warranty: number; loaned: number }
export type KardexItem = Model & {
  initial: number
  initial_reason: string
  supplier: number
  collections: number
  other_branch: number
  from_branch: number | null
  sold: number
  sent: number
  to_branch: number | null
  adjusted: number
  adjusted_reason: string
  warranty: number
  loaned: number
}
export const income = (i: KardexItem) => i.supplier + i.collections + i.other_branch
export const outgoing = (i: KardexItem) => i.sent + i.adjusted
export const finalOf = (i: KardexItem) => i.initial + income(i) - i.sold - outgoing(i) - i.warranty - i.loaned
export const tomorrow = (i: KardexItem) => finalOf(i) + i.warranty + i.loaned
export function totals(items: KardexItem[], kind: Kind) {
  const total = { initial: 0, income: 0, sold: 0, outgoing: 0, final: 0, warranty: 0, loaned: 0 }
  for (const i of items) {
    if (i.class !== kind) continue
    total.initial += i.initial
    total.income += income(i)
    total.sold += i.sold
    total.outgoing += outgoing(i)
    total.final += finalOf(i)
    total.warranty += i.warranty
    total.loaned += i.loaned
  }
  return total
}

export const clean = (v: string) => v.trim().replace(/\s+/g, ' ')
function tokens(name: string) {
  const plain = name.toLowerCase().replace(/[áéíóúüñ]/g, (c) => 'aeiouun'.charAt('áéíóúüñ'.indexOf(c)))
  return (
    plain
      .replace(/(\d)\s*(gb|ram)(?![a-z])/g, '$1 ')
      .replace(/([a-z][a-z0-9]*)\+(?![a-z0-9])/g, '$1 plus')
      .match(/[a-z]+|\d+/g)
      ?.join(' ') ?? ''
  )
}
export function kardexKey(name: string) {
  return tokens(name).replace(/([a-z]) (?=[a-z])/g, '$1')
}
export function findSame<T extends Model>(items: T[], kind: Kind, name: string) {
  const key = kardexKey(name)
  return items.find((i) => i.class === kind && kardexKey(i.name) === key)
}
export function moved(item: KardexItem, previous: Previous[] | null) {
  const before = previous && findSame(previous, item.class, item.name)
  return (
    income(item) + outgoing(item) + item.sold > 0 ||
    item.initial !== (before?.units ?? 0) ||
    item.warranty !== (before?.warranty ?? 0) ||
    item.loaned !== (before?.loaned ?? 0)
  )
}
export function findSimilar(items: KardexItem[], kind: Kind, name: string) {
  const key = kardexKey(name)
  const sorted = (v: string) => tokens(v).split(' ').sort().join(' ')
  return items.filter((i) => i.class === kind && kardexKey(i.name) !== key && sorted(i.name) === sorted(name))
}
export function newItem(kind: Kind, name: string, before?: Previous): KardexItem {
  return {
    class: kind,
    name: clean(name),
    initial: before?.units ?? 0,
    initial_reason: '',
    supplier: 0,
    collections: 0,
    other_branch: 0,
    from_branch: null,
    sold: 0,
    sent: 0,
    to_branch: null,
    adjusted: 0,
    adjusted_reason: '',
    warranty: before?.warranty ?? 0,
    loaned: before?.loaned ?? 0,
  }
}
export function addItem(items: KardexItem[], kind: Kind, name: string, before?: Previous) {
  if (findSame(items, kind, name)) return items
  return [...items, newItem(kind, name, before)]
}
export type Problem = Partial<Model> & { code: string; message: string }
export function problems(items: KardexItem[], previous: Previous[] | null) {
  const list: Problem[] = []
  const seen = new Set<string>()
  for (const i of items) {
    const key = i.class + ':' + kardexKey(i.name)
    const add = (code: string, message: string) => {
      list.push({ code, message, class: i.class, name: i.name })
    }
    if (seen.has(key)) {
      add('duplicate', 'Equipo repetido. Revisa las dos filas.')
      continue
    }
    seen.add(key)
    if (finalOf(i) < 0) add('negative', 'El final es negativo.')
    if (i.other_branch && !i.from_branch) add('from_branch', 'Elige la sucursal de origen.')
    if (i.sent && !i.to_branch) add('to_branch', 'Elige la sucursal de destino.')
    if (
      previous &&
      i.initial !== (findSame(previous, i.class, i.name)?.units ?? 0) &&
      clean(i.initial_reason).length < 5
    )
      add('reason', 'Explica el cambio de inicial con al menos 5 letras.')
    if (i.adjusted && clean(i.adjusted_reason).length < 5)
      add('adjusted_reason', 'Explica el ajuste con al menos 5 letras.')
  }
  for (const i of previous ?? [])
    if (!findSame(items, i.class, i.name))
      list.push({
        ...i,
        code: 'missing_item',
        message: 'Falta este equipo con saldo anterior. Toca para recuperarlo.',
      })
  if (!items.length && !list.length) list.push({ code: 'empty', message: 'Agrega al menos un equipo.' })
  return list
}
export function salesCheck(items: KardexItem[], sales: Record<Kind, number> | null) {
  return classes.map((c) => {
    const loaded = items.reduce((n, i) => n + (i.class === c ? i.sold : 0), 0)
    const system = sales?.[c] ?? null
    return { class: c, loaded, system, difference: system === null ? null : loaded - system }
  })
}

function balanceKey(i: Model) {
  return i.class + ':' + kardexKey(i.name)
}
export function balanceChanges(items: KardexItem[], previous: Previous[] | null) {
  const changes: (Model & { from: number | null; to: number })[] = []
  if (!previous) return changes
  const balances = new Map(previous.map((i) => [balanceKey(i), i.units]))
  const seen = new Set<string>()
  for (const i of items) {
    const key = balanceKey(i)
    seen.add(key)
    const to = balances.get(key) ?? 0
    if (i.initial !== to && !clean(i.initial_reason))
      changes.push({ class: i.class, name: i.name, from: i.initial, to })
  }
  for (const i of previous)
    if (!seen.has(balanceKey(i))) changes.push({ class: i.class, name: i.name, from: null, to: i.units })
  return changes
}

export function refreshInitials(items: KardexItem[], previous: Previous[] | null) {
  const changes = balanceChanges(items, previous)
  const amounts = new Map(changes.map((i) => [balanceKey(i), i.to]))
  const next = items.flatMap((i) => {
    const initial = amounts.get(balanceKey(i))
    if (initial === undefined || clean(i.initial_reason) || i.initial === initial) return [i]
    if (
      !initial &&
      !income(i) &&
      !outgoing(i) &&
      !i.warranty &&
      !i.loaned &&
      !i.sold &&
      !i.adjusted_reason &&
      !i.from_branch &&
      !i.to_branch
    )
      return []
    return [{ ...i, initial }]
  })
  const missing = new Set(changes.filter((c) => c.from === null).map(balanceKey))
  for (const before of previous ?? [])
    if (missing.has(balanceKey(before))) next.push(newItem(before.class, before.name, before))
  return next
}
