import { useNavigate, useSearch } from '@tanstack/react-router'
import { matchesAll, normalizeText } from '@/lib/search'
import { ColumnFilter, FilterOptions } from '@/ui/ColumnFilter'
import { decimal, type Value } from './logic'

export const input =
  'min-h-11 min-w-0 max-w-full rounded-xl border border-ink/15 bg-white px-3 text-base font-normal'
export function useNightSearch() {
  const search = useSearch({ from: '/app/night/reporte-noche' })
  const navigate = useNavigate({ from: '/reporte-noche' })
  function change(patch: Record<string, string | undefined>) {
    void navigate({ search: { ...search, ...patch }, replace: true })
  }
  return { search, change }
}

type Group = { title: string; labels: string[] }
type Row = { name: string; values: Value[]; detail?: number }
type Props = {
  id: string
  title: string
  first?: string
  groups: Group[]
  rows: Row[]
  total?: Value[]
  empty?: string
  note?: string
}
const sticky = 'sticky left-0 z-10 w-40 min-w-40 text-left shadow-sm'
function compare(a: string, b: string, desc: boolean) {
  const missingA = a.startsWith('Sin dato')
  const missingB = b.startsWith('Sin dato')
  if (missingA || missingB) return Number(missingA) - Number(missingB)
  const x = parseFloat(a.replace(',', '.'))
  const y = parseFloat(b.replace(',', '.'))
  const result =
    Number.isFinite(x) && Number.isFinite(y) ? x - y : a.localeCompare(b, 'es', { numeric: true })
  return desc ? -result : result
}

export function Table({
  id,
  title,
  first = 'Sucursal',
  groups,
  rows,
  total,
  note,
  empty = 'Sin dato',
}: Props) {
  const { search, change } = useNightSearch()
  const prefix = id + '_'
  const labels = [first, ...groups.flatMap((g) => g.labels)]
  function text(v: Value, i: number) {
    if (typeof v !== 'number') return v ?? 'Sin dato'
    return decimal(v) + (labels[i + 1] === '%' ? ' %' : '')
  }
  const key = (i: number) => prefix + 'f' + i
  const order = Number(search[prefix + 'orden'])
  const desc = search[prefix + 'dir'] === 'desc'
  const query = search[prefix + 'q'] ?? ''
  const all = rows.map((r) => ({ cells: [r.name, ...r.values.map(text)], detail: r.detail }))
  const shown = all.filter(
    ({ cells }) =>
      cells.every((v, i) => !search[key(i)] || search[key(i)] === v) &&
      matchesAll(normalizeText(cells.join(' ')), query),
  )
  if (labels[order]) shown.sort((a, b) => compare(a.cells[order]!, b.cells[order]!, desc))
  function header(label: string, i: number) {
    const filter = search[key(i)]
    return (
      <th
        key={i}
        scope="col"
        rowSpan={i === 0 ? 2 : 1}
        className={(i === 0 ? sticky + ' bg-ink ' : '') + ' [&_button]:px-2'}
      >
        <ColumnFilter
          label={label + (order === i ? (desc ? ' ↓' : ' ↑') : '')}
          active={!!filter}
          valueLabel={filter}
          onClear={() => change({ [key(i)]: undefined })}
        >
          <div className="flex gap-3">
            {['asc', 'desc'].map((dir) => (
              <button
                className="min-h-10 font-semibold"
                key={dir}
                onClick={() => change({ [prefix + 'orden']: String(i), [prefix + 'dir']: dir })}
              >
                {dir === 'asc' ? 'Ascendente ↑' : 'Descendente ↓'}
              </button>
            ))}
          </div>
          <FilterOptions
            noun={label.toLowerCase()}
            options={[...new Set(all.map((r) => r.cells[i]!))].map((value) => ({ value, label: value }))}
            value={filter}
            onPick={(v) => change({ [key(i)]: v })}
          />
        </ColumnFilter>
      </th>
    )
  }
  function cells(values: string[]) {
    return values.map((v, i) => (
      <td
        key={i}
        className={
          'px-3 py-2 text-center ' +
          (id === 'kardex' && i === 0 ? 'min-w-52 ' : '') +
          (v.includes('Bajo') || v === 'No cuadra'
            ? 'font-bold text-rb-red'
            : v.startsWith('Sin dato')
              ? 'text-ink/65'
              : '')
        }
      >
        {v}
      </td>
    ))
  }
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <h2 className="mr-auto text-lg font-bold">{title}</h2>
        <input
          type="search"
          placeholder="Buscar…"
          aria-label={'Buscar en ' + title}
          className={input + ' w-44'}
          value={query}
          onChange={(e) => change({ [prefix + 'q']: e.target.value || undefined })}
        />
        <button
          className="min-h-10 text-sm font-semibold"
          onClick={() =>
            change(
              Object.fromEntries(
                Object.keys(search)
                  .filter((k) => k.startsWith(prefix))
                  .map((k) => [k, undefined]),
              ),
            )
          }
        >
          Limpiar filtros
        </button>
        {note && <p className="w-full text-sm font-medium">{note}</p>}
        {total && (
          <p className="w-full text-xs text-ink/70">
            Total de {rows.length} {rows.length === 1 ? 'sucursal' : 'sucursales'} · Los filtros de esta tabla
            no cambian el total.
          </p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table aria-label={title} className="w-full text-sm tabular-nums [overflow-wrap:normal]">
          <thead className="bg-ink text-white">
            <tr>
              {header(first, 0)}
              {groups.map((g, i) => (
                <th
                  className="border-l border-white/20 px-2 pt-2 text-gold-light"
                  scope="colgroup"
                  colSpan={g.labels.length}
                  key={i}
                >
                  {g.title}
                </th>
              ))}
            </tr>
            <tr>{labels.slice(1).map((label, i) => header(label, i + 1))}</tr>
          </thead>
          <tbody className="divide-y divide-ink/10">
            {shown.map(({ cells: values, detail }, i) => (
              <tr key={i}>
                <th scope="row" className={sticky + ' bg-white p-3'}>
                  {values[0]}
                  {detail != null && (
                    <button
                      className="block min-h-10 text-left text-blue-800 underline"
                      onClick={() =>
                        change({ detalle: search.detalle === String(detail) ? undefined : String(detail) })
                      }
                    >
                      {search.detalle === String(detail) ? 'Ocultar detalle' : 'Ver detalle'}
                    </button>
                  )}
                </th>
                {cells(values.slice(1))}
              </tr>
            ))}
          </tbody>
          {total && (
            <tfoot className="bg-sand font-bold">
              <tr>
                <th scope="row" className={sticky + ' bg-sand p-3'}>
                  Total
                </th>
                {cells(total.map(text))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {!shown.length && <p className="p-3">{rows.length ? 'Sin coincidencias.' : empty}</p>}
    </section>
  )
}
