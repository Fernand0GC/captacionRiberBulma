import { useState } from 'react'
import { Button } from '@/ui/Button'
import { ColumnFilter, FilterOptions } from '@/ui/ColumnFilter'
import { normalizeText, matchesAll } from '@/lib/search'
import { Equipment, AddEquipment } from './Equipment'
import {
  finalOf,
  income,
  kardexKey,
  moved,
  outgoing,
  totals,
  findSame,
  type Previous,
  type KardexItem,
  type Kind,
  type salesCheck,
} from './logic'
import type { Branch } from './api'

export const titles: Record<Kind, string> = {
  phone: 'Celulares nuevos',
  phone_used: 'Celulares usados',
  major: 'Electro mayor',
  minor: 'Electro menor',
  appliance_used: 'Electro usados',
}
const headings = [
  'Equipo',
  'Inicial',
  'Ingresos',
  'Vendidos',
  'Otras salidas',
  'Final',
  'Garantía',
  'Prestados',
]
const shortHeadings = ['Equipo', 'Inic.', 'Ingr.', 'Vend.', 'Otras', 'Final', 'G', 'P']
type Props = {
  check: ReturnType<typeof salesCheck>[number]
  read: string
  items: KardexItem[]
  previous: Previous[] | null
  locked: boolean
  branches: Branch[]
  branch: number
  query: string
  moving: boolean
  selected: number | null
  select: (index: number | null) => void
  update: (items: KardexItem[]) => void
  choose: (kind: Kind, name: string) => void
}
export function Section({
  check,
  read,
  items,
  previous,
  locked,
  branches,
  branch,
  query,
  moving,
  selected,
  select,
  update,
  choose,
}: Props) {
  const kind = check.class
  const [open, setOpen] = useState(kind === 'phone' || (selected !== null && items[selected]?.class === kind))
  const [adding, setAdding] = useState(false)
  const [filters, setFilters] = useState<Record<number, string | undefined>>({})
  const [sort, setSort] = useState({ column: 0, desc: false })
  const all = items.flatMap((i, index) =>
    i.class === kind
      ? [
          {
            i,
            index,
            values: [i.name, i.initial, income(i), i.sold, outgoing(i), finalOf(i), i.warranty, i.loaned],
          },
        ]
      : [],
  )
  const balances =
    previous && new Map(previous.filter((i) => i.class === kind).map((i) => [kardexKey(i.name), i]))
  const total = totals(items, kind)
  const rows = all
    .filter(
      ({ i, values, index }) =>
        index === selected ||
        (matchesAll(normalizeText(values.join(' ')), query) &&
          (!moving || moved(i, previous)) &&
          values.every((v, c) => !filters[c] || filters[c] === String(v))),
    )
    .sort((a, b) => {
      const x = a.values[sort.column]
      const y = b.values[sort.column]
      const order =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'es', { numeric: true })
      return sort.desc ? -order : order
    })
  const diff = check.difference
  function header(label: string, c: number) {
    const arrow = sort.column === c ? (sort.desc ? ' ↓' : ' ↑') : ''
    const options = [...new Set(all.map((r) => String(r.values[c])))]
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
      .map((value) => ({ label: value, value }))
    const pick = (v?: string) => {
      select(null)
      setFilters({ ...filters, [c]: v })
    }
    return (
      <th key={c} className={c === 0 ? 'sticky left-0 z-10 bg-ink' : undefined}>
        <ColumnFilter
          label={label + arrow}
          shortLabel={shortHeadings[c] + arrow}
          active={!!filters[c]}
          onClear={() => pick()}
        >
          <div className="flex justify-between">
            {[false, true].map((desc) => (
              <button key={String(desc)} className="min-h-11" onClick={() => setSort({ column: c, desc })}>
                {desc ? '↓ Descendente' : '↑ Ascendente'}
              </button>
            ))}
          </div>
          <FilterOptions noun={label} options={options} value={filters[c]} onPick={pick} />
        </ColumnFilter>
      </th>
    )
  }
  return (
    <section id={'section-' + kind} className="min-w-0 overflow-hidden rounded-2xl bg-white shadow-sm">
      <button aria-expanded={open} className="block w-full p-4 text-left" onClick={() => setOpen(!open)}>
        <span className="float-right">{open ? '▴' : '▾'}</span>
        <strong>
          {titles[kind]} · {all.length}
        </strong>
        <span className="block text-sm">
          Vendidos: {check.loaded} · Sistema: {check.system ?? 'Sin dato'}{' '}
          {diff !== null && diff !== 0 && (
            <b className="text-rb-red">
              {' '}
              · {diff < 0 ? 'Falta' : 'Sobra'} {Math.abs(diff)}
            </b>
          )}
        </span>
        {read && <span className="text-xs text-ink/65">Lectura del sistema · {read}</span>}
      </button>
      {open && (
        <>
          <div className="overflow-x-auto [container-type:inline-size]">
            <table className="w-full border-separate border-spacing-0 text-center text-sm tabular-nums max-md:table-fixed max-md:text-xs">
              <colgroup>
                <col />
                <col span={5} className="max-md:w-[11%]" />
                <col span={2} className="max-md:w-[8%]" />
              </colgroup>
              <thead className="bg-ink text-gold-light max-md:[&_button]:whitespace-normal">
                <tr>{headings.map(header)}</tr>
              </thead>
              {rows.map(({ i, index, values }) => {
                const active = selected === index
                const before = balances && balances.get(kardexKey(i.name))
                return (
                  <tbody key={index} id={'equipment-' + index}>
                    <tr
                      className={active ? 'bg-[color-mix(in_srgb,var(--color-gold)_20%,white)]' : 'bg-white'}
                      onClick={() => select(active ? null : index)}
                    >
                      <td className="sticky left-0 border-b border-ink/10 bg-inherit text-left shadow-sm md:w-36 md:min-w-36 md:max-w-44">
                        <button
                          className="min-h-11 w-full p-1 text-left font-semibold [overflow-wrap:anywhere] md:p-2"
                          aria-expanded={active}
                        >
                          {i.name}
                        </button>
                      </td>
                      {values.slice(1).map((v, c) => {
                        const held = c === 5 ? 'warranty' : c === 6 ? 'loaned' : null
                        const yesterday = held && previous ? (before?.[held] ?? 0) : null
                        return (
                          <td
                            key={c}
                            className={
                              'border-b border-ink/10 [overflow-wrap:anywhere] ' +
                              (c === 4 && Number(v) < 0 ? 'font-bold text-rb-red' : '')
                            }
                          >
                            {v}
                            {yesterday !== null && yesterday !== v && (
                              <small className="block text-ink/65">ayer {yesterday}</small>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                    {active && (
                      <tr>
                        <td className="p-0" colSpan={headings.length}>
                          <Equipment
                            item={i}
                            previous={before}
                            locked={locked}
                            branches={branches}
                            duplicate={findSame(items, kind, i.name) !== i}
                            change={(next) => update(items.map((item, n) => (n === index ? next : item)))}
                            remove={() => {
                              select(null)
                              update(items.filter((_, n) => n !== index))
                            }}
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                )
              })}
              {all.length > 0 && (
                <tfoot className="bg-sand font-bold [overflow-wrap:anywhere]">
                  <tr>
                    <th scope="row" className="sticky left-0 bg-sand p-1 text-left md:p-3">
                      Total
                    </th>
                    <td>{total.initial}</td>
                    <td>{total.income}</td>
                    <td>{total.sold}</td>
                    <td>{total.outgoing}</td>
                    <td className={total.final < 0 ? 'text-rb-red' : undefined}>{total.final}</td>
                    <td>{total.warranty}</td>
                    <td>{total.loaned}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {rows.length < all.length && (
            <p className="p-3 text-sm">
              {all.length === 1
                ? 'El total incluye el único equipo de la sección, aunque no se vea.'
                : `El total incluye los ${all.length} equipos de la sección, también los que no se ven.`}
            </p>
          )}
          {!rows.length && <p className="p-3 text-sm">Sin equipos para mostrar.</p>}
          {!locked && (
            <Button className="m-2" variant="secondary" onClick={() => setAdding(true)}>
              Agregar equipo
            </Button>
          )}
          {adding && (
            <AddEquipment
              items={items}
              branch={branch}
              kind={kind}
              cancel={() => setAdding(false)}
              choose={(name) => {
                setAdding(false)
                choose(kind, name)
              }}
            />
          )}
        </>
      )}
    </section>
  )
}
