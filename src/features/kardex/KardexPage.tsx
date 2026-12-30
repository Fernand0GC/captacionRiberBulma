import { useEffect, useRef, useState } from 'react'
import { useBlocker, useNavigate, useSearch } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import { useBranchScope } from '../auth/useBranchScope'
import { formatDay, formatWhen } from '../transit/logic'
import { laPazDate } from '@/lib/dates'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { PageTitle } from '@/ui/PageTitle'
import { request, explain, type Branch, type Draft, type Entry } from './api'
import { createAutosave, saveOnHide, type SaveState } from './autosave'
import { addItem, clean, findSame, problems, salesCheck, type Kind, type Problem } from './logic'
import { input } from './Equipment'
import { Section, titles } from './Section'

export function KardexPage() {
  const { profile } = useAuth()
  const { options, branches } = useBranchScope()
  const search = useSearch({ from: '/app/kardex/kardex' })
  const navigate = useNavigate({ from: '/kardex' })
  const [today] = useState(() => laPazDate(new Date()))
  const d = search.dia
  const day =
    d &&
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    d <= today &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().startsWith(d)
      ? d
      : today
  const branch = options?.find((b) => String(b.id) === search.sucursal) ?? options?.[0]
  const [version, setVersion] = useState(0)
  const key = [profile?.id, branch?.id, day, version]
  const query = useQuery({
    queryKey: ['kardex_get', ...key],
    enabled: !!branch,
    gcTime: 0,
    staleTime: 0,
    queryFn: () => request('kardex_get', { p_branch: branch?.id, p_day: day }),
    refetchInterval: day === today ? 300000 : false,
  })
  function change(patch: Record<string, string>) {
    void navigate({ search: { dia: day, sucursal: String(branch?.id), ...patch }, replace: true })
  }
  return (
    <main className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-1 gap-4 p-3 sm:p-6">
      <PageTitle title="Kárdex" subtitle={options?.length === 1 ? branch?.name : undefined} />
      <div className="flex flex-wrap gap-3">
        <label className="min-w-0 flex-auto">
          Día
          <input
            className={input}
            type="date"
            value={day}
            max={today}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid) change({ dia: e.target.value })
            }}
          />
        </label>
        {options && options.length > 1 && (
          <label className="min-w-0 flex-auto">
            Sucursal
            <select
              className={input}
              value={branch?.id}
              onChange={(e) => change({ sucursal: e.target.value })}
            >
              {options.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {(branches.isError && !branches.data) || (query.isError && !query.data) ? (
        <div role="alert">
          {explain(query.error)}{' '}
          <Button onClick={() => void (branches.isError ? branches.refetch() : query.refetch())}>
            Reintentar
          </Button>
        </div>
      ) : !branch && !branches.isPending ? (
        <p>No tienes una sucursal asignada.</p>
      ) : query.data && branches.data ? (
        <Editor
          key={key.join('/')}
          data={query.data}
          branches={branches.data.filter((b) => b.id !== branch?.id)}
          reload={() => setVersion((v) => v + 1)}
        />
      ) : (
        <p>Cargando kárdex…</p>
      )}
    </main>
  )
}

function Notices({ data }: { data: Entry }) {
  const { previous, unclosed_day, riber, incoming, arrived, branch_id } = data
  const { profile } = useAuth()
  const navigate = useNavigate({ from: '/kardex' })
  // El plazo y las excepciones por reapertura se deciden en la base para ese día.
  const pending = useQuery({
    queryKey: ['kardex_get', profile?.id, branch_id, unclosed_day, 'notice'],
    enabled: !!unclosed_day,
    gcTime: 0,
    queryFn: () => request('kardex_get', { p_branch: branch_id, p_day: unclosed_day }),
    select: (entry) => entry.can_edit,
  })
  return (
    <>
      {!data.in_report ? (
        <p>Esta sucursal está fuera del reporte.</p>
      ) : (
        !data.can_edit && data.status !== 'closed' && <p>El plazo de edición terminó.</p>
      )}
      {previous && (
        <p>
          Saldo del {formatDay(previous.day)} · {previous.source === 'riber' ? 'Riber Bulma' : 'Captación'}
        </p>
      )}
      {unclosed_day && (
        <p>
          Quedó sin cerrar el {formatDay(unclosed_day)}.{' '}
          {pending.data === false ? (
            'Pide a tu jefa de ventas que lo cierre'
          ) : (
            <Button
              variant="secondary"
              onClick={() =>
                void navigate({ search: { dia: unclosed_day, sucursal: String(branch_id) }, replace: true })
              }
            >
              Abrir
            </Button>
          )}
        </p>
      )}
      {riber && (
        <p>
          En Riber Bulma ya está {riber.status === 'draft' ? 'en borrador' : 'cerrado'}
          {riber.closed_by ? ' · ' + riber.closed_by : ''}.
        </p>
      )}
      {incoming.map((i, n) => (
        <p key={n}>
          {i.branch} te envió {i.units} {i.name}.
        </p>
      ))}
      {(arrived.phones > 0 || arrived.appliances > 0) && (
        <p>
          Llegó de Compras · Celulares {arrived.phones} · Electro {arrived.appliances}
        </p>
      )}
    </>
  )
}

function useDraft(entry: Entry) {
  const [draft, setDraft] = useState<Draft>({ items: entry.items, note: entry.note })
  const [state, setState] = useState<SaveState | null>(
    entry.updated_at ? { status: 'saved', at: entry.updated_at } : null,
  )
  const auto = useRef<ReturnType<typeof createAutosave<Draft>> | null>(null)
  const client = useQueryClient()
  useEffect(() => {
    const current = createAutosave<Draft>({
      revision: entry.revision,
      onState: setState,
      save: async (revision, d) => {
        const result = await request('kardex_save', {
          p_branch: entry.branch_id,
          p_day: entry.day,
          p_revision: revision,
          p_items: d.items,
          p_note: d.note,
        })
        void client.invalidateQueries({ queryKey: ['night_kardex', entry.day] })
        return result
      },
    })
    auto.current = current
    const unsubscribe = saveOnHide(current)
    return () => {
      unsubscribe()
      current.stop()
    }
  }, [entry, client])
  function update(next: Draft) {
    setDraft(next)
    auto.current?.change(next)
  }
  return { draft, state, auto, update }
}

function Editor({ data, branches, reload }: { data: Entry; branches: Branch[]; reload: () => void }) {
  // La revisión y los iniciales pertenecen a la copia abierta. Solo se refrescan avisos y ventas.
  const [entry] = useState(data)
  const { draft, state, auto, update } = useDraft(entry)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [issues, setIssues] = useState<Problem[]>([])
  const [dialog, setDialog] = useState<'close' | 'reopen' | null>(null)
  const [reason, setReason] = useState('')
  const [selected, select] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [moving, setMoving] = useState(false)
  const [reset, setReset] = useState(0)
  const client = useQueryClient()
  const { items, note } = draft
  const previous = entry.previous?.items ?? null
  const checks = salesCheck(items, data.sales)
  const differences = checks.filter((c) => c.difference)
  const stale = conflict || state?.status === 'conflict'
  const locked = !entry.can_edit || busy || stale
  useBlocker({
    enableBeforeUnload: () => busy || !!auto.current?.pending(),
    shouldBlockFn: async () => {
      if (busy) return true
      if (!auto.current?.pending()) return false
      try {
        await auto.current.flush()
        return false
      } catch {
        return !window.confirm('No se pudo guardar. ¿Salir y descartar los cambios pendientes?')
      }
    },
  })
  function clear() {
    setQuery('')
    setMoving(false)
    setReset((n) => n + 1)
    select(null)
  }
  function choose(kind: Kind, name: string, duplicate = false) {
    const next = addItem(items, kind, name)
    const item = duplicate
      ? next
          .slice()
          .reverse()
          .find((i) => i.class === kind && i.name === name)
      : findSame(next, kind, name)
    if (!item) return
    if (next !== items) {
      if (locked) return
      setIssues([])
      item.initial = findSame(previous ?? [], kind, name)?.units ?? 0
      update({ items: next, note })
    }
    clear()
    const index = next.indexOf(item)
    select(index)
    requestAnimationFrame(() =>
      document.getElementById('equipment-' + index)?.scrollIntoView({ block: 'center' }),
    )
  }
  async function submit(action: 'close' | 'reopen', confirmed = false) {
    setBusy(true)
    setError('')
    setDialog(null)
    try {
      const revision = await auto.current!.flush()
      const args = { p_branch: entry.branch_id, p_day: entry.day, p_revision: revision }
      if (action === 'close') {
        const list = problems(items, previous)
        setIssues(list)
        if (list.length) return
        if (!confirmed && differences.length) {
          setDialog('close')
          return
        }
        await request('kardex_close', { ...args, p_items: items, p_note: note })
      } else await request('kardex_reopen', { ...args, p_reason: reason })
      void client.invalidateQueries({ queryKey: ['night_kardex', entry.day] })
      reload()
    } catch (e) {
      if (e instanceof Error && ['stale_revision', 'already_closed', 'not_closed'].includes(e.message))
        setConflict(true)
      else setError(explain(e))
    } finally {
      setBusy(false)
    }
  }
  function refresh() {
    if (!auto.current?.pending() || window.confirm('¿Descartar los cambios sin guardar y recargar?')) reload()
  }
  return (
    <>
      <div className="space-y-1 rounded-2xl bg-white p-4 text-sm [overflow-wrap:anywhere]" aria-live="polite">
        <strong className="text-base">
          {entry.status === 'closed'
            ? 'Cerrado · ' + entry.closed_by_name + ' · ' + formatWhen(entry.closed_at!)
            : entry.status === 'draft' || state !== null
              ? 'En borrador'
              : 'Sin empezar'}
        </strong>
        {state?.status === 'saving' && <p>Guardando…</p>}
        {state?.status === 'saved' && <p>Guardado {formatWhen(state.at).slice(-5)}</p>}
        {state?.status === 'error' && <p className="text-rb-red">Sin guardar · reintentando</p>}
        {stale && (
          <p>
            Otra persona lo cambió ·{' '}
            <Button variant="secondary" onClick={refresh}>
              Recargar
            </Button>
          </p>
        )}
        <Notices data={{ ...data, previous: entry.previous }} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          className={input + ' sm:w-64'}
          value={query}
          aria-label="Buscar en el kárdex"
          placeholder="Buscar en el kárdex…"
          onChange={(e) => {
            setQuery(e.target.value)
            select(null)
          }}
        />
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={moving}
            onChange={(e) => {
              setMoving(e.target.checked)
              select(null)
            }}
          />
          Solo con movimiento
        </label>
        <Button variant="ghost" onClick={clear}>
          Limpiar filtros
        </Button>
      </div>
      {checks.map((check) => (
        <Section
          key={check.class + reset}
          check={check}
          read={data.sales_read_at ? formatWhen(data.sales_read_at) : ''}
          items={items}
          previous={previous}
          locked={locked}
          branches={branches}
          branch={entry.branch_id}
          query={query}
          moving={moving}
          selected={selected}
          select={select}
          update={(next) => {
            update({ items: next, note })
            setIssues([])
          }}
          choose={choose}
        />
      ))}
      <label>
        Observación del día
        <textarea
          className={input + ' py-2'}
          maxLength={500}
          disabled={locked}
          value={note}
          onChange={(e) => update({ items, note: e.target.value })}
        />
      </label>
      {issues.length > 0 && (
        <div role="alert" className="grid min-w-0 gap-1 text-rb-red">
          <strong>Antes de cerrar</strong>
          {issues.map((p, n) => (
            <button
              className="min-h-11 text-left [overflow-wrap:anywhere]"
              key={n}
              onClick={() =>
                p.class && p.name
                  ? choose(p.class, p.name, p.code === 'duplicate')
                  : document.getElementById('section-phone')?.scrollIntoView()
              }
            >
              {p.name && p.name + ' · '}
              {p.message}
            </button>
          ))}
        </div>
      )}
      {error && (
        <div role="alert">
          {error}{' '}
          <Button variant="secondary" onClick={refresh}>
            Recargar
          </Button>
        </div>
      )}
      {entry.can_edit && (
        <Button disabled={locked} onClick={() => void submit('close')}>
          Cerrar kárdex
        </Button>
      )}
      {entry.can_reopen && !stale && (
        <Button disabled={busy} onClick={() => setDialog('reopen')}>
          Reabrir
        </Button>
      )}
      <Dialog
        open={!!dialog}
        title={dialog === 'reopen' ? 'Reabrir kárdex' : 'Las ventas no coinciden'}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
      >
        {dialog === 'reopen' ? (
          <label>
            Motivo de reapertura
            <input
              className={input}
              maxLength={200}
              placeholder="Al menos 5 letras"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        ) : (
          differences.map((c) => (
            <p key={c.class}>
              {titles[c.class]} · Vendidos: {c.loaded} · Sistema: {c.system}
            </p>
          ))
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setDialog(null)}>
            Cancelar
          </Button>
          <Button
            disabled={busy || (dialog === 'reopen' && clean(reason).length < 5)}
            onClick={() => dialog && void submit(dialog, true)}
          >
            {dialog === 'reopen' ? 'Reabrir' : 'Confirmar cierre'}
          </Button>
        </div>
      </Dialog>
    </>
  )
}
