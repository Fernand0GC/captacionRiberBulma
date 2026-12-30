import { channelTotals, type ChannelOption } from './channelSplit'
import { useState } from 'react'
import { Card, SERIES } from '@/features/dashboard/charts'
import { laPazDate } from '@/lib/dates'
import { DAY_CLOSED_MESSAGE } from '@/lib/errors'
import { Button } from '@/ui/Button'
import { useDailySales, type DailySalesShift } from './api'
import {
  auditText,
  dayTotals,
  goalProgress,
  nextShift,
  removableShift,
  shiftReport,
  SALES_LINES,
  SALES_LINE_LABEL,
  type Shift,
  type SalesLine,
} from './sales'
import { SalesDialog } from './SalesDialog'
import { HeldUnits } from './HeldUnits'
import { inputCls } from './styles'

function ShiftCard({
  shift,
  saved,
  canEdit,
  options,
  onCorrect,
}: {
  shift: Shift
  saved: DailySalesShift | null
  options: ChannelOption[]
  canEdit: boolean
  onCorrect: () => void
}) {
  const report = saved ? shiftReport(shift, saved.units) : null
  const channels = saved ? channelTotals([saved.units], [saved.channels], options) : null
  return (
    <Card title={shift === 'morning' ? 'Mañana' : 'Tarde'} className="min-w-0">
      {report ? (
        <>
          <p className="text-xl font-bold tabular-nums text-ink">
            {report.title}: {report.total}
          </p>
          {shift === 'afternoon' && saved?.full_day ? (
            <p className="text-sm text-ink/70">Incluida en la mañana (día completo)</p>
          ) : (
            <div className="flex flex-col gap-2 text-sm text-ink">
              {report.rows.map((row) => (
                <p key={row.key} className="flex min-w-0 justify-between gap-3">
                  <span className="min-w-0 break-words">{row.label}:</span>
                  <span className="shrink-0 tabular-nums">{row.value}</span>
                </p>
              ))}
              {!!channels?.rows.length && (
                <>
                  <p className="font-semibold">POR MEDIO:</p>
                  {channels.rows.map((row) => (
                    <p key={row.id}>
                      {row.name.toUpperCase()}: {row.units}
                    </p>
                  ))}
                  {channels.unknown > 0 && <p>SIN IDENTIFICAR: {channels.unknown}</p>}
                </>
              )}
            </div>
          )}
          <p className="text-xs text-ink/60">{auditText(saved)}</p>
          {canEdit && (
            <Button variant="secondary" onClick={onCorrect}>
              Corregir
            </Button>
          )}
        </>
      ) : (
        <p className="text-sm text-ink/60">Sin cargar</p>
      )}
    </Card>
  )
}

function TotalsTable({ lines }: { lines: Record<SalesLine, { credit: number; cash: number }> }) {
  const credit = SALES_LINES.reduce((sum, line) => sum + lines[line].credit, 0)
  const cash = SALES_LINES.reduce((sum, line) => sum + lines[line].cash, 0)
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full table-fixed text-left text-sm tabular-nums">
        <thead>
          <tr className="border-b border-ink/10 text-ink/60">
            {[
              { heading: 'Línea', width: '' },
              { heading: 'Crédito', width: 'w-16 text-right' },
              { heading: 'Contado', width: 'w-16 text-right' },
              { heading: 'Total', width: 'w-14 text-right' },
            ].map(({ heading, width }) => (
              <th key={heading} scope="col" className={`py-2 pr-2 font-semibold ${width}`}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SALES_LINES.map((line) => (
            <tr key={line} className="border-b border-ink/5">
              <th scope="row" className="break-words py-2 pr-2 font-normal [overflow-wrap:anywhere]">
                {SALES_LINE_LABEL[line]}
              </th>
              <td className="py-2 pr-2 text-right">{lines[line].credit}</td>
              <td className="py-2 pr-2 text-right">{lines[line].cash}</td>
              <td className="py-2 pr-2 text-right">{lines[line].credit + lines[line].cash}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-bold">
            <th scope="row" className="py-2 pr-2">
              Total
            </th>
            <td className="py-2 pr-2 text-right">{credit}</td>
            <td className="py-2 pr-2 text-right">{cash}</td>
            <td className="py-2 pr-2 text-right">{credit + cash}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

export function DailySalesTab({
  branch,
  branchName,
  day,
  setDay,
}: {
  branch: number
  branchName: string
  day: string
  setDay: (day: string) => void
}) {
  const today = laPazDate(new Date())
  const [dialogShift, setDialogShift] = useState<Shift | null>(null)
  const sales = useDailySales(branch, day)
  const data = sales.data
  const next = data ? nextShift(data.shifts) : null
  const totals = dayTotals(data?.shifts.morning?.units ?? null, data?.shifts.afternoon?.units ?? null)

  const shifts = Object.values(data?.shifts ?? {}).filter((s): s is DailySalesShift => s !== null)
  const channels = channelTotals(
    shifts.map((s) => s.units),
    shifts.map((s) => s.channels),
    data?.channel_options ?? [],
  )
  const progress = goalProgress(data?.day_goal ?? null, totals.total)

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        <label className="flex max-w-xs flex-col gap-1 text-sm font-semibold text-ink/70">
          Día
          <input
            type="date"
            max={today}
            value={day}
            onChange={(e) => {
              if (e.target.value) {
                setDay(e.target.value)
                setDialogShift(null)
              }
            }}
            className={inputCls}
          />
        </label>
        {data?.can_edit && next && !sales.isError && (
          <Button onClick={() => setDialogShift(next)}>Registrar ventas</Button>
        )}
      </div>
      {sales.isError && (
        <p role="alert" className="text-rb-red">
          {sales.error.message}
        </p>
      )}
      {!data ? (
        <p className="text-ink/60">{sales.isError ? 'No se pudieron cargar las ventas.' : 'Cargando…'}</p>
      ) : (
        <>
          {!data.can_edit && (
            <p role="status" className="rounded-2xl bg-gold/15 p-3 text-sm text-ink">
              {DAY_CLOSED_MESSAGE}
            </p>
          )}
          <div className="grid min-w-0 gap-5 md:grid-cols-2">
            {(['morning', 'afternoon'] as const).map((shift) => (
              <ShiftCard
                key={`${branch}|${day}|${shift}`}
                shift={shift}
                options={data.channel_options}
                saved={data.shifts[shift]}
                canEdit={data.can_edit && !sales.isError}
                onCorrect={() => setDialogShift(shift)}
              />
            ))}
          </div>
          <HeldUnits key={`${branch}|${day}`} branch={branch} day={day} />
          {dialogShift && (
            <SalesDialog
              key={`${branch}|${day}|${dialogShift}`}
              branch={branch}
              branchName={branchName}
              day={day}
              shift={dialogShift}
              saved={data.shifts[dialogShift]}
              options={data.channel_options}
              removable={removableShift(data.shifts) === dialogShift}
              onClose={() => setDialogShift(null)}
            />
          )}
          <Card title="Total del día" className="min-w-0">
            <TotalsTable lines={totals.lines} />
            <div className="text-sm text-ink">
              <p className="font-semibold">Por medio</p>
              {channels.rows.map((row) => (
                <p key={row.id}>
                  {row.name}: {row.units}
                </p>
              ))}
              <p>Sin identificar: {channels.unknown}</p>
            </div>
            <p className="text-sm tabular-nums text-ink/70">
              Mañana {totals.morning} · Tarde {totals.afternoon}
            </p>
          </Card>
          <Card title="Meta del día" className="min-w-0">
            {progress ? (
              <>
                <p className="text-sm tabular-nums text-ink">
                  Meta del día: {data.day_goal} · Vendido: {totals.total} · Avance: {progress.pct} %
                </p>
                <div
                  className="h-2.5 w-full rounded-full bg-ink/8"
                  role="progressbar"
                  aria-label="Avance de ventas del día"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, progress.pct)}
                  aria-valuetext={`${progress.pct} %`}
                >
                  <div
                    className="h-2.5 rounded-full"
                    style={{
                      width: `${Math.min(100, progress.pct)}%`,
                      background: progress.remaining === 0 ? '#15803d' : SERIES,
                    }}
                  />
                </div>
                <p
                  className={`text-xs tabular-nums ${progress.remaining === 0 ? 'text-emerald-700' : 'text-ink/45'}`}
                >
                  {progress.over > 0 ? `Superada por ${progress.over}` : `Faltan ${progress.remaining}`}
                </p>
              </>
            ) : (
              <p className="text-sm text-ink/45">Sin meta del día</p>
            )}
          </Card>
          <Card title="Acumulado del mes" subtitle="Desde el día 1 hasta el día elegido" className="min-w-0">
            <TotalsTable lines={data.month} />
          </Card>
        </>
      )}
    </div>
  )
}
