import { useEffect, useMemo, useState } from 'react'
import { useBlocker, useNavigate, useSearch } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import { useBranchScope } from '../auth/useBranchScope'
import { formatDay, formatWhen } from '../transit/logic'
import { laPazDate } from '@/lib/dates'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { PageTitle } from '@/ui/PageTitle'
import { request, explain, type Branch, type Entry } from './api'
import { useDraft } from './useDraft'
import { storageKey } from './recovery'
import {
  addItem,
  balanceChanges,
  refreshInitials,
  clean,
  findSame,
  problems,
  salesCheck,
  type Kind,
  type Problem,
} from './logic'
import { movedChanges, resetItems, resetSummary } from './reset'
import { KardexPrint } from './KardexPrint'
import { input } from './Equipment'
import { Section, titles } from './Section'

const shortDay = (day: string) => formatDay(day).slice(0, 5)
function useToday() {
  const [today, setToday] = useState(() => laPazDate(new Date()))
  useEffect(() => {
    function check() {
      setToday(laPazDate(new Date()))
    }
    const timer = window.setInterval(check, 30000)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}

export function KardexPage() {
  const { profile, session } = useAuth()
  const { options, branches } = useBranchScope()
  const search = useSearch({ from: '/app/kardex/kardex' })
  const navigate = useNavigate({ from: '/kardex' })
  const today = useToday()
  const d = search.dia
  // Sin parámetro, conservar el día que se abrió aunque pase la medianoche.
  const day = useMemo(() => {
    const opened = laPazDate(new Date())
    return d &&
      /^\d{4}-\d\d-\d\d$/.test(d) &&
      d <= opened &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().startsWith(d)
      ? d
      : opened
  }, [d])
  const branch = options?.find((b) => String(b.id) === search.sucursal) ?? options?.[0]
  const [version, setVersion] = useState(0)
  const key = [session?.user.id, profile?.id, branch?.id, day, version]
  const query = useQuery({
    queryKey: ['kardex_get', ...key],
    enabled: !!branch && !!session && !!profile,
    gcTime: 0,
    staleTime: 0,
    queryFn: () => request('kardex_get', { p_branch: branch?.id, p_day: day }),
    refetchInterval: 300000,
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
      {day !== today && (
        <p>
          Ya es {shortDay(today)} · Estás en el kárdex del {shortDay(day)}{' '}
          <Button variant="secondary" onClick={() => change({ dia: today })}>
            Ir a hoy
          </Button>
        </p>
      )}
      {(branches.isError && !branches.data) || (query.isError && !query.data) ? (
        <div role="alert">
          {explain(query.error)}{' '}
          <Button onClick={() => void (branches.isError ? branches.refetch() : query.refetch())}>
            Reintentar
          </Button>
        </div>
      ) : !branch && !branches.isPending ? (
        <p>No tienes una sucursal asignada.</p>
      ) : query.data && branch && branches.data && session && profile ? (
        <Editor
          key={key.join('/')}
          localKey={storageKey(session.user.id, profile.id, query.data)}
          data={query.data}
          branch={branch.name}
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

function Editor({
  data,
  branch,
  branches,
  reload,
  localKey,
}: {
  localKey: string
  data: Entry
  branch: string
  branches: Branch[]
  reload: () => void
}) {
  // Se conserva la copia abierta y se compara con el saldo de cada relectura.
  const [entry] = useState(data)
  const { draft, state, auto, update, choice, discard, recovered } = useDraft(entry, localKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [issues, setIssues] = useState<Problem[]>([])
  const [dialog, setDialog] = useState<'close' | 'reopen' | null>(null)
  const [action, setAction] = useState<'reset' | 'refresh' | null>(null)
  const [undo, setUndo] = useState<typeof draft.items | null>(null)
  const [reason, setReason] = useState('')
  const [selected, select] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [moving, setMoving] = useState(false)
  const [reset, setReset] = useState(0)
  const client = useQueryClient()
  const { items, note } = draft
  const previous = data.previous?.items ?? null
  const changed = balanceChanges(items, previous).length
  const checks = salesCheck(items, data.sales)
  const differences = checks.filter((c) => c.difference)
  const stale = conflict || state?.status === 'conflict'
  const locked = !entry.can_edit || !data.can_edit || busy || stale || !!choice
  const summary = useMemo(() => resetSummary(items, previous), [items, previous])
  const closed =
    entry.status === 'closed'
      ? 'Cerrado · ' + entry.closed_by_name + ' · ' + formatWhen(entry.closed_at!)
      : null
  const started = entry.status === 'draft' || state !== null
  useBlocker({
    enableBeforeUnload: () => busy || !!auto.current?.pending(),
    shouldBlockFn: async () => {
      if (busy) return true
      if (!auto.current?.pending()) return false
      try {
        await auto.current.flush()
        return false
      } catch {
        if (!window.confirm('No se pudo guardar. ¿Salir y descartar los cambios pendientes?')) return true
        discard()
        return false
      }
    },
  })
  function clear() {
    setQuery('')
    setMoving(false)
    setReset((n) => n + 1)
    select(null)
  }
  function changeItems(next: typeof items, restore: typeof items | null = null) {
    if (locked) return
    setUndo(restore)
    setIssues([])
    setError('')
    update({ items: next, note })
  }
  function applyInitials() {
    clear()
    setAction(null)
    changeItems(refreshInitials(items, previous))
  }
  function choose(kind: Kind, name: string, duplicate = false) {
    const next = addItem(items, kind, name, findSame(previous ?? [], kind, name))
    const item = duplicate
      ? next
          .slice()
          .reverse()
          .find((i) => i.class === kind && i.name === name)
      : findSame(next, kind, name)
    if (!item) return
    if (next !== items) {
      if (locked) return
      changeItems(next)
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
    if (auto.current?.pending()) {
      if (!window.confirm('¿Descartar los cambios sin guardar y recargar?')) return
      discard()
    }
    reload()
  }
  return (
    <>
      <KardexPrint
        branch={branch}
        branches={branches}
        day={entry.day}
        status={closed ?? (started ? 'BORRADOR' : 'SIN EMPEZAR')}
        {...draft}
      />
      <div className="space-y-1 rounded-2xl bg-white p-4 text-sm [overflow-wrap:anywhere]" aria-live="polite">
        <strong className="text-base">{closed ?? (started ? 'En borrador' : 'Sin empezar')}</strong>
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
        {state?.status === 'rejected' && <p role="alert">Sin guardar · {explain(state.error)}</p>}
        {recovered && <p>Recuperamos lo que no se había guardado</p>}
        {choice && (
          <div>
            <p>
              Hay cambios sin guardar de las {formatWhen(new Date(choice.pending.at).toISOString()).slice(-5)}
              .{' '}
              {choice.action === 'locked'
                ? data.status === 'closed'
                  ? 'El kárdex está cerrado.'
                  : 'Ya no puedes editar este día.'
                : 'La versión guardada cambió.'}
            </p>
            {choice.action === 'ask' && data.can_edit && (
              <Button onClick={() => update(choice.pending.draft)}>Usar lo mío</Button>
            )}
            <Button variant="secondary" onClick={discard}>
              Descartar
            </Button>
          </div>
        )}
        <Notices data={data} />
        {data.balance_changed && data.previous && (
          <p>
            El saldo del {shortDay(data.previous.day)} cambió después de cerrar
            {!data.can_reopen && ' · Pide a tu jefa de ventas que lo reabra'}
          </p>
        )}
        {changed > 0 && data.can_edit && !choice && (
          <p>
            En {changed} {changed === 1 ? 'equipo' : 'equipos'} el inicial no coincide con el saldo anterior.{' '}
            <Button
              variant="secondary"
              disabled={locked}
              onClick={() => {
                if (movedChanges(items, previous)) setAction('refresh')
                else applyInitials()
              }}
            >
              Actualizar iniciales
            </Button>
          </p>
        )}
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
        {!locked && summary && (
          <Button variant="secondary" onClick={() => setAction('reset')}>
            Empezar de nuevo
          </Button>
        )}
        <Button variant="secondary" onClick={() => window.print()}>
          Imprimir
        </Button>
      </div>
      {undo && !locked && (
        <p role="status">
          Se borró lo cargado.{' '}
          <Button
            variant="secondary"
            onClick={() => {
              clear()
              changeItems(undo)
            }}
          >
            Deshacer
          </Button>
        </p>
      )}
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
          update={changeItems}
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
        open={!!action && !locked && !!summary}
        title={
          action === 'refresh' ? 'Ya hay movimientos cargados' : 'Empezar de nuevo el ' + formatDay(entry.day)
        }
        onOpenChange={(open) => {
          if (!open) setAction(null)
        }}
      >
        {action === 'refresh' ? (
          <p>
            Si estos movimientos son del día anterior, al actualizar los iniciales se contarían dos veces los
            ingresos y se descontarían dos veces las salidas.
          </p>
        ) : (
          summary && (
            <>
              <p>Se borrarán los movimientos, los motivos y las sucursales elegidas.</p>
              <p>
                Vendidos: {summary.sold} · Ingresos: {summary.income} · Otras salidas: {summary.outgoing}
              </p>
              {summary.held > 0 && (
                <p>
                  Garantía y prestados{' '}
                  {data.previous ? 'vuelven a como estaban en el último cierre' : 'quedan en cero'}:{' '}
                  {summary.held} {summary.held === 1 ? 'equipo' : 'equipos'}.
                </p>
              )}
              {summary.removed > 0 && <p>Equipos que se quitarán: {summary.removed}</p>}
              <p className="mt-2">
                {data.previous
                  ? 'Se usarán los iniciales del cierre del ' + formatDay(data.previous.day) + '.'
                  : 'No hay cierre anterior. Se conservarán los equipos y sus iniciales.'}{' '}
                Se conservará la observación.
              </p>
            </>
          )
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setAction(null)}>
            Cancelar
          </Button>
          {action === 'refresh' ? (
            <>
              <Button variant="secondary" onClick={applyInitials}>
                Actualizar igual
              </Button>
              <Button onClick={() => setAction('reset')}>Empezar de nuevo</Button>
            </>
          ) : (
            <Button
              onClick={() => {
                clear()
                setAction(null)
                changeItems(resetItems(items, previous), items)
              }}
            >
              Borrar y empezar de nuevo
            </Button>
          )}
        </div>
      </Dialog>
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
