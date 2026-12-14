import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { ColumnFilter, FilterOptions } from '@/ui/ColumnFilter'
import { Dialog } from '@/ui/Dialog'
import { Field, TextInput } from '@/ui/Field'
import { Select } from '@/ui/Select'
import { useToast } from '@/ui/Toast'
import { useDutyClear, useDutyDate, useDutyList, useDutySet } from './api'
import {
  dayKind,
  dayLabel,
  dutyDateOffset,
  dutyRows,
  filterDutyRows,
  pastRows,
  replaceQuestion,
  type DutyData,
  type DutyFilters,
  type DutyRow,
} from './duty'

type Action = { date: string; profileId?: string; question: string | null; replace?: boolean }
const DAY_NAMES = { sunday: 'Domingo', other: 'Otro día' }
const CELL = 'whitespace-nowrap px-4 py-1.5 text-left'

function Assignment({
  row,
  candidates,
  onAssign,
  onClear,
}: {
  row: DutyRow
  candidates: DutyData['candidates']
  onAssign: (id: string) => void
  onClear: () => void
}) {
  const [chosen, setChosen] = useState(row.profile_id ?? '')
  return (
    <div className="flex items-center gap-2">
      <div className="w-44 shrink-0">
        <Select
          aria-label={`Encargada del ${dayLabel(row.work_date)}`}
          compact
          value={chosen}
          onChange={setChosen}
          options={candidates.map((p) => ({ value: p.id, label: p.full_name }))}
        />
      </div>
      <div className="flex shrink-0 gap-1">
        <Button className="min-h-10! px-2! text-sm!" disabled={!chosen} onClick={() => onAssign(chosen)}>
          {row.id ? 'Cambiar' : 'Asignar'}
        </Button>
        {row.id && (
          <Button variant="ghost" className="min-h-10! px-1! text-sm!" onClick={onClear}>
            Quitar
          </Button>
        )}
      </div>
    </div>
  )
}

function OtherDate({
  today,
  candidates,
  onAssign,
}: {
  today: string
  candidates: DutyData['candidates']
  onAssign: (date: string, id: string, row?: DutyRow) => void
}) {
  const [date, setDate] = useState(today)
  const [person, setPerson] = useState('')
  // También comprueba reemplazos en feriados fuera de los 120 días de la tabla.
  const existing = useDutyList(date || today, date || today)
  return (
    <form
      className="flex min-w-0 flex-col gap-3 rounded-2xl bg-sand p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (date >= today && person && existing.isSuccess) onAssign(date, person, existing.data.rows[0])
      }}
    >
      <Field label="Otra fecha" required>
        {(id) => (
          <TextInput
            id={id}
            type="date"
            min={today}
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        )}
      </Field>
      <Field label="Encargada" required>
        {(id) => (
          <Select
            id={id}
            value={person}
            onChange={setPerson}
            options={candidates.map((p) => ({ value: p.id, label: p.full_name }))}
          />
        )}
      </Field>
      {existing.isError && (
        <p role="alert" className="text-rb-red">
          {existing.error.message}
        </p>
      )}
      <Button type="submit" disabled={!person || !date || date < today || !existing.isSuccess}>
        Asignar
      </Button>
    </form>
  )
}

export function DutySection() {
  const today = useDutyDate()
  const query = useDutyList(dutyDateOffset(today, -56), dutyDateOffset(today, 120))
  const save = useDutySet()
  const clear = useDutyClear()
  const toast = useToast()
  const [previous, setPrevious] = useState(false)
  const [other, setOther] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const rawSearch = useSearch({ strict: false })
  const search = {
    turno_orden: typeof rawSearch.turno_orden === 'string' ? rawSearch.turno_orden : undefined,
    turno_dia: typeof rawSearch.turno_dia === 'string' ? rawSearch.turno_dia : undefined,
    turno_encargada: typeof rawSearch.turno_encargada === 'string' ? rawSearch.turno_encargada : undefined,
    turno_q: typeof rawSearch.turno_q === 'string' ? rawSearch.turno_q : undefined,
  }
  const navigate = useNavigate()
  const filters: DutyFilters = {
    orden: search.turno_orden === 'desc' ? 'desc' : 'asc',
    dia: (search.turno_dia ?? '')
      .split(',')
      .filter((v): v is 'sunday' | 'other' => v === 'sunday' || v === 'other'),
    encargada: (search.turno_encargada ?? '').split(',').filter(Boolean),
    q: search.turno_q ?? '',
  }
  const setFilters = (patch: Record<string, string | undefined>) => {
    void navigate({ to: '/equipo', search: (old) => ({ ...old, ...patch }), replace: true })
  }
  const toggle = (key: 'turno_dia' | 'turno_encargada', values: string[], value: string) => {
    const next = values.includes(value) ? values.filter((v) => v !== value) : [...values, value]
    setFilters({ [key]: next.join(',') || undefined })
  }
  const rows = query.data?.rows ?? []
  const candidates = query.data?.candidates ?? []
  const names = new Map<string, string>([
    ...rows.map((r): [string, string] => [r.profile_id, r.full_name]),
    ...candidates.map((r): [string, string] => [r.id, r.full_name]),
    ['none', 'Sin asignar'],
  ])
  const busy = save.isPending || clear.isPending
  const error = save.error ?? clear.error
  const close = () => {
    if (!busy) setAction(null)
  }
  async function execute(next: Action) {
    try {
      if (next.profileId) await save.mutateAsync({ date: next.date, profileId: next.profileId })
      else await clear.mutateAsync(next.date)
      toast(next.profileId ? '✓ Turno asignado' : '✓ Turno quitado', 'success')
      setAction(null)
    } catch {
      // La mutación conserva el error; el diálogo queda abierto para corregir o reintentar.
    }
  }
  function assign(date: string, profileId: string, existing?: DutyRow) {
    save.reset()
    clear.reset()
    const name = candidates.find((p) => p.id === profileId)?.full_name ?? ''
    const question = existing && existing.profile_id !== profileId ? replaceQuestion(existing, name) : null
    const next = { date, profileId, question, replace: !!question }
    setAction(next)
    if (!question) void execute(next)
  }
  function remove(row: DutyRow) {
    save.reset()
    clear.reset()
    setAction({ date: row.work_date, question: `¿Quitar el turno del ${dayLabel(row.work_date)}?` })
  }
  const activeFilters = [
    ...(search.turno_orden
      ? [
          {
            key: 'turno_orden',
            label: filters.orden === 'desc' ? 'Fecha: más reciente primero' : 'Fecha: más antigua primero',
          },
        ]
      : []),
    ...(filters.dia?.length
      ? [{ key: 'turno_dia', label: filters.dia.map((v) => DAY_NAMES[v]).join(', ') }]
      : []),
    ...(filters.encargada?.length
      ? [{ key: 'turno_encargada', label: filters.encargada.map((v) => names.get(v) ?? v).join(', ') }]
      : []),
    ...(filters.q ? [{ key: 'turno_q', label: `Contiene: ${filters.q}` }] : []),
  ]
  function table(shown: DutyRow[], historical: boolean) {
    const canEdit = !!query.data?.can_edit && !historical
    const inlineAssigner = !!query.data?.can_edit
    return (
      <div className="max-w-full overflow-x-auto rounded-2xl bg-white ring-1 ring-ink/10">
        <table
          className={`w-full table-fixed text-sm ${canEdit ? 'min-w-[42rem]' : 'min-w-[38rem]'}`}
          aria-label={historical ? 'Turnos anteriores' : 'Turnos de encargada'}
        >
          <colgroup>
            <col className="w-28" />
            <col className="w-24" />
            <col />
            {!inlineAssigner && <col />}
            {canEdit && <col className="w-[21rem]" />}
          </colgroup>
          <thead className="bg-ink text-gold-light">
            <tr>
              <th
                scope="col"
                aria-sort={
                  (historical && !search.turno_orden) || filters.orden === 'desc' ? 'descending' : 'ascending'
                }
              >
                <ColumnFilter
                  label="Fecha"
                  active={!!search.turno_orden}
                  onClear={() => setFilters({ turno_orden: undefined })}
                >
                  <FilterOptions
                    noun="orden"
                    value={search.turno_orden}
                    onPick={(v) => setFilters({ turno_orden: v })}
                    options={[
                      { value: 'asc', label: 'Más antigua primero' },
                      { value: 'desc', label: 'Más reciente primero' },
                    ]}
                  />
                </ColumnFilter>
              </th>
              <th scope="col">
                <ColumnFilter
                  label="Día"
                  active={!!filters.dia?.length}
                  onClear={() => setFilters({ turno_dia: undefined })}
                >
                  {(['sunday', 'other'] as const).map((v) => (
                    <label key={v} className="flex min-h-10 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={filters.dia?.includes(v)}
                        onChange={() => toggle('turno_dia', filters.dia ?? [], v)}
                      />
                      {DAY_NAMES[v]}
                    </label>
                  ))}
                </ColumnFilter>
              </th>
              <th scope="col">
                <ColumnFilter
                  label="Encargada"
                  active={!!filters.encargada?.length || !!filters.q}
                  onClear={() => setFilters({ turno_encargada: undefined, turno_q: undefined })}
                >
                  <TextInput
                    type="search"
                    aria-label="Encargada contiene"
                    placeholder="Contiene…"
                    value={filters.q}
                    onChange={(e) => setFilters({ turno_q: e.target.value || undefined })}
                  />
                  <div className="max-h-64 overflow-y-auto">
                    {[...names].map(([id, name]) => (
                      <label key={id} className="flex min-h-10 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={filters.encargada?.includes(id)}
                          onChange={() => toggle('turno_encargada', filters.encargada ?? [], id)}
                        />
                        {name}
                      </label>
                    ))}
                  </div>
                </ColumnFilter>
              </th>
              {!inlineAssigner && (
                <th scope="col" className={CELL}>
                  Asignado por
                </th>
              )}
              {canEdit && (
                <th scope="col" className={CELL}>
                  Acción
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.work_date} className="h-[61px] border-t border-ink/10 align-top">
                <th scope="row" className={`${CELL} whitespace-nowrap font-normal`}>
                  {dayLabel(r.work_date)}
                </th>
                <td className={CELL}>{DAY_NAMES[dayKind(r.work_date)]}</td>
                <td className={CELL}>
                  <div className="truncate" title={r.full_name ?? undefined}>
                    {r.full_name ?? <Badge>Sin asignar</Badge>}
                  </div>
                  {inlineAssigner && r.id && (
                    <div
                      className="truncate text-xs text-ink/60"
                      title={r.updated_by_name ?? r.created_by_name ?? undefined}
                    >
                      por {r.updated_by_name ?? r.created_by_name ?? '—'}
                    </div>
                  )}
                </td>
                {!inlineAssigner && (
                  <td className={CELL}>
                    <div className="truncate" title={r.updated_by_name ?? r.created_by_name ?? undefined}>
                      {r.updated_by_name ?? r.created_by_name ?? '—'}
                    </div>
                  </td>
                )}
                {canEdit && (
                  <td className={CELL}>
                    {r.editable && (
                      <Assignment
                        key={`${r.work_date}:${r.profile_id}`}
                        row={r}
                        candidates={candidates}
                        onAssign={(id) => assign(r.work_date, id, r)}
                        onClear={() => remove(r)}
                      />
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="p-4 text-ink/60">No hay turnos que coincidan.</p>}
      </div>
    )
  }
  return (
    <section data-testid="duty-section" aria-labelledby="duty-title" className="flex min-w-0 flex-col gap-3">
      <h2 id="duty-title" className="font-display text-xl font-semibold">
        Turnos de encargada
      </h2>
      {query.isPending && <p>Cargando turnos…</p>}
      {query.isError && (
        <p role="alert" className="text-rb-red">
          {query.error.message}
        </p>
      )}
      {query.data && (
        <>
          {!!activeFilters.length && (
            <div className="flex flex-wrap gap-2 text-sm text-ink/70">
              <span>Filtros:</span>
              {activeFilters.map((f) => (
                <button
                  key={f.key}
                  className="break-all underline"
                  onClick={() => setFilters({ [f.key]: undefined })}
                >
                  {f.label} ✕
                </button>
              ))}
              <span>·</span>
              <button
                className="underline"
                onClick={() =>
                  setFilters({
                    turno_orden: undefined,
                    turno_dia: undefined,
                    turno_encargada: undefined,
                    turno_q: undefined,
                  })
                }
              >
                Limpiar todo
              </button>
            </div>
          )}
          {table(filterDutyRows(dutyRows(rows, today, 8), filters), false)}
          <div className="flex flex-wrap gap-2">
            {query.data.can_edit && (
              <Button variant="secondary" onClick={() => setOther((v) => !v)}>
                {other ? 'Cerrar otra fecha' : '+ Otra fecha'}
              </Button>
            )}
            <Button variant="secondary" onClick={() => setPrevious((v) => !v)}>
              {previous ? 'Ocultar anteriores' : 'Ver anteriores'}
            </Button>
          </div>
          {other && query.data.can_edit && (
            <OtherDate today={today} candidates={candidates} onAssign={assign} />
          )}
          {previous &&
            table(
              filterDutyRows(pastRows(rows, today), {
                ...filters,
                orden: search.turno_orden ? filters.orden : 'desc',
              }),
              true,
            )}
        </>
      )}
      <Dialog
        open={!!action}
        onOpenChange={(open) => !open && close()}
        title={action?.profileId ? 'Asignar turno' : 'Quitar turno'}
      >
        {action && (
          <div className="flex flex-col gap-4">
            <p>{action.question ?? `Asignar el turno del ${dayLabel(action.date)}.`}</p>
            {error && (
              <p role="alert" className="text-rb-red">
                {error.message}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={busy} onClick={close}>
                Cancelar
              </Button>
              <Button disabled={busy} onClick={() => void execute(action)}>
                {busy
                  ? 'Guardando…'
                  : action.profileId
                    ? action.replace
                      ? 'Reemplazar'
                      : 'Asignar'
                    : 'Quitar'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  )
}
