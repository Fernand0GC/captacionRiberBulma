import { formatDay, formatWhen } from '@/features/transit/logic'
import {
  classes,
  labels,
  statuses,
  hasKardex,
  equipment,
  kardexRows,
  type Report,
  type Kardex,
} from './logic'
import { Table } from './Table'

function reading(row: Kardex['rows'][number], day: string) {
  const when = row.read_at ? formatWhen(row.read_at) : ''
  const read = when.startsWith(formatDay(day)) ? when.slice(-5) : when
  const failure = row.failed_at ? `No se pudo actualizar a las ${formatWhen(row.failed_at).slice(-5)}` : ''
  return [read, failure].filter(Boolean).join(' · ') || null
}

export function KardexView({ report, data, detail }: { report: Report; data: Kardex; detail?: Kardex }) {
  const rows = kardexRows(data, report).filter((k) => report.rows.some((r) => r.id === k.branch_id))
  const selected = detail?.rows[0]
  const items = equipment(selected?.items ?? [])
  return (
    <>
      <Table
        id="kardex"
        title="Kárdex por sucursal"
        note="Las diferencias son el kárdex menos el sistema. Esta consulta no corrige nada."
        groups={[
          { title: 'Cierre', labels: ['Estado', 'Llenado en', 'Leído', 'Reaperturas', 'No cuadran'] },
          ...classes.map((c) => ({ title: labels[c], labels: ['Dif. ventas', 'Dif. final'] })),
        ]}
        rows={rows.map((k) => ({
          name: k.name,
          detail: hasKardex(k) ? k.branch_id : undefined,
          values: [
            k.status === 'closed'
              ? `Cerrado · ${k.closed_by || 'Sin dato'} · ${k.closed_at ? formatWhen(k.closed_at).slice(-5) : 'Sin dato'}${k.balance_changed ? ' · Cambió el saldo anterior' : ''}`
              : statuses[k.status],
            k.source === 'captacion'
              ? k.differs ? 'Captación · Los dos cierres no coinciden' : 'Captación'
              : k.source === 'riber' ? 'Riber Bulma' : null,
            reading(k, data.day),
            k.reopens,
            k.mismatches,
            ...k.differences,
          ],
        }))}
      />
      {selected && hasKardex(selected) && (
        <>
          <Table
            id="equipos"
            title={'Detalle · ' + selected.name}
            first="Equipo"
            groups={[
              {
                title: 'Movimientos',
                labels: [
                  'Clase',
                  'Cuadre',
                  'Inicial',
                  'Ingresos',
                  'Vendidos',
                  'Enviados',
                  'Ajustes',
                  'Garantía',
                  'Prestados',
                  'Final',
                ],
              },
            ]}
            rows={items.map((i) => ({
              name: i.name,
              values: [
                labels[i.class],
                i.balanced ? 'Cuadra' : 'No cuadra',
                i.initial,
                i.incoming,
                i.sold,
                i.sent,
                i.adjusted,
                i.warranty,
                i.loaned,
                i.final,
              ],
            }))}
          />
          {(['warranty', 'loaned'] as const).map((key) => (
            <Table
              key={key}
              id={key}
              empty={key === 'warranty' ? 'Ninguna' : 'Ninguno'}
              title={key === 'warranty' ? 'Garantías' : 'Prestados'}
              first="Equipo"
              groups={[{ title: selected.name, labels: ['Clase', 'Cantidad'] }]}
              rows={items
                .filter((i) => i[key] > 0)
                .map((i) => ({ name: i.name, values: [labels[i.class], i[key]] }))}
            />
          ))}
        </>
      )}
    </>
  )
}
