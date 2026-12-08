import { useNavigate, useSearch } from '@tanstack/react-router'
import { Card } from '@/features/dashboard/charts'
import { laPazDate } from '@/lib/dates'
import { ColumnFilter, FilterOptions } from '@/ui/ColumnFilter'
import { useDailySalesOverview } from './api'
import {
  branchProgress,
  filterOverview,
  overviewSummary,
  parseOverviewFilters,
  shiftLabel,
  sortOverview,
  toOverviewSearch,
  type LoadStatus,
  type OverviewFilters,
  type OverviewSort,
} from './overview'
import { SALES_LINES, SALES_LINE_NAME } from './sales'
import { inputCls } from './styles'

const STATUS_LABEL: Record<LoadStatus, string> = {
  complete: 'Completa',
  partial: 'A medias',
  none: 'Sin cargar',
}
const STATUS_OPTIONS: LoadStatus[] = ['complete', 'partial', 'none']
const CELL = 'px-4 py-3 text-right'

export function AllBranchesSalesTab({
  day,
  setDay,
  onBranch,
}: {
  day: string
  setDay: (day: string) => void
  onBranch: (branch: number) => void
}) {
  const search = useSearch({ strict: false })
  const navigate = useNavigate()
  const params = new URLSearchParams()
  for (const key of ['q', 'estado', 'orden'] as const) {
    const value = search[key]
    if (typeof value === 'string') params.set(key, value)
  }
  const filters = parseOverviewFilters(params)
  const setFilters = (patch: Partial<OverviewFilters>) => {
    void navigate({ to: '/metas', search: toOverviewSearch({ ...filters, ...patch }), replace: true })
  }
  const sales = useDailySalesOverview(day, true)
  const all = sales.data?.branches ?? []
  const summary = overviewSummary(all)
  const rows = sortOverview(filterOverview(all, filters), filters.sort)
  const footer = overviewSummary(rows)
  const hasFilters = !!filters.q || filters.status.length > 0 || filters.sort !== null

  const sortHeader = (label: string, key: OverviewSort['key']) => (
    <ColumnFilter
      label={label}
      active={filters.sort?.key === key}
      valueLabel={filters.sort?.dir === 'desc' ? 'Mayor primero' : 'Menor primero'}
      onClear={() => setFilters({ sort: null })}
    >
      <FilterOptions
        noun="orden"
        options={[
          { value: 'asc', label: 'Menor primero' },
          { value: 'desc', label: 'Mayor primero' },
        ]}
        value={filters.sort?.key === key ? filters.sort.dir : undefined}
        onPick={(dir) => setFilters({ sort: dir === 'asc' || dir === 'desc' ? { key, dir } : null })}
      />
    </ColumnFilter>
  )

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <label className="flex max-w-xs flex-col gap-1 text-sm font-semibold text-ink/70">
        Día
        <input
          type="date"
          max={laPazDate(new Date())}
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className={inputCls}
        />
      </label>
      <p className="rounded-2xl bg-gold/15 p-3 text-sm text-ink">
        Para registrar ventas, elige una sucursal o haz clic en su fila.
      </p>
      {sales.isError && (
        <p role="alert" className="text-rb-red">
          {sales.error.message}
        </p>
      )}
      {!sales.data ? (
        <p className="text-ink/60">{sales.isError ? 'No se pudieron cargar las ventas.' : 'Cargando…'}</p>
      ) : (
        <>
          <div className="grid min-w-0 gap-5 md:grid-cols-3">
            <Card title="Cargaron completo" className="min-w-0">
              <p className="text-2xl font-bold tabular-nums">
                {summary.complete} de {summary.count}
              </p>
              <p className="text-sm text-ink/60">
                {summary.partial} a medias · {summary.none} sin cargar
              </p>
            </Card>
            <Card title="Ventas del día" className="min-w-0">
              <p className="text-2xl font-bold tabular-nums">{summary.total}</p>
              <p className="text-sm text-ink/60">
                {SALES_LINES.map((line) => `${SALES_LINE_NAME[line]} ${summary.lines[line]}`).join(' · ')}
              </p>
            </Card>
            <Card title="Meta del día" className="min-w-0">
              {summary.progress ? (
                <>
                  <p className="text-2xl font-bold tabular-nums">{summary.progress.pct} %</p>
                  <div
                    className="h-2.5 w-full rounded-full bg-ink/8"
                    role="progressbar"
                    aria-label="Avance de ventas de todas las sucursales"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(100, summary.progress.pct)}
                    aria-valuetext={`${summary.progress.pct} %`}
                  >
                    <div
                      className="h-2.5 rounded-full bg-emerald-700"
                      style={{ width: `${Math.min(100, summary.progress.pct)}%` }}
                    />
                  </div>
                </>
              ) : (
                <p className="text-sm text-ink/45">Sin meta del día</p>
              )}
            </Card>
          </div>
          {hasFilters && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink/70">
              <span>Filtros:</span>
              {filters.q && (
                <button type="button" onClick={() => setFilters({ q: '' })} className="break-all underline">
                  Sucursal: {filters.q} ✕
                </button>
              )}
              {filters.status.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setFilters({ status: filters.status.filter((s) => s !== status) })}
                  className="underline"
                >
                  {STATUS_LABEL[status]} ✕
                </button>
              ))}
              {filters.sort && (
                <button type="button" onClick={() => setFilters({ sort: null })} className="underline">
                  {filters.sort.key === 'total' ? 'Total' : 'Avance'}:{' '}
                  {filters.sort.dir === 'asc' ? 'Menor primero' : 'Mayor primero'} ✕
                </button>
              )}
              <span>·</span>
              <button
                type="button"
                onClick={() => setFilters({ q: '', status: [], sort: null })}
                className="font-semibold underline"
              >
                Limpiar todo
              </button>
            </div>
          )}
          <div className="min-w-0 overflow-x-auto rounded-2xl bg-white ring-1 ring-ink/5">
            <table className="w-full min-w-max text-left text-sm tabular-nums">
              <thead className="bg-ink text-white/70">
                <tr>
                  <th scope="col">
                    <ColumnFilter
                      label="Sucursal"
                      active={!!filters.q}
                      valueLabel={filters.q}
                      onClear={() => setFilters({ q: '' })}
                    >
                      <input
                        type="search"
                        aria-label="Buscar sucursal"
                        placeholder="Buscar sucursal…"
                        value={filters.q}
                        onChange={(e) => setFilters({ q: e.target.value })}
                        className={inputCls}
                      />
                    </ColumnFilter>
                  </th>
                  <th scope="col">
                    <ColumnFilter
                      label="Mañana"
                      active={filters.status.length > 0}
                      valueLabel={filters.status.map((s) => STATUS_LABEL[s]).join(', ')}
                      onClear={() => setFilters({ status: [] })}
                    >
                      <fieldset className="flex flex-col gap-2">
                        <legend className="mb-2 font-semibold">Estado de carga del día</legend>
                        {STATUS_OPTIONS.map((status) => (
                          <label key={status} className="flex min-h-10 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={filters.status.includes(status)}
                              onChange={(e) =>
                                setFilters({
                                  status: e.target.checked
                                    ? [...filters.status, status]
                                    : filters.status.filter((s) => s !== status),
                                })
                              }
                            />
                            {STATUS_LABEL[status]}
                          </label>
                        ))}
                      </fieldset>
                    </ColumnFilter>
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Tarde
                  </th>
                  <th scope="col" className={CELL}>
                    Celulares
                  </th>
                  <th scope="col" className={CELL}>
                    Electrodom.
                  </th>
                  <th scope="col" className={CELL}>
                    E. menor
                  </th>
                  <th scope="col">{sortHeader('Total', 'total')}</th>
                  <th scope="col" className={CELL}>
                    Meta
                  </th>
                  <th scope="col">{sortHeader('Avance', 'progress')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const progress = branchProgress(row)
                  return (
                    <tr key={row.branch_id} className="border-b border-ink/5">
                      <th scope="row" className="px-4 py-2">
                        <button
                          type="button"
                          onClick={() => onBranch(row.branch_id)}
                          className="min-h-11 text-left font-semibold underline underline-offset-2 hover:text-ink/60"
                        >
                          {row.branch_name}
                        </button>
                      </th>
                      {(['morning', 'afternoon'] as const).map((shift) => (
                        <td key={shift} className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-1 text-xs font-semibold ${
                              row[shift] || row.full_day
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-orange-50 text-orange-800'
                            }`}
                          >
                            {shiftLabel(row, shift)}
                          </span>
                        </td>
                      ))}
                      {SALES_LINES.map((line) => (
                        <td key={line} className={CELL}>
                          {row.lines[line].credit + row.lines[line].cash}
                        </td>
                      ))}
                      <td className={`${CELL} font-semibold`}>{row.total}</td>
                      <td className={CELL}>{progress === null ? '—' : row.day_goal}</td>
                      <td className={CELL}>{progress === null ? '—' : `${progress} %`}</td>
                    </tr>
                  )
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-6 text-ink/60">
                      Ninguna sucursal coincide con los filtros.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <th scope="row" className="px-4 py-3">
                    Total
                  </th>
                  <td colSpan={2} />
                  {SALES_LINES.map((line) => (
                    <td key={line} className={CELL}>
                      {footer.lines[line]}
                    </td>
                  ))}
                  <td className={CELL}>{footer.total}</td>
                  <td className={CELL}>{footer.progress ? footer.goal : '—'}</td>
                  <td className={CELL}>{footer.progress ? `${footer.progress.pct} %` : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
