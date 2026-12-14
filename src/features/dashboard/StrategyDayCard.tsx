import { useState } from 'react'
import { useBranchScope } from '@/features/auth/useBranchScope'
import { periodRange, type Period } from '@/features/prospects/search'
import { laPazDate } from '@/lib/dates'
import { Dialog } from '@/ui/Dialog'
import { useStrategyPending, useStrategyReport, type StrategyPendingFilter } from './api'
import { Card } from './charts'
import { mediaText, supportText, unmappedText } from './officialSales'
import { buildReport, goalCell, loadNotice, pctText, rangeLabel, salesCell, salesFooter, shiftLabel, tasksCell,
  type Detail, type Metrics, type ReportChannel } from './strategyReport'

const periods: [Period, string][] = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7d', '7 días'], ['mes', 'Este mes'], ['rango', 'Rango']]
const details: [Detail, string][] = [['total', 'Total'], ['shift', 'Por turno'], ['branch', 'Por sucursal']]
const buttonClass = (active: boolean) => `min-h-9 rounded-full px-4 text-sm font-semibold ${active ? 'bg-ink text-gold-light' : 'text-ink/60'}`
type PendingSelection = StrategyPendingFilter & { title: string }

// Shared desktop widths keep strategy groups and the grand total aligned.
const reportColumns = (
  <colgroup className="hidden lg:table-column-group">
    <col className="w-[24%]" />
    <col className="w-[16%]" />
    <col className="w-[10%]" />
    <col className="w-[12%]" />
    <col className="w-[12%]" />
    <col className="w-[11%]" />
    <col className="w-[15%]" />
  </colgroup>
)

export function StrategyDayCard({ branch, canPick }: { branch?: number; canPick: boolean }) {
  const scope = useBranchScope()
  // undefined means the panel still owns the selection; an object also preserves an explicit "all" choice.
  const [ownBranch, setOwnBranch] = useState<{ value?: number }>()
  const selectedBranch = ownBranch ? ownBranch.value : branch
  const [period, setPeriod] = useState<Period>('hoy')
  const today = laPazDate(new Date())
  const [since, setSince] = useState(today)
  const [until, setUntil] = useState(today)
  const { from, to } = periodRange({ periodo: period, desde: since, hasta: until })
  const [selectedDetail, setDetail] = useState<Detail>('total')
  const report = useStrategyReport(from, to, selectedBranch)
  const data = report.data
  const canGroupBranch = selectedBranch === undefined && (data?.branches.length ?? 0) > 1
  const detail = selectedDetail === 'branch' && !canGroupBranch ? 'total' : selectedDetail
  // Reset the selection itself so it does not return unexpectedly when the scope changes back.
  if (selectedDetail === 'branch' && !canGroupBranch) setDetail('total')
  const view = data ? buildReport(data, detail) : undefined
  const [pending, setPending] = useState<PendingSelection | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  const invalidRange = period === 'rango' && until < since

  function openPending(row: ReportChannel, channelName: string, child: boolean) {
    setPending({ from, to, branch: row.branchId ?? selectedBranch, channel: row.channelId, shift: row.shift,
      title: `Tareas no hechas · ${channelName}${child ? ` · ${row.label}` : ''}` })
  }
  async function download() {
    if (!data) return
    setExporting(true)
    setExportError(false)
    try {
      const { exportStrategies } = await import('./exportStrategies')
      await exportStrategies(data, selectedBranch)
    } catch { setExportError(true) }
    finally { setExporting(false) }
  }
  function metricRow(row: Metrics, label: string, key: string, channel?: ReportChannel, child = false, channelName = label) {
    return (
      <tr key={key} className={`border-b border-ink/5 ${child ? 'text-ink/60' : channel ? '' : 'font-bold'}`}>
        <th scope="row" className={`py-2.5 pr-3 text-left ${child ? 'pl-6 font-normal' : ''}`}>{label}</th>
        <td className="px-3 py-2.5 text-right tabular-nums">
          {channel && row.done < row.tasks ? (
            <button type="button" className="min-h-9 underline underline-offset-4"
              aria-label={`Ver tareas no hechas de ${channelName}${child ? ` · ${label}` : ''}`}
              onClick={() => openPending(channel, channelName, child)}>{tasksCell(row.done, row.tasks)}</button>
          ) : tasksCell(row.done, row.tasks)}
        </td>
        <td className="px-3 py-2.5 text-right tabular-nums">{row.captures ?? '—'}</td>
        <td className="px-3 py-2.5 text-right tabular-nums">{goalCell(row.goal, row.goalPct)}</td>
        <td className="px-3 py-2.5 text-right tabular-nums">{salesCell(row.sales, channel?.salesState ?? { status: 'ok', pending: 0 })}</td>
        <td className="px-3 py-2.5 text-right tabular-nums">{pctText(row.conversion)}</td>
        <td className="hidden px-3 py-2.5 text-ink/60 lg:table-cell lg:whitespace-normal lg:[overflow-wrap:anywhere]">{channel && !child ? mediaText(channel.media) : ''}</td>
      </tr>
    )
  }
  const headings = (
    <thead><tr className="border-b border-ink/10 text-ink/50">
      {['Canal', 'Tareas', 'Captados', 'Meta', 'Ventas', 'Conversión', 'Medio que suma'].map((label, i) => (
        <th key={label} scope="col" className={`px-3 py-2 font-semibold ${i === 6 ? 'hidden text-left lg:table-cell' : i === 0 ? 'text-left' : 'text-right'}`}>{label}</th>
      ))}
    </tr></thead>
  )
  return (
    <Card title="Estrategias" className="min-w-0"
      subtitle={`Qué se hizo según la Planificación y cuántas ventas cargadas trajo el medio de cada estrategia · ${rangeLabel(from, to)}`}
      actions={<button type="button" className={buttonClass(false)} disabled={!data || exporting || invalidRange} onClick={() => void download()}>{exporting ? 'Exportando…' : 'Excel'}</button>}>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {canPick && scope.canPick && (
          <select aria-label="Sucursal de las estrategias" className="min-h-10 max-w-full rounded-xl bg-white px-3 text-ink ring-1 ring-ink/10"
            value={selectedBranch ?? ''} onChange={(e) => setOwnBranch({ value: e.target.value ? Number(e.target.value) : undefined })}>
            {scope.salesAll && <option value="">{scope.allLabel}</option>}
            {scope.options?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <div role="group" aria-label="Período de las estrategias" className="flex max-w-full flex-wrap gap-1 rounded-2xl bg-white p-1 ring-1 ring-ink/10">
          {periods.map(([value, label]) => <button key={value} type="button" aria-pressed={period === value} className={buttonClass(period === value)} onClick={() => setPeriod(value)}>{label}</button>)}
        </div>
        {period === 'rango' && <div className="flex max-w-full flex-wrap gap-2">
          <input type="date" aria-label="Desde de las estrategias" max={today} value={since} onChange={(e) => setSince(e.target.value || today)} className="min-w-0 max-w-full rounded-xl bg-white p-2 text-ink ring-1 ring-ink/10" />
          <input type="date" aria-label="Hasta de las estrategias" max={today} value={until} onChange={(e) => setUntil(e.target.value || today)} className="min-w-0 max-w-full rounded-xl bg-white p-2 text-ink ring-1 ring-ink/10" />
        </div>}
        <div role="group" aria-label="Detalle de las estrategias" className="flex max-w-full flex-wrap gap-1 rounded-2xl bg-white p-1 ring-1 ring-ink/10">
          {details.filter(([value]) => value !== 'branch' || canGroupBranch).map(([value, label]) => <button key={value} type="button" aria-pressed={detail === value} className={buttonClass(detail === value)} onClick={() => setDetail(value)}>{label}</button>)}
        </div>
      </div>
      {exportError && <p role="alert" className="text-rb-red">No se pudo descargar el Excel.</p>}
      {invalidRange ? <p role="alert" className="text-rb-red">Hasta debe ser igual o posterior a Desde.</p>
        : report.isError ? <p role="alert" className="text-rb-red">No se pudo cargar las estrategias.</p>
          : !view ? <p className="text-ink/45">Cargando…</p> : <>
            {view.empty ? <p className="text-ink/45">No hay tareas planificadas ni ventas cargadas en este período.</p> : <>
              {view.strategies.map((strategy) => <div key={strategy.id} className="min-w-0 overflow-x-auto">
                <table className="w-full text-left text-sm lg:table-fixed">
                  <caption className="pb-2 text-left font-semibold uppercase text-ink">{strategy.name.toUpperCase()}</caption>
                  {reportColumns}
                  {headings}
                  <tbody>
                    {strategy.channels.flatMap((c) => [metricRow(c, c.label, String(c.channelId), c),
                      ...c.children.map((child) => metricRow(child, child.label, `${c.channelId}-${child.shift ?? child.branchId}`, child, true, c.label))])}
                    {metricRow(strategy.subtotal, `Total ${strategy.name.toUpperCase()}`, 'subtotal')}
                  </tbody>
                </table>
              </div>)}
              <div className="min-w-0 overflow-x-auto"><table className="w-full text-left text-sm lg:table-fixed">
                {reportColumns}
                {headings}<tbody>{metricRow(view.total, 'Total general', 'total')}</tbody>
              </table></div>
            </>}
            {view.support.channels > 0 && <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-ink/5 p-3 text-sm text-ink/60">
              <span>{supportText(view.support.channels)}</span><span>{view.support.tasks} tareas</span>
            </div>}
            <p className="text-sm text-ink/60">{salesFooter(view)}</p>
            {view.unmapped.length > 0 && <p className="text-sm text-ink/60">{unmappedText(view.unmapped)}</p>}
            {loadNotice(view) && <p className="text-sm text-rb-red">{loadNotice(view)}</p>}
            <p className="text-xs text-ink/50">Las ventas se atribuyen por el medio que eligió la sucursal; una venta del día puede venir de captados de días anteriores.</p>
          </>}
      <Dialog open={!!pending} onOpenChange={(open) => { if (!open) setPending(null) }} title={pending?.title ?? 'Tareas no hechas'} size="xl">
        {pending && <PendingTasks filter={pending} />}
        <button type="button" className={`mt-4 ${buttonClass(false)}`} onClick={() => setPending(null)}>Cerrar</button>
      </Dialog>
    </Card>
  )
}

function PendingTasks({ filter }: { filter: StrategyPendingFilter }) {
  const query = useStrategyPending(filter, true)
  if (query.isError) return <p role="alert" className="text-rb-red">No se pudo cargar las tareas no hechas.</p>
  if (!query.data) return <p className="text-ink/60">Cargando…</p>
  const multiDay = filter.from !== filter.to
  return <>
    <div className="overflow-x-auto text-ink"><table className="w-full text-left text-sm">
      <thead><tr>{[...(multiDay ? ['Fecha'] : []), 'Sucursal', 'Turno', 'Horario', 'Persona', 'Subcanal', 'Meta'].map((label) =>
        <th key={label} scope="col" className="whitespace-nowrap p-2">{label}</th>)}</tr></thead>
      <tbody>{query.data.rows.map((r) => <tr key={r.id} className="border-t border-ink/10">
        {multiDay && <td className="whitespace-nowrap p-2">{r.work_date.split('-').reverse().join('/')}</td>}
        <td className="p-2">{r.branch}</td><td className="p-2">{shiftLabel(r.shift)}</td>
        <td className="whitespace-nowrap p-2">{r.start_time && r.end_time ? `${r.start_time}–${r.end_time}` : '—'}</td>
        <td className="p-2">{r.person}</td><td className="p-2">{r.subchannel ?? '—'}</td><td className="p-2">{r.goal ?? '—'}</td>
      </tr>)}</tbody>
    </table></div>
    {query.data.total === 0 && <p className="text-ink/60">No hay tareas no hechas.</p>}
    {query.data.total > 500 && <p className="mt-3 text-ink/60">Se muestran 500 de {query.data.total}</p>}
  </>
}
