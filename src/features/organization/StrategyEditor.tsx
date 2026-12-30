import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { Field, TextInput } from '@/ui/Field'
import { Select } from '@/ui/Select'
import { useToast } from '@/ui/Toast'
import {
  saveStrategy,
  useOrgMutation,
  useStrategyHistory,
  type Catalog,
  type StrategyInput,
  type Subchannel,
} from './api'
import { formatResultDateTime } from './logic'
import { guideValues } from './strategyGuide'

const labels = {
  name: 'Nombre',
  active: 'Activa',
  instructions: 'Cómo se realiza',
  when_due: 'Cuándo toca',
  result_example: 'Ejemplo de resultado',
  place_required: 'Lugar obligatorio',
  uses_goal: 'Mide captación',
  uses_call_list: 'Lista de llamadas',
  uses_share_goal: 'Pide compartidas',
  list_per_hour: 'Clientes en lista por hora',
  goal_per_hour: 'Meta por hora',
  goal_fixed: 'Meta por tarea',
  share_per_hour: 'Compartidas por hora',
  share_fixed: 'Compartidas por tarea',
  sort: 'Orden',
  morning_start: 'Inicio de mañana',
  morning_end: 'Fin de mañana',
  afternoon_start: 'Inicio de tarde',
  afternoon_end: 'Fin de tarde',
}
function display(v: unknown) {
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (typeof v === 'number') return String(v).replace('.', ',')
  return String(v ?? '—')
}

function History({
  id,
  onVersion,
  close,
}: {
  id: number
  onVersion: (s: Subchannel) => void
  close: () => void
}) {
  const q = useStrategyHistory(id)
  return (
    <Dialog open title="Historial" onOpenChange={close}>
      <div className="max-h-[60vh] space-y-3 overflow-auto">
        {q.isPending && <p>Cargando…</p>}
        {q.error && <p role="alert">{q.error.message}</p>}
        {q.data?.length === 0 && <p>Aún no hay cambios registrados.</p>}
        {q.data?.map((v) => (
          <article key={v.revision} className="space-y-2 rounded-xl bg-white p-3 text-sm break-words">
            <h3 className="font-semibold">
              {v.actor ?? 'Sistema'} · {formatResultDateTime(v.at)} (Bolivia)
            </h3>
            {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => {
              const before = v.old?.[key] ?? null
              const after = v.new[key] ?? null
              return (
                before !== after && (
                  <p key={key}>
                    <strong>{labels[key]}</strong> {display(before)} → {display(after)}
                  </p>
                )
              )
            })}
            <Button variant="secondary" onClick={() => onVersion(v.new)}>
              Usar esta versión
            </Button>
          </article>
        ))}
      </div>
      <Button className="mt-3 w-full" onClick={close}>
        Cerrar
      </Button>
    </Dialog>
  )
}

function form(s?: Subchannel) {
  return {
    name: s?.name ?? '',
    channel: String(s?.channel_id ?? ''),
    due: s?.when_due ?? '',
    active: s?.active ?? true,
    measure: s?.uses_call_list ? 'calls' : s?.uses_goal ? 'contacts' : 'none',
    shares: s?.uses_share_goal ?? false,
    list: String(s?.list_per_hour ?? ''),
    goal: String(s?.goal_fixed ?? s?.goal_per_hour ?? ''),
    fixed: !!s?.goal_fixed,
    share: String(s?.share_fixed ?? s?.share_per_hour ?? ''),
    shareFixed: !!s?.share_fixed,
    notes: s?.instructions ?? '',
    example: s?.result_example ?? '',
    place: s?.place_required ?? false,
  }
}
type Form = ReturnType<typeof form>
function numberOf(value: string, fixed = false) {
  const raw = value.trim().replace(',', '.')
  const n = Number(raw)
  return /^(?:\d+|\d*\.\d{1,2})$/.test(raw) && n > 0 && n < 10000 && (!fixed || Number.isInteger(n))
    ? n
    : null
}

export function StrategyEditor({
  catalog,
  original,
  editable,
  close,
}: {
  catalog: Catalog
  original?: Subchannel
  editable: boolean
  close: () => void
}) {
  const [v, set] = useState(() => form(original))
  const [copy, setCopy] = useState(false)
  const [history, setHistory] = useState(false)
  const [error, setError] = useState('')
  const errorRef = useRef<HTMLParagraphElement>(null)
  const fieldsRef = useRef<HTMLFieldSetElement>(null)
  const focusName = () => requestAnimationFrame(() => fieldsRef.current?.querySelector('input')?.focus())
  const save = useOrgMutation(saveStrategy)
  const qc = useQueryClient()
  const toast = useToast()
  const editing = original && !copy
  const dirty = copy || JSON.stringify(v) !== JSON.stringify(form(original))
  function cancel() {
    if (!save.isPending && (!dirty || window.confirm('¿Descartar los cambios sin guardar?'))) close()
  }
  function patch(change: Partial<Form>) {
    set({ ...v, ...change })
    setError('')
  }
  const parent = (id: number) => catalog.strategies.find((s) => s.id === id)
  const channels = catalog.channels.filter((c) => c.active && parent(c.strategy_id)?.active)
  const channel = catalog.channels.find((c) => c.id === Number(v.channel))
  const place = channel && parent(channel.strategy_id)?.uses_place
  const calls = v.measure === 'calls'
  const goal = v.measure !== 'none'
  const fixed = !calls && v.fixed
  const payload: StrategyInput = {
    ...(editing && { id: original.id, revision: original.revision }),
    name: v.name,
    channel_id: Number(v.channel),
    when_due: v.due,
    instructions: v.notes,
    result_example: v.example,
    active: v.active,
    place_required: !!place && v.place,
    uses_goal: goal,
    uses_call_list: calls,
    uses_share_goal: v.shares,
    list_per_hour: calls ? numberOf(v.list) : null,
    goal_per_hour: goal && !fixed ? numberOf(v.goal) : null,
    goal_fixed: goal && fixed ? numberOf(v.goal, true) : null,
    share_per_hour: v.shares && !v.shareFixed ? numberOf(v.share) : null,
    share_fixed: v.shares && v.shareFixed ? numberOf(v.share, true) : null,
  }
  const preview = guideValues(payload, 120)
  const numbers = [
    calls && 'lista ' + (preview.call_list ?? '—'),
    goal && (calls ? 'efectivas ' : 'contactos ') + (preview.goal ?? '—'),
    v.shares && 'compartidas ' + (preview.share_goal ?? '—'),
  ].filter(Boolean)
  async function submit() {
    if (!editable || save.isPending) return
    try {
      await save.mutateAsync(payload)
      toast('Estrategia guardada', 'success')
      close()
    } catch (e) {
      setError((e as Error).message)
      requestAnimationFrame(() => errorRef.current?.focus())
      void qc.invalidateQueries({ queryKey: ['org', 'catalog'] })
    }
  }
  const text = (
    key: 'name' | 'due' | 'example' | 'goal' | 'list' | 'share',
    label: string,
    maxLength?: number,
  ) => (
    <Field label={label} required={key !== 'due' && key !== 'example'}>
      {(id) => (
        <TextInput
          id={id}
          maxLength={maxLength}
          value={v[key]}
          inputMode={maxLength ? 'text' : 'decimal'}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
      )}
    </Field>
  )
  const check = (key: 'shares' | 'place' | 'active', label: string) => (
    <label className="flex min-h-11 items-center gap-2">
      <input
        type="checkbox"
        className="size-5 accent-ink"
        checked={v[key]}
        onChange={(e) => patch({ [key]: e.target.checked })}
      />
      {label}
    </label>
  )
  const period = (key: 'fixed' | 'shareFixed', label: string) => (
    <Field label={label}>
      {(id) => (
        <Select
          id={id}
          value={v[key] ? 'fixed' : 'hour'}
          options={[
            { value: 'hour', label: 'Por hora' },
            { value: 'fixed', label: 'Fija por tarea' },
          ]}
          onChange={(x) => x && patch({ [key]: x === 'fixed' })}
        />
      )}
    </Field>
  )
  if (!editable && original)
    return (
      <Dialog open title="Detalle de estrategia" onOpenChange={close}>
        <dl className="max-h-[60vh] space-y-3 overflow-auto break-words">
          <div>
            <dt className="font-semibold">Canal</dt>
            <dd>
              {parent(channel?.strategy_id ?? 0)?.name} · {channel?.name}
            </dd>
          </div>
          {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
            <div key={key}>
              <dt className="font-semibold">{labels[key]}</dt>
              <dd className="whitespace-pre-wrap">{display(original[key])}</dd>
            </div>
          ))}
        </dl>
        <Button className="mt-3 w-full" onClick={close}>
          Cerrar
        </Button>
      </Dialog>
    )
  return (
    <Dialog
      open
      title={editing ? 'Editar estrategia' : 'Nueva estrategia'}
      onOpenChange={cancel}
      interceptCancel
    >
      <div className="max-h-[70vh] space-y-3 overflow-y-auto">
        <fieldset ref={fieldsRef} disabled={!editable || save.isPending} className="min-w-0 space-y-3">
          {text('name', 'Nombre', 80)}
          <Field
            label="Canal"
            required
            hint={editing && editable ? 'Para usarla en otro canal, duplícala.' : undefined}
          >
            {(id, desc) =>
              editing ? (
                <TextInput id={id} aria-describedby={desc} readOnly value={channel?.name ?? ''} />
              ) : (
                <Select
                  id={id}
                  value={v.channel}
                  onChange={(x) => patch({ channel: x, place: false })}
                  options={channels.map((c) => ({
                    value: String(c.id),
                    label: c.name,
                    group: parent(c.strategy_id)?.name,
                  }))}
                />
              )
            }
          </Field>
          {text('due', 'Cuándo toca', 80)}
          <Field label="Qué se mide">
            {(id) => (
              <Select
                id={id}
                value={v.measure}
                options={[
                  { value: 'contacts', label: 'Contactos' },
                  { value: 'calls', label: 'Lista de llamadas' },
                  { value: 'none', label: 'Sin número' },
                ]}
                onChange={(x) => x && patch({ measure: x })}
              />
            )}
          </Field>
          {calls && text('list', 'Clientes en lista por hora')}
          {goal && !calls && period('fixed', 'Tipo de meta')}
          {goal &&
            text(
              'goal',
              calls ? 'Llamadas efectivas por hora' : fixed ? 'Contactos por tarea' : 'Contactos por hora',
            )}
          {check('shares', 'Pide compartidas')}
          {v.shares && (
            <>
              {period('shareFixed', 'Tipo de meta de compartidas')}
              {text('share', v.shareFixed ? 'Compartidas por tarea' : 'Compartidas por hora')}
            </>
          )}
          {!!numbers.length && (
            <p aria-live="polite" className="rounded-xl bg-gold/15 p-3 text-sm">
              De 10:00 a 12:00: {numbers.join(', ')}
            </p>
          )}
          <Field
            label="Cómo se realiza"
            required
            hint={calls ? 'Escribe [lista] donde deba ir el número de clientes.' : undefined}
          >
            {(id, desc) => (
              <textarea
                id={id}
                aria-describedby={desc}
                className="w-full rounded-xl border border-ink/15 bg-white p-3"
                rows={5}
                value={v.notes}
                maxLength={300}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            )}
          </Field>
          <p className="text-right text-xs">{v.notes.length}/300</p>
          {text('example', 'Ejemplo de resultado', 160)}
          {place && check('place', 'Lugar obligatorio')}
          {check('active', 'Activa')}
        </fieldset>
        {editable && editing && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={save.isPending}
              onClick={() => {
                setCopy(true)
                focusName()
                patch({
                  name: v.name.slice(0, 72) + ' (copia)',
                  channel: channel && channels.includes(channel) ? v.channel : '',
                })
              }}
            >
              Duplicar
            </Button>
            <Button variant="secondary" disabled={save.isPending} onClick={() => setHistory(true)}>
              Historial
            </Button>
          </div>
        )}
        <div className="sticky bottom-0 space-y-2 bg-cream py-2">
          {error && (
            <p ref={errorRef} tabIndex={-1} role="alert" className="text-sm text-rb-red">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={cancel}>
              {editable ? 'Cancelar' : 'Cerrar'}
            </Button>
            {editable && (
              <Button disabled={save.isPending} onClick={submit}>
                {save.isPending ? 'Guardando…' : 'Guardar'}
              </Button>
            )}
          </div>
        </div>
      </div>
      {history && original && editable && (
        <History
          id={original.id}
          close={() => setHistory(false)}
          onVersion={(s) => {
            set({ ...form(s), channel: String(original.channel_id) })
            setError('')
            setHistory(false)
            focusName()
          }}
        />
      )}
    </Dialog>
  )
}
