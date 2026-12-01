import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useBranchScope } from '@/features/auth/useBranchScope'
import { useBranches } from '@/features/prospects/api'
import { useMonthly } from '@/features/goals/api'
import { Card } from '@/features/dashboard/charts'
import { alertRanges, laPazDate } from '@/lib/dates'
import { PageTitle } from '@/ui/PageTitle'
import { usePerformance } from './api'
import {
  groupRows,
  maturity,
  monthlyPace,
  performanceAlerts,
  rates,
  shortDate,
  sortRows,
  type GroupBy,
  type Pace,
  type PerfRow,
} from './logic'

const inputCls = 'min-h-11 max-w-full rounded-xl border border-ink/15 bg-white px-3 text-sm'

function Alerts({
  rows,
  today,
  mature,
  pace = [],
}: {
  rows: PerfRow[]
  today: string
  mature: boolean
  pace?: Pace[]
}) {
  const alerts = performanceAlerts(rows, today, pace)
  return (
    <Card title="Alertas">
      {!mature && (
        <span className="self-start rounded-full bg-gold/10 px-3 py-1 text-sm text-gold-dark">
          Preliminar
        </span>
      )}
      {alerts.length ? (
        <ul className="flex flex-col gap-3 text-sm">
          {alerts.map((alert, i) => (
            <li
              key={i}
              className={`rounded-xl p-3 ${alert.severity === 'high' ? 'bg-rb-red/10 text-rb-red' : alert.severity === 'medium' ? 'bg-gold/10 text-gold-dark' : 'bg-ink/5 text-ink'}`}
            >
              {alert.severity === 'high' ? '🔴' : alert.severity === 'medium' ? '🟠' : '🔵'}{' '}
              {alert.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink/60">Sin alertas</p>
      )}
    </Card>
  )
}

// El supervisor no monta este componente: no tiene acceso a las metas mensuales.
function MonthlyAlerts(props: {
  rows: PerfRow[]
  today: string
  mature: boolean
  to: string
  branch: number | undefined
}) {
  const monthly = useMonthly(`${props.to.slice(0, 7)}-01`, props.branch)
  return (
    <>
      {monthly.isError && (
        <p role="alert" className="text-rb-red">
          No se pudo cargar el ritmo de la meta mensual.
        </p>
      )}
      <Alerts {...props} pace={monthlyPace(monthly.data ?? [])} />
    </>
  )
}

export function PerformancePage() {
  const { profile } = useAuth()
  const scope = useBranchScope()
  const branches = useBranches()
  const today = laPazDate(new Date())
  const { from: thirtyFrom, to: thirtyTo } = alertRanges(today).performance
  const [period, setPeriod] = useState('30d')
  const [start, setStart] = useState(thirtyFrom)
  const [end, setEnd] = useState(today)
  const [branchSel, setBranchSel] = useState<number | undefined>()
  const [strategy, setStrategy] = useState('Todas')
  const [by, setBy] = useState<GroupBy>('channel')
  const branch = scope.canPick ? (branchSel ?? scope.fallback) : (profile?.branch_id ?? undefined)
  const from = period === '30d' ? thirtyFrom : period === 'mes' ? `${today.slice(0, 7)}-01` : start
  const to = period === '30d' ? thirtyTo : period === 'rango' ? (end < from ? from : end) : today
  const performance = usePerformance(from, to, branch)
  const data = performance.data
  const filtered = (data?.rows ?? []).filter((r) => strategy === 'Todas' || r.strategy === strategy)
  const rows = sortRows(groupRows(filtered, by))
  const views: { value: GroupBy; label: string }[] = [
    { value: 'channel', label: 'Canal' },
    { value: 'subchannel', label: 'Subcanal' },
    ...(scope.canPick ? [{ value: 'branch' as const, label: 'Sucursal' }] : []),
  ]
  const branchName =
    branches.data?.find((b) => b.id === branch)?.name ?? (scope.canPick ? 'Todas las sucursales' : undefined)

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6">
      <PageTitle title="Rendimiento" subtitle={branchName} />
      {data && !data.mature && (
        <p className="rounded-2xl bg-gold/10 p-4 text-gold-dark">{maturity(data).label}</p>
      )}
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Período
          <select className={inputCls} value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="30d">Últimos 30 días</option>
            <option value="mes">Este mes</option>
            <option value="rango">Rango</option>
          </select>
        </label>
        {period === 'rango' && (
          <>
            <label className="flex min-w-0 flex-col gap-1 text-sm">
              Desde
              <input
                className={inputCls}
                type="date"
                value={start}
                onChange={(e) => e.target.value && setStart(e.target.value)}
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-sm">
              Hasta
              <input
                className={inputCls}
                type="date"
                min={from}
                value={to}
                onChange={(e) => e.target.value && setEnd(e.target.value)}
              />
            </label>
          </>
        )}
        {scope.canPick && (
          <label className="flex flex-col gap-1 text-sm">
            Sucursal
            <select
              className={inputCls}
              value={branch ?? ''}
              onChange={(e) => setBranchSel(e.target.value ? Number(e.target.value) : undefined)}
            >
              {scope.allowAll && <option value="">Todas las sucursales</option>}
              {scope.options?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">
          Estrategia
          <select className={inputCls} value={strategy} onChange={(e) => setStrategy(e.target.value)}>
            {['Todas', 'Tienda', 'Calle'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <div
        className="flex min-w-0 items-center overflow-x-auto border-b border-ink/10"
        role="tablist"
        aria-label="Ver por"
      >
        <span className="shrink-0 pr-2 text-sm text-ink/60">Ver por</span>
        {views.map((v) => (
          <button
            key={v.value}
            id={`performance-tab-${v.value}`}
            type="button"
            role="tab"
            aria-selected={by === v.value}
            aria-controls="performance-table"
            tabIndex={by === v.value ? 0 : -1}
            onClick={() => setBy(v.value)}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
              e.preventDefault()
              const index = views.findIndex((v) => v.value === by)
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? views.length - 1
                    : (index + (e.key === 'ArrowRight' ? 1 : -1) + views.length) % views.length
              const view = views[next]
              if (!view) return
              setBy(view.value)
              document.getElementById(`performance-tab-${view.value}`)?.focus()
            }}
            className={`min-h-11 shrink-0 border-b-2 px-3 py-3 text-sm ${by === v.value ? 'border-gold font-bold' : 'border-transparent text-ink/60'}`}
          >
            {v.label}
          </button>
        ))}
      </div>
      {performance.isError ? (
        <p role="alert" className="text-rb-red">
          No se pudo cargar el rendimiento. {performance.error.message}
        </p>
      ) : !data ? (
        <p className="text-ink/50">Cargando…</p>
      ) : (
        <>
          {profile?.role === 'field_supervisor' ? (
            <Alerts rows={filtered} today={today} mature={data.mature} />
          ) : (
            <MonthlyAlerts rows={filtered} today={today} mature={data.mature} to={to} branch={branch} />
          )}
          <div
            id="performance-table"
            role="tabpanel"
            aria-labelledby={`performance-tab-${by}`}
            className="min-w-0"
          >
            <Card
              title="Ventas por turno"
              className="min-w-0"
              subtitle="Ventas dentro de los 30 días de captación · pocos datos: menos de 20 captados"
            >
              {!rows.length ? (
                <p className="text-ink/60">Sin datos en el período.</p>
              ) : (
                <div
                  className="max-w-full overflow-x-auto"
                  tabIndex={0}
                  role="region"
                  aria-label="Tabla de rendimiento con desplazamiento horizontal"
                >
                  <table className="w-full min-w-max text-left text-sm tabular-nums">
                    <thead>
                      <tr className="border-b border-ink/10 text-ink/60">
                        {[
                          views.find((v) => v.value === by)?.label ?? 'Canal',
                          'Turnos',
                          'Captados',
                          'Ventas',
                          'Ventas por turno',
                          'Conversión',
                          'Días a venta',
                          'Madurando',
                          'Última vez',
                          'Uso',
                          'Cumplimiento',
                        ].map((h, i) => (
                          <th
                            key={h}
                            scope="col"
                            className={`px-3 py-2 ${i === 0 ? 'sticky left-0 z-10 bg-white' : ''}`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const rate = rates(r)
                        const cells = [
                          r.person_shifts.toFixed(2),
                          r.captures,
                          r.sales,
                          rate.enough ? (rate.salesPerShift?.toFixed(2) ?? '—') : 'pocos datos',
                          rate.enough ? `${rate.conversion} %` : 'pocos datos',
                          r.median_days_to_sale === null
                            ? '—'
                            : `${r.source_rows > 1 ? '≈' : ''}${r.median_days_to_sale}`,
                          r.maturing,
                          r.last_used ? shortDate(r.last_used) : '—',
                          `${r.uses_previous} → ${r.uses_recent}${r.uses_recent < r.uses_previous ? ' ↓' : r.uses_recent > r.uses_previous ? ' ↑' : ''}`,
                          r.goal !== null && r.goal > 0
                            ? `${r.result ?? 0}/${r.goal} · ${Math.round((100 * (r.result ?? 0)) / r.goal)} %`
                            : '—',
                        ]
                        return (
                          <tr
                            key={`${r.branch_id}|${r.strategy}|${r.channel_id}|${r.subchannel_id}`}
                            className="border-b border-ink/5"
                          >
                            <th
                              scope="row"
                              className="sticky left-0 z-10 max-w-48 whitespace-normal bg-white px-3 py-3 font-semibold"
                            >
                              {by === 'branch'
                                ? r.branch_name
                                : by === 'subchannel'
                                  ? (r.subchannel ?? `${r.channel} · Sin subcanal`)
                                  : r.channel}
                              <span className="block text-xs font-normal text-ink/50">
                                {by === 'branch'
                                  ? r.channel
                                  : `${r.strategy} · ${r.branch_name}${by === 'subchannel' && r.subchannel ? ` · ${r.channel}` : ''}`}
                              </span>
                            </th>
                            {cells.map((cell, i) => (
                              <td key={i} className="whitespace-nowrap px-3 py-3">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </main>
  )
}
