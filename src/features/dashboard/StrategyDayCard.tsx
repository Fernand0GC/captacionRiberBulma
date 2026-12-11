import { useState } from 'react'
import { laPazDate } from '@/lib/dates'
import { useStrategyDay } from './api'
import { Card } from './charts'
import { mediaText, strategyDayOptions, supportText, tasksText, unmappedText } from './officialSales'

export function StrategyDayCard({ branch }: { branch?: number }) {
  const [selected, setSelected] = useState(0)
  const options = strategyDayOptions(laPazDate(new Date()))
  const day = options[selected]!.day
  const strategy = useStrategyDay(day, branch)
  const data = strategy.data
  const empty = data && !data.strategies.length && !data.support.tasks && !data.sales_total && !data.with_channel

  return (
    <Card
      title="Estrategias del día"
      subtitle="Qué se hizo según la Planificación y cuántas ventas cargadas trajo el medio de cada estrategia"
      className="min-w-0"
      actions={
        <div className="flex rounded-full bg-white p-1 ring-1 ring-ink/10" role="group" aria-label="Día de las estrategias">
          {options.map((option, i) => (
            <button
              key={option.day}
              type="button"
              aria-pressed={selected === i}
              onClick={() => setSelected(i)}
              className={`min-h-9 rounded-full px-4 text-sm font-semibold ${selected === i ? 'bg-ink text-gold-light' : 'text-ink/60'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
      }
    >
      {strategy.isError ? (
        <p role="alert" className="text-rb-red">No se pudo cargar las estrategias del día.</p>
      ) : !data ? (
        <p className="text-ink/45">Cargando…</p>
      ) : (
        <>
          {empty ? (
            <p className="text-ink/45">No hay tareas planificadas ni ventas cargadas para este día.</p>
          ) : (
            <>
              {data.strategies.map((item) => (
                <div key={item.id} className="min-w-0 overflow-x-auto">
                  <table className="w-full table-fixed text-left text-sm">
                    <caption className="pb-2 text-left font-semibold uppercase text-ink">{item.name}</caption>
                    <colgroup>
                      <col className="lg:w-[32%]" />
                      <col className="w-14 lg:w-[14%]" />
                      <col className="w-17 lg:w-[14%]" />
                      <col className="w-13 lg:w-[12%]" />
                      <col className="hidden lg:table-column lg:w-[28%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-ink/10 text-ink/50">
                        <th scope="col" className="py-2 pr-3 font-semibold">Canal</th>
                        <th scope="col" className="py-2 pr-1 text-right font-semibold lg:pr-3">Tareas</th>
                        <th scope="col" className="py-2 pr-1 text-right font-semibold lg:pr-3">Captados</th>
                        <th scope="col" className="py-2 text-right font-semibold lg:pr-3">Ventas</th>
                        <th scope="col" className="hidden py-2 pr-3 font-semibold lg:table-cell">Medio que suma</th>
                      </tr>
                    </thead>
                    <tbody>
                      {item.channels.map((channel) => (
                        <tr key={channel.id} className="border-b border-ink/5 last:border-0">
                          <th scope="row" className="py-2.5 pr-3 font-semibold [overflow-wrap:anywhere]">{channel.name}</th>
                          <td className="py-2.5 pr-1 text-right tabular-nums [overflow-wrap:anywhere] lg:pr-3">{tasksText(channel.done, channel.tasks)}</td>
                          <td className="py-2.5 pr-1 text-right tabular-nums [overflow-wrap:anywhere] lg:pr-3">{channel.captures ?? '—'}</td>
                          <td className="py-2.5 text-right tabular-nums [overflow-wrap:anywhere] lg:pr-3">{channel.sales ?? '—'}</td>
                          <td className="hidden py-2.5 pr-3 text-ink/60 [overflow-wrap:anywhere] lg:table-cell">{mediaText(channel.media)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              {data.support.channels > 0 && (
                <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-ink/5 p-3 text-sm text-ink/60">
                  <span>{supportText(data.support.channels)}</span>
                  <span>{data.support.tasks} tareas</span>
                </div>
              )}
              {data.unmapped.length > 0 && <p className="text-sm text-ink/60">{unmappedText(data.unmapped)}</p>}
            </>
          )}
          <p className="text-xs text-ink/50">
            Las ventas se atribuyen por el medio que eligió la sucursal; una venta del día puede venir de captados de días anteriores.
          </p>
        </>
      )}
    </Card>
  )
}
