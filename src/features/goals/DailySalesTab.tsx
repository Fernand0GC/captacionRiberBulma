import { Fragment, useState } from 'react'
import { Card } from '@/features/dashboard/charts'
import { laPazDate } from '@/lib/dates'
import { DAY_CLOSED_MESSAGE } from '@/lib/errors'
import { digits, NUMERIC_INPUT } from '@/lib/numeric'
import { Button } from '@/ui/Button'
import { useToast } from '@/ui/Toast'
import { useDailySales, useSaveDailySales, type DailySalesShift, type SalesShift } from './api'
import {
  auditText,
  dayTotals,
  emptyUnits,
  SALES_KEYS,
  SALES_LINES,
  SALES_LINE_LABEL,
  salesKey,
  unitsTotal,
  type SalesKey,
  type SalesLine,
} from './sales'
import { inputCls } from './styles'

function ShiftCard({
  branch,
  day,
  shift,
  saved,
  canEdit,
}: {
  branch: number
  day: string
  shift: SalesShift
  saved: DailySalesShift | null
  canEdit: boolean
}) {
  const [draft, setDraft] = useState<Partial<Record<SalesKey, string>> | null>(null)
  const save = useSaveDailySales(branch, day)
  const toast = useToast()
  const title = shift === 'morning' ? 'Mañana' : 'Tarde'
  const label = shift === 'morning' ? 'mañana' : 'tarde'
  const units = { ...(saved?.units ?? emptyUnits()) }
  for (const key of SALES_KEYS) {
    if (draft?.[key] !== undefined) units[key] = Number(draft[key])
  }
  const disabled = !canEdit || save.isPending
  const audit = auditText(saved)

  const submit = async (remove: boolean) => {
    if (remove && !window.confirm(`¿Quitar las ventas de la ${label}?`)) return
    try {
      await save.mutateAsync({ shift, units: remove ? null : units })
      setDraft(null)
      toast(remove ? `✓ Ventas de la ${label} quitadas` : `✓ Ventas de la ${label} guardadas`, 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <Card title={title} className="min-w-0">
      <div className="grid min-w-0 grid-cols-2 gap-2">
        {SALES_LINES.map((line) => (
          <Fragment key={line}>
            <p className="col-span-2 mt-2 text-sm font-semibold text-ink">{SALES_LINE_LABEL[line]}</p>
            {(['credit', 'cash'] as const).map((payment) => {
              const key = salesKey(line, payment)
              return (
                <label key={key} className="flex min-w-0 flex-col gap-1 text-sm text-ink/70">
                  {payment === 'credit' ? 'Crédito' : 'Contado'}
                  <input
                    {...NUMERIC_INPUT}
                    aria-label={`${title} ${SALES_LINE_LABEL[line]} ${payment === 'credit' ? 'crédito' : 'contado'}`}
                    className={`${inputCls} min-w-0 disabled:opacity-60`}
                    disabled={disabled}
                    placeholder="0"
                    value={draft?.[key] ?? saved?.units[key] ?? ''}
                    onChange={(e) => setDraft((d) => ({ ...d, [key]: digits(e.target.value) }))}
                  />
                </label>
              )
            })}
          </Fragment>
        ))}
      </div>
      <p className="text-xl font-bold tabular-nums text-ink" aria-live="polite">
        Ventas de la {label}: {unitsTotal(units)}
      </p>
      {!saved && !draft && <p className="text-sm text-ink/60">Sin cargar</p>}
      {audit && <p className="text-xs text-ink/60">{audit}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled} onClick={() => void submit(false)}>
          Guardar {label}
        </Button>
        {saved && (
          <Button variant="secondary" disabled={disabled} onClick={() => void submit(true)}>
            Quitar
          </Button>
        )}
      </div>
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
              <th
                key={heading}
                scope="col"
                className={`py-2 pr-2 font-semibold ${width}`}
              >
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

export function DailySalesTab({ branch }: { branch: number }) {
  const today = laPazDate(new Date())
  const [day, setDay] = useState(today)
  const sales = useDailySales(branch, day)
  const data = sales.data
  const totals = dayTotals(data?.shifts.morning?.units ?? null, data?.shifts.afternoon?.units ?? null)

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <label className="flex max-w-xs flex-col gap-1 text-sm font-semibold text-ink/70">
        Día
        <input
          type="date"
          max={today}
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className={inputCls}
        />
      </label>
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
                branch={branch}
                day={day}
                shift={shift}
                saved={data.shifts[shift]}
                canEdit={data.can_edit && !sales.isError}
              />
            ))}
          </div>
          <Card title="Total del día" className="min-w-0">
            <TotalsTable lines={totals.lines} />
            <p className="text-sm tabular-nums text-ink/70">
              Mañana {totals.morning} · Tarde {totals.afternoon}
            </p>
          </Card>
          <Card title="Acumulado del mes" subtitle="Desde el día 1 hasta el día elegido" className="min-w-0">
            <TotalsTable lines={data.month} />
          </Card>
        </>
      )}
    </div>
  )
}
