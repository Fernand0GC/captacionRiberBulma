import { useState } from 'react'
import { fmtBs, fmtDuration, periodRange, plural, summarize, type Outing, type Period } from './outings'

export function OutingsSummary({ outings, today }: { outings: Outing[]; today: string }) {
  const [period, setPeriod] = useState<Period>('today')
  const summary = summarize(outings, periodRange(period, today))
  const figures = [
    ['outings', 'Salidas', summary.outings],
    ['minutes', 'Horas', fmtDuration(summary.minutes)],
    ['paid', 'Pagado', fmtBs(summary.paid)],
    ['captures', 'Captados', summary.captures],
    ['costPerCapture', 'Por captado', summary.costPerCapture === null ? '—' : fmtBs(summary.costPerCapture)],
  ] as const
  return (
    <section className="min-w-0 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-ink/5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Resumen</h2>
        <div role="tablist" aria-label="Período del resumen" className="flex gap-1 rounded-full bg-sand p-1">
          {(
            [
              ['today', 'Hoy'],
              ['week', 'Semana'],
              ['month', 'Mes'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={period === value}
              onClick={() => setPeriod(value)}
              className={`min-h-10 rounded-full px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-gold ${period === value ? 'bg-ink text-gold-light' : 'text-ink/60'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {summary.outings === 0 ? (
        <p className="text-sm text-ink/60">Sin salidas registradas en este período.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {figures.map(([key, label, value], i) => (
              <div key={key} className={`min-w-0 ${i === 4 ? 'col-span-2 sm:col-span-1' : ''}`}>
                <p data-testid={`summary-${key}`} className="text-xl font-bold break-words tabular-nums">
                  {value}
                </p>
                <p className="text-sm text-ink/55">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-ink/60">
            {plural(summary.volunteers, 'volantera', 'volanteras')}
            {summary.capturesPerHour !== null &&
              ` · ${String(summary.capturesPerHour).replace('.', ',')} captados por hora`}
          </p>
        </>
      )}
    </section>
  )
}
