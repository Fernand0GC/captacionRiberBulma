import { useState } from 'react'
import { useSearch, useNavigate } from '@tanstack/react-router'
import { laPazDate } from '@/lib/dates'
import { matchesAll, normalizeText } from '@/lib/search'
import { Button } from '@/ui/Button'
import { ColumnFilter, FilterOptions } from '@/ui/ColumnFilter'
import { PageTitle } from '@/ui/PageTitle'
import { useTransit } from './api'
import {
  formatActor,
  formatDay,
  formatWhen,
  lines,
  products,
  shipmentStatus,
  sortShipments,
  totals,
  type Transit,
} from './logic'
import { TransitDialog, input, type Action } from './TransitDialog'

const statusNames = { late: 'Atrasado', on_way: 'En camino', arrived: 'Llegó', voided: 'Anulado' }
const columns = {
  sucursal: 'Sucursal',
  linea: 'Línea',
  cantidad: 'Cantidad',
  estado: 'Estado',
  llegada: 'Llegada estimada',
  proveedor: 'Proveedor',
  transporte: 'Transporte',
}
const keys = Object.keys(columns) as (keyof typeof columns)[]
const widths: Partial<Record<keyof typeof columns, string>> = {
  linea: 'xl:w-[9%]',
  cantidad: 'xl:w-[10%]',
  estado: 'xl:w-[10%]',
}

export function TransitPage() {
  const search = useSearch({ from: '/app/transit/transito' })
  const navigate = useNavigate({ from: '/transito' })
  const day = search.dia || laPazDate(new Date())
  const query = useTransit(day)
  const data = query.data
  const [modal, setModal] = useState<{ action: Action; data: Transit }>()
  const [exportError, setExportError] = useState(false)
  function change(patch: Record<string, string | undefined>) {
    void navigate({ search: { ...search, ...patch }, replace: true })
  }
  function open(action: Action) {
    if (data) setModal({ action, data })
  }
  async function download(format: 'excel' | 'image') {
    if (!data?.sheet) return
    setExportError(false)
    try {
      const { exportTransit } = await import('./exportTransit')
      await exportTransit(data, format)
    } catch {
      setExportError(true)
    }
  }
  const sum = data && totals(data.shipments, day)
  const rows = sortShipments(data?.shipments ?? []).map((s) => {
    const status = shipmentStatus(s, day)
    const cells = {
      sucursal: s.branch,
      linea: products[s.line],
      cantidad: String(s.units),
      estado: statusNames[status],
      llegada: [s.expected_on ? formatDay(s.expected_on) : 'Pendiente', s.expected_time?.slice(0, 5)]
        .filter(Boolean)
        .join(s.expected_on ? ' ' : ' · '),
      proveedor: s.supplier || 'Pendiente',
      transporte: s.carrier || 'Pendiente',
    }
    return { s, cells, status }
  })
  const shown = rows.filter(
    ({ s, cells }) =>
      keys.every((k) => !search[k] || cells[k] === search[k]) &&
      matchesAll(
        normalizeText(
          [...Object.values(cells), s.contact, s.tracking, s.origin_city, s.note, s.void_reason].join(' '),
        ),
        search.q ?? '',
      ),
  )
  const order = keys.find((k) => k === search.orden)
  if (order && order !== 'llegada')
    shown.sort((a, b) => a.cells[order].localeCompare(b.cells[order], 'es', { numeric: true }))
  if (search.dir === 'desc') shown.reverse()
  const today = data?.today ?? laPazDate(new Date())
  const sheet = data?.sheet
  return (
    <main className="mx-auto grid max-w-screen-2xl grid-cols-1 gap-4 p-3 sm:p-6">
      <PageTitle
        title="Mercadería en tránsito"
        actions={
          data?.can_edit &&
          day === today &&
          !query.isError && <Button onClick={() => open({ kind: 'create' })}>Nuevo envío</Button>
        }
      />
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 text-sm font-semibold">
          Día
          <input
            className={input}
            type="date"
            value={day}
            max={today}
            onChange={(e) => change({ dia: e.target.value })}
          />
        </label>
        <Button variant="secondary" onClick={() => change({ dia: undefined })}>
          Hoy
        </Button>
        <Button variant="ghost" onClick={() => void query.refetch()}>
          Actualizar
        </Button>
      </div>
      {query.isError ? (
        <p role="alert">No se pudieron leer los envíos. Revisa el día y vuelve a intentarlo.</p>
      ) : !data || !sum ? (
        <p>Cargando envíos…</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-sm [overflow-wrap:anywhere]">
            {[
              ['Celulares en camino', sum.phones],
              ['Electro en camino', sum.appliances],
              ['Atrasados', rows.filter((r) => r.status === 'late').length],
            ].map(([label, n]) => (
              <div key={label} className="rounded-2xl bg-white p-3 shadow-sm">
                <strong className="block text-2xl tabular-nums">{n}</strong>
                {label}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={input + ' flex-1 basis-60'}
              type="search"
              placeholder="Buscar envíos…"
              aria-label="Buscar envíos"
              value={search.q ?? ''}
              onChange={(e) => change({ q: e.target.value || undefined })}
            />
            <Button variant="ghost" onClick={() => void navigate({ search: { dia: day }, replace: true })}>
              Limpiar filtros
            </Button>
          </div>
          <section className="min-w-0 overflow-hidden rounded-2xl bg-white shadow-sm">
            <table className="block w-full text-left text-sm xl:table xl:table-fixed">
              <thead className="block bg-ink text-white xl:table-header-group">
                <tr className="flex flex-wrap xl:table-row">
                  {keys.map((k) => (
                    <th
                      key={k}
                      className={`${widths[k] ?? ''} min-w-0 max-w-full p-1 [overflow-wrap:anywhere] [&_button]:flex-wrap [&_button]:whitespace-normal [&_button]:px-1`}
                    >
                      <ColumnFilter
                        label={
                          columns[k] +
                          ((order ?? 'llegada') === k ? (search.dir === 'desc' ? ' ↓' : ' ↑') : '')
                        }
                        active={!!search[k]}
                        valueLabel={search[k]}
                        onClear={() => change({ [k]: undefined })}
                      >
                        <div className="flex gap-3">
                          {['asc', 'desc'].map((dir) => (
                            <button
                              key={dir}
                              className="min-h-10 font-semibold"
                              onClick={() => change({ orden: k, dir })}
                            >
                              {dir === 'asc' ? 'Ascendente ↑' : 'Descendente ↓'}
                            </button>
                          ))}
                        </div>
                        <FilterOptions
                          noun={columns[k].toLowerCase()}
                          options={[...new Set(rows.map((r) => r.cells[k]))].map((value) => ({
                            value,
                            label: value,
                          }))}
                          value={search[k]}
                          onPick={(v) => change({ [k]: v })}
                        />
                      </ColumnFilter>
                    </th>
                  ))}
                  <th className="hidden p-2 xl:table-cell xl:w-[25%]">Detalle y acciones</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-ink/10 xl:table-row-group">
                {shown.map(({ s, cells, status }) => (
                  <tr
                    key={s.id}
                    className="grid grid-cols-2 gap-2 p-3 align-top [overflow-wrap:anywhere] xl:table-row"
                  >
                    {keys.map((k) => (
                      <td key={k} className="xl:px-2 xl:py-3">
                        <span className="block text-xs text-ink/60 xl:hidden">{columns[k]}</span>
                        <span
                          className={
                            k === 'estado'
                              ? {
                                  late: 'font-bold text-rb-red',
                                  arrived: 'font-bold text-green-800',
                                  voided: 'text-ink/60',
                                  on_way: 'font-bold text-blue-800',
                                }[status]
                              : ''
                          }
                        >
                          {cells[k]}
                        </span>
                      </td>
                    ))}
                    <td className="col-span-2 xl:p-2">
                      <details>
                        <summary className="cursor-pointer py-2 font-semibold">Ver detalle</summary>
                        <p>Carga · {formatDay(s.loaded_on)}</p>
                        <p>
                          Salida · {s.sent_on ? formatDay(s.sent_on) : 'Pendiente'} {s.origin_city}
                        </p>
                        <p>Guía · {s.tracking || 'Pendiente'}</p>
                        <p>Contacto · {s.contact || 'Pendiente'}</p>
                        <p>{s.note}</p>
                        {s.arrived_on && <p>Llegó el {formatDay(s.arrived_on)}</p>}
                        {s.void_reason && <p>Motivo · {s.void_reason}</p>}
                        <p>
                          {s.updated_by_name} · {formatWhen(s.updated_at)}
                        </p>
                      </details>
                      <div className="flex flex-wrap gap-x-3 font-semibold">
                        {day === today && !s.voided_at && (
                          <>
                            {data.can_edit && !s.arrived_on && (
                              <button className="min-h-10" onClick={() => open({ kind: 'edit', row: s })}>
                                Corregir
                              </button>
                            )}
                            <button
                              className="min-h-10 text-blue-800"
                              onClick={() => open({ kind: s.arrived_on ? 'undo' : 'arrive', row: s })}
                            >
                              {s.arrived_on ? 'Deshacer llegada' : 'Llegó'}
                            </button>
                            {data.can_edit && !s.arrived_on && (
                              <button
                                className="min-h-10 text-rb-red"
                                onClick={() => open({ kind: 'void', row: s })}
                              >
                                Anular
                              </button>
                            )}
                          </>
                        )}
                        <button className="min-h-10" onClick={() => open({ kind: 'history', row: s })}>
                          Historial
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length && (
              <p className="p-5">
                {rows.length ? 'Ningún envío coincide con los filtros.' : 'No hay envíos para este día.'}
              </p>
            )}
          </section>
          {data.can_edit && sheet && (
            <section className="grid min-w-0 gap-3 rounded-2xl bg-white p-4 shadow-sm [overflow-wrap:anywhere]">
              <h2 className="text-lg font-bold">
                Parte del día ·{' '}
                {sheet.ready_at
                  ? `Listo por ${formatActor(sheet.ready_by_name, sheet.ready_acting_by)} · ${formatWhen(sheet.ready_at)}`
                  : 'Pendiente'}
              </h2>
              {lines.map((l) => (
                <div key={l}>
                  <strong>{products[l]} · Enviaron stock</strong>
                  <p>
                    {data.branches
                      .filter((b) => sheet[`stock_${l}`].includes(b.id))
                      .map((b) => b.name)
                      .join(', ') || 'Sin registrar'}
                  </p>
                  <p>{sheet[`note_${l}`]}</p>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {day === today && <Button onClick={() => open({ kind: 'sheet' })}>Editar parte</Button>}
                <Button variant="secondary" onClick={() => void download('excel')}>
                  Descargar Excel
                </Button>
                <Button variant="secondary" onClick={() => void download('image')}>
                  Descargar imagen
                </Button>
              </div>
              {exportError && <p role="alert">No se pudo generar la descarga.</p>}
            </section>
          )}
        </>
      )}
      {modal && <TransitDialog {...modal} close={() => setModal(undefined)} />}
    </main>
  )
}
