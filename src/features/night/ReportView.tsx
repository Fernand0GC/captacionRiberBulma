import { formatDay } from '@/features/transit/logic'
import { sections, summary, type Report } from './logic'
import { Table } from './Table'

export function ReportView({ report }: { report: Report }) {
  return (
    <>
      <h2 className="font-bold">Ventas del día y equipos en custodia o en camino</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {summary(report).map(({ label, value }, i) => (
          <div key={label} className="rounded-2xl bg-white p-3 text-sm shadow-sm">
            <strong className="block text-2xl tabular-nums">{value ?? 'Sin dato'}</strong>
            {i < 3 ? 'Vendidos · ' : ''}
            {label}
            {label === 'En cobros' && report.missingHeld > 0 && (
              <span className="block text-xs font-semibold">
                {report.missingHeld === 1
                  ? 'Falta cargar 1 sucursal'
                  : `Falta cargar ${report.missingHeld} sucursales`}
              </span>
            )}
            {label === 'En tránsito' && !report.transitReady && (
              <span className="block text-xs font-semibold">Compras todavía no marcó «Listo».</span>
            )}
          </div>
        ))}
      </div>
      {sections(report).map(({ id, title, note, groups }) => {
        const columns = groups.flatMap((g) => g.columns)
        return (
          <Table
            key={id}
            id={id}
            title={title}
            note={note}
            groups={groups.map((g) => ({ title: g.title, labels: g.columns.map(([label]) => label) }))}
            rows={report.rows.map((r) => ({
              name: r.name,
              values: groups.flatMap((g) =>
                g.columns.map(([, get]) => {
                  if (r.noData) return null
                  if (g.title === 'En cobros' && !r.held && r.heldLast)
                    return 'Sin dato · último ' + formatDay(r.heldLast).slice(0, 5)
                  return get(r)
                }),
              ),
            }))}
            total={report.total ? columns.map(([, get]) => get(report.total!)) : undefined}
          />
        )
      })}
    </>
  )
}
