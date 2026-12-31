import { classes } from '../night/logic'
import type { Branch } from './api'
import { finalOf, income, type KardexItem } from './logic'

const order = new Intl.Collator('es', { numeric: true })

export function printSections(items: KardexItem[], branches: Branch[]) {
  const branch = (id: number | null) => branches.find((b) => b.id === id)?.name ?? 'sucursal sin elegir'
  return classes.flatMap((kind) => {
    const total = Array<number>(8).fill(0)
    const rows = items
      .filter((i) => i.class === kind)
      .sort((a, b) => order.compare(a.name, b.name))
      .map((i) => {
        const values = [i.initial, income(i), i.sold, i.sent, i.adjusted, finalOf(i), i.warranty, i.loaned]
        values.forEach((value, index) => {
          total[index] = total[index]! + value
        })
        const details: string[] = []
        if (i.initial_reason) details.push('Inicial: ' + i.initial_reason)
        if (i.other_branch) details.push(`Desde ${branch(i.from_branch)}: ${i.other_branch}`)
        if (i.sent) details.push(`Hacia ${branch(i.to_branch)}: ${i.sent}`)
        if (i.adjusted_reason) details.push('Ajuste: ' + i.adjusted_reason)
        return { name: i.name, values, details }
      })
    return rows.length ? [{ class: kind, rows, total }] : []
  })
}
