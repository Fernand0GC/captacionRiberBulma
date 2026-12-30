import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { uuidv7 } from '@/lib/uuidv7'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { Time24Field } from '@/ui/Time24Field'
import { rpc, type EventRow } from './api'
import {
  eventChanges,
  fields,
  formatDay,
  formatWhen,
  formatActor,
  lines,
  products,
  validateShipment,
  type Shipment,
  type Transit,
} from './logic'

const titles = {
  create: 'Nuevo envío',
  edit: 'Corregir',
  arrive: 'Llegó',
  undo: 'Deshacer llegada',
  void: 'Anular',
  history: 'Historial',
  sheet: 'Parte del día',
}
export type Action =
  | { kind: 'create' | 'sheet'; row?: never }
  | { kind: 'edit' | 'arrive' | 'undo' | 'void' | 'history'; row: Shipment }
const keys = Object.keys(fields) as (keyof typeof fields)[]
export const input =
  'block min-h-11 w-full min-w-0 rounded-xl border border-ink/20 bg-white px-3 text-base font-normal focus:border-gold'

function History({ row, data }: { row: Shipment; data: Transit }) {
  const history = useQuery({
    queryKey: ['transit', 'history', row.id, row.revision],
    queryFn: async () => await rpc<EventRow[]>('shipment_history', { p_id: row.id }),
  })
  if (history.isError) return <p role="alert">No se pudo leer el historial.</p>
  if (!history.data) return <p>Cargando historial…</p>
  return (
    <ol className="max-h-[55dvh] space-y-3 overflow-auto [overflow-wrap:anywhere]">
      {history.data.map(({ action, actor, acting_by, at, data: s }, i, events) => (
        <li key={s.revision} className="rounded-xl bg-white p-3">
          <strong>
            {
              {
                create: 'Alta',
                edit: 'Corrección',
                arrive: 'Llegada',
                undo: 'Llegada deshecha',
                void: 'Anulación',
              }[action]
            }
          </strong>{' '}
          · {formatActor(actor, acting_by)} · {formatWhen(at)}
          {eventChanges(events[i + 1]?.data, s, data.branches).map(({ label, from, to }) => (
            <p key={label}>
              {label} · {from && <>{from} → </>}
              {to}
            </p>
          ))}
        </li>
      ))}
    </ol>
  )
}

function ShipmentFields({ row, data }: { row?: Shipment; data: Transit }) {
  const [time, setTime] = useState(row?.expected_time?.slice(0, 5) ?? '')
  return (
    <div className="grid min-w-0 gap-3 text-sm font-semibold sm:grid-cols-2">
      <label>
        Sucursal *
        <select required name="branch_id" className={input} defaultValue={row?.branch_id ?? ''}>
          <option value="">Elige la sucursal</option>
          {data.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Línea *
        <select name="line" className={input} defaultValue={row?.line}>
          {lines.map((l) => (
            <option key={l} value={l}>
              {products[l]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Cantidad *
        <input required name="units" inputMode="numeric" className={input} defaultValue={row?.units} />
      </label>
      {keys.map((k) => {
        if (k === 'expected_time')
          return (
            <div key={k} className="min-w-0">
              <Time24Field label={fields[k]} value={time} onChange={setTime} />
              <input type="hidden" name={k} value={time} />
            </div>
          )
        const suggest = ['supplier', 'origin_city', 'carrier', 'contact'].includes(k)
        return (
          <label className="min-w-0" key={k}>
            {fields[k]}
            {k === 'note' ? (
              <textarea className={input} name={k} maxLength={300} defaultValue={row?.note} />
            ) : (
              <input
                type={k.endsWith('_on') ? 'date' : 'text'}
                name={k}
                className={input}
                maxLength={120}
                defaultValue={row?.[k] ?? ''}
                list={suggest ? k : undefined}
              />
            )}
            {suggest && (
              <datalist id={k}>
                {[...new Set(data.shipments.map((s) => s[k]).filter(Boolean))].map((v) => (
                  <option key={v} value={v ?? ''} />
                ))}
              </datalist>
            )}
          </label>
        )
      })}
    </div>
  )
}

export function TransitDialog({ action, data, close }: { action: Action; data: Transit; close: () => void }) {
  const { kind, row } = action
  const [id] = useState(() => row?.id ?? uuidv7())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const cache = useQueryClient()
  const { sheet, today } = data
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    const get = (k: string) => String(form.get(k) ?? '')
    const target = { p_id: id, p_revision: row?.revision }
    setBusy(true)
    setError('')
    try {
      if (kind === 'create' || kind === 'edit') {
        const values = {
          branch_id: Number(get('branch_id')),
          line: get('line'),
          units: get('units'),
          sent_on: get('sent_on'),
          expected_on: get('expected_on'),
        }
        const messages = Object.values(validateShipment(values))
        if (messages.length) return setError(messages.join(' '))
        await rpc('shipment_save', {
          p: {
            ...Object.fromEntries(form),
            id,
            revision: row?.revision,
            branch_id: values.branch_id,
            units: Number(values.units),
          },
        })
      } else if (kind === 'sheet' && sheet) {
        await rpc('shipment_day_save', {
          p: {
            day: data.day,
            revision: sheet.revision,
            ready: form.has('ready'),
            stock_phones: form.getAll('phones').map(Number),
            stock_appliances: form.getAll('appliances').map(Number),
            note_phones: get('note_phones'),
            note_appliances: get('note_appliances'),
          },
        })
      } else if (kind === 'void') {
        await rpc('shipment_void', { ...target, p_reason: get('reason') })
      } else if (kind === 'arrive' || kind === 'undo') {
        await rpc('shipment_arrive', { ...target, p_day: kind === 'undo' ? null : get('arrived_on') })
      }
      await cache.invalidateQueries({ queryKey: ['transit'] })
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
      await cache.invalidateQueries({ queryKey: ['transit'] })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      interceptCancel
      onOpenChange={() => {
        if (!busy) close()
      }}
      title={titles[kind]}
      size={kind === 'create' || kind === 'edit' || kind === 'sheet' ? 'xl' : 'md'}
      description={row ? `${row.branch} · ${row.units} · ${products[row.line]}` : formatDay(data.day)}
    >
      <form onSubmit={submit} className="mt-3 grid min-w-0 gap-4 [overflow-wrap:anywhere]">
        <fieldset disabled={busy} className="min-w-0">
          {(kind === 'create' || kind === 'edit') && <ShipmentFields row={row} data={data} />}
          {kind === 'history' && <History row={row} data={data} />}
          {kind === 'arrive' && (
            <label>
              Día de llegada
              <input
                className={input}
                name="arrived_on"
                required
                type="date"
                min={row.sent_on ?? row.loaded_on}
                max={today}
                defaultValue={today}
              />
            </label>
          )}
          {kind === 'undo' && <p>¿Volver a poner este envío en camino?</p>}
          {kind === 'void' && (
            <label>
              Motivo de anulación
              <textarea name="reason" required maxLength={120} className={input} />
            </label>
          )}
          {kind === 'sheet' && sheet && (
            <div className="grid gap-4 sm:grid-cols-2">
              {lines.map((l) => (
                <fieldset key={l} className="min-w-0">
                  <legend className="font-bold">{products[l]} · Enviaron stock</legend>
                  {data.branches.map((b) => (
                    <label key={b.id} className="flex min-h-10 items-center gap-2">
                      <input
                        type="checkbox"
                        name={l}
                        value={b.id}
                        defaultChecked={sheet[`stock_${l}`].includes(b.id)}
                      />
                      {b.name}
                    </label>
                  ))}
                  <label>
                    Nota de {products[l].toLowerCase()}
                    <textarea
                      name={`note_${l}`}
                      maxLength={300}
                      className={input}
                      defaultValue={sheet[`note_${l}`]}
                    />
                  </label>
                </fieldset>
              ))}
              <label className="flex min-h-10 items-center gap-2">
                <input type="checkbox" name="ready" /> Marcar listo
              </label>
            </div>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="text-rb-red">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} variant="secondary" onClick={close}>
            {kind === 'history' ? 'Cerrar' : 'Cancelar'}
          </Button>
          {kind !== 'history' && (
            <Button disabled={busy} type="submit" variant={kind === 'void' ? 'danger' : 'primary'}>
              {busy
                ? 'Guardando…'
                : kind === 'void'
                  ? 'Confirmar anulación'
                  : kind === 'undo'
                    ? 'Deshacer llegada'
                    : 'Guardar'}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  )
}
