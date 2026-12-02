import { Fragment, useState } from 'react'
import type { Assignment } from './api'
import { rateText, strategySummary, type ExecutionStatus, type SummaryCounts } from './logic'

export type SummarySelection = { strategy?: string; channel?: string; status: ExecutionStatus }

export const EXECUTION_LABEL: Record<ExecutionStatus, string> = {
  done: 'Realizadas',
  not_done: 'No realizadas',
  pending: 'Pendientes',
}

const COUNTS = [
  { key: 'done', status: 'done' },
  { key: 'notDone', status: 'not_done' },
  { key: 'pending', status: 'pending' },
] as const

export function StrategySummary({
  rows,
  today,
  onSelect,
}: {
  rows: Assignment[]
  today: string
  onSelect: (selection: SummarySelection) => void
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const summary = strategySummary(rows, today)
  if (!rows.length) return null

  function toggle(strategy: string) {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(strategy)) next.delete(strategy)
      else next.add(strategy)
      return next
    })
  }

  function cells(counts: SummaryCounts, strategy?: string, channel?: string) {
    const scope = [strategy ?? 'Total', channel].filter(Boolean).join(' · ')
    return (
      <>
        {COUNTS.map(({ key, status }) => (
          <td key={key} className="min-w-0 px-3 py-2 tabular-nums sm:text-right">
            <span className="block text-xs font-normal text-ink/60 sm:hidden">{EXECUTION_LABEL[status]}</span>
            <span
              className={
                status === 'done'
                  ? 'text-emerald-700'
                  : status === 'not_done' && counts[key] > 0
                    ? 'text-rb-red'
                    : ''
              }
            >
              {counts[key] > 0 ? (
                <button
                  type="button"
                  aria-label={`${scope} · ${EXECUTION_LABEL[status]}: ${counts[key]}`}
                  onClick={() => onSelect({ strategy, channel, status })}
                  className="min-h-9 min-w-9 rounded-lg underline decoration-dotted underline-offset-4 hover:bg-sand focus-visible:outline-offset-2"
                >
                  {counts[key]}
                </button>
              ) : (
                <span className="inline-block py-2">0</span>
              )}
            </span>
          </td>
        ))}
        <td className="min-w-0 px-3 py-2 tabular-nums sm:text-right">
          <span className="block text-xs font-normal text-ink/60 sm:hidden">% realizado</span>
          <span className="inline-block py-2">{rateText(counts.rate)}</span>
        </td>
      </>
    )
  }

  const rowClass = 'grid grid-cols-2 rounded-2xl bg-sand/40 sm:table-row sm:bg-transparent'
  return (
    <section
      data-testid="strategy-summary"
      aria-label="Resumen por estrategia"
      className="min-w-0 rounded-3xl bg-white p-3 shadow-sm ring-1 ring-ink/5"
    >
      <h2 className="mb-3 font-display text-lg font-semibold">Resumen por estrategia</h2>
      <table className="block w-full text-left text-sm sm:table">
        <thead className="hidden text-xs text-ink/60 sm:table-header-group">
          <tr>
            <th scope="col" className="px-3 py-2">
              Estrategia
            </th>
            {['Realizadas', 'No realizadas', 'Pendientes', '% realizado'].map((label) => (
              <th key={label} scope="col" className="px-3 py-2 text-right">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="flex flex-col gap-2 sm:table-row-group sm:divide-y sm:divide-ink/5">
          {summary.rows.map((row) => (
            <Fragment key={row.strategy}>
              <tr data-testid={`summary-${row.strategy}`} className={rowClass}>
                <th scope="row" className="col-span-2 min-w-0 px-3 py-2">
                  <button
                    type="button"
                    aria-expanded={expanded.has(row.strategy)}
                    onClick={() => toggle(row.strategy)}
                    className="min-h-9 max-w-full break-words text-left"
                  >
                    <span aria-hidden>{expanded.has(row.strategy) ? '▾' : '▸'} </span>
                    {row.strategy}
                  </button>
                </th>
                {cells(row, row.strategy)}
              </tr>
              {expanded.has(row.strategy) &&
                row.channels.map((channel) => (
                  <tr key={channel.channel} className={`${rowClass} ml-3 sm:ml-0`}>
                    <th scope="row" className="col-span-2 min-w-0 break-words py-2 pl-6 pr-3 font-normal">
                      {channel.channel}
                    </th>
                    {cells(channel, row.strategy, channel.channel)}
                  </tr>
                ))}
            </Fragment>
          ))}
          <tr className={`${rowClass} font-bold`}>
            <th scope="row" className="col-span-2 px-3 py-2">
              Total
            </th>
            {cells(summary.total)}
          </tr>
        </tbody>
      </table>
    </section>
  )
}
