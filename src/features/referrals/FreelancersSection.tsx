import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { laPazDate } from '@/lib/dates'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { Field, TextInput } from '@/ui/Field'
import {
  addFreelancerBranch, blockFreelancer, getFreelancer, mergeReferrer, reactivateFreelancerBranch,
  removeFreelancerBranch, reviewFreelancer, saveFreelancer, unblockFreelancer,
  useFreelancerDetail, useFreelancerPeople,
} from './api'
import {
  BLOCK_REASONS, REMOVE_REASONS, ciError, ciKey, reasonError, statusLabel,
  applyFreelancerView, branchOptions, formatJoined, trayCounts, viewChips, TRAY_LABELS,
  type FreelancerRow, type FreelancerView,
} from './freelancerPeople'
import { inputCls, Tabs, type ReferralScope } from './parts'

const ACTIONS: Record<string, string> = {
  created: 'Creado', branch_added: 'Sumado a sucursal', branch_removed: 'Baja en sucursal',
  branch_reactivated: 'Reactivado', blocked: 'Bloqueado', unblocked: 'Desbloqueado',
  edited: 'Ficha editada', ci_completed: 'CI completado', reviewed: 'Alta revisada',
}
const reasonLabel = (reason: string | null) => [...REMOVE_REASONS, ...BLOCK_REASONS, { value: 'blocked', label: 'Bloqueado' }]
  .find((r) => r.value === reason)?.label ?? reason
function BranchTags({ row }: { row: FreelancerRow }) {
  return <span className="flex flex-wrap gap-1">{row.branches.map((b) => <span key={b.referrer_id}
    title={b.active ? 'Activo' : REMOVE_REASONS.find((r) => r.value === b.reason)?.label ?? (b.reason === 'blocked' ? 'Bloqueado' : 'Dado de baja')}
    className={`max-w-full break-words rounded-full px-2 py-1 text-xs ${b.active ? 'bg-emerald-50 text-emerald-700' : 'bg-ink/5 text-ink/50 line-through'}`}>
    {b.branch_name}
  </span>)}</span>
}
function PersonName({ row }: { row: FreelancerRow }) {
  return <span className="break-words font-semibold">{row.name}{row.needs_review && <span className="ml-2 inline-block rounded-full bg-gold/20 px-2 py-1 text-xs text-ink">Nueva</span>}</span>
}

export function FreelancersSection({ s }: { s: ReferralScope }) {
  const query = useFreelancerPeople()
  // Nombre, CI y celular permanecen en memoria: nunca en la URL.
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<FreelancerRow | null>(null)
  const view: FreelancerView = {
    tray: s.search.bandeja ?? 'all', q, branch: s.search.sucursal ?? null,
    branchState: s.search.en_sucursal ?? null,
    sort: s.search.orden === 'ci' || s.search.orden === 'joined_on' ? s.search.orden : 'name',
    dir: s.search.dir ?? 'asc',
  }
  const all = query.data ?? []
  const rows = applyFreelancerView(all, view)
  const counts = trayCounts(all)
  const branches = branchOptions(all)
  const chips = viewChips(view, new Map(branches.map((b) => [b.id, b.name])))
  function clear() {
    setQ('')
    s.setSearch({ bandeja: undefined, sucursal: undefined, en_sucursal: undefined })
  }
  function removeChip(key: typeof chips[number]['key']) {
    if (key === 'q') setQ('')
    else s.setSearch({ [key === 'tray' ? 'bandeja' : key === 'branch' ? 'sucursal' : 'en_sucursal']: undefined })
  }
  function sortHeader(key: FreelancerView['sort'], label: string) {
    const active = view.sort === key
    return <th scope="col" className="px-3 py-2" aria-sort={active ? view.dir === 'asc' ? 'ascending' : 'descending' : 'none'}>
      <button type="button" className="inline-flex items-center gap-1" onClick={() => s.setSearch({ orden: key, dir: active && view.dir === 'asc' ? 'desc' : 'asc' })}>
        {label}<span aria-hidden>{active ? view.dir === 'asc' ? '↑' : '↓' : '↕'}</span>
      </button>
    </th>
  }
  return <section className="flex min-w-0 flex-col gap-4 rounded-3xl bg-white p-4">
    <h2 className="text-xl font-semibold">Freelancers</h2>
    <Tabs label="Bandejas de freelancers" value={view.tray}
      onChange={(tray) => s.setSearch({ bandeja: tray === 'all' ? undefined : tray })}
      items={(Object.keys(TRAY_LABELS) as FreelancerView['tray'][]).map((v) => ({ v, label: `${TRAY_LABELS[v]} (${counts[v]})` }))} />
    <div className="flex min-w-0 flex-col gap-3 min-[641px]:flex-row min-[641px]:items-end">
      <input type="search" aria-label="Buscar por nombre, CI o celular" placeholder="Buscar por nombre, CI o celular"
        className={`${inputCls} min-w-0 flex-1`} value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="flex min-w-0 flex-col gap-1 text-sm">Sucursal
        <select className={`${inputCls} max-w-full`} value={view.branch ?? ''} onChange={(e) => s.setSearch({ sucursal: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">Todas</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.count})</option>)}
        </select>
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-sm">En la sucursal
        <select className={inputCls} value={view.branchState ?? ''} onChange={(e) => s.setSearch({ en_sucursal: e.target.value === 'active' || e.target.value === 'removed' ? e.target.value : undefined })}>
          <option value="">Todos</option><option value="active">Activo</option><option value="removed">Dado de baja</option>
        </select>
      </label>
    </div>
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span role="status">Mostrando {rows.length} de {all.length}</span>
      {chips.map((chip) => <Button key={chip.key} variant="secondary" className="max-w-full whitespace-normal break-words" onClick={() => removeChip(chip.key)}>{chip.label} ✕</Button>)}
      {chips.length > 0 && <Button variant="ghost" onClick={clear}>Limpiar todo</Button>}
    </div>
    {query.isError ? <p role="alert">{query.error.message}</p> : query.isPending ? <p>Cargando…</p> : rows.length === 0 ? <div className="flex flex-col items-center gap-2 py-6">
      <p>No hay freelancers con estos filtros.</p><Button variant="secondary" onClick={clear}>Limpiar todo</Button>
    </div> : <>
      <div className="hidden max-w-full overflow-x-auto min-[641px]:block">
        <table className="w-full min-w-[48rem] text-left text-sm" aria-label="Freelancers">
          <thead className="border-b border-ink/10 text-ink/60"><tr>
            {sortHeader('name', 'Nombre')}{sortHeader('ci', 'CI')}
            {['Celular', 'Sucursales', 'Estado'].map((label) => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}
            {sortHeader('joined_on', 'Ingreso')}
          </tr></thead>
          <tbody>{rows.map((r) => <tr key={r.key} className="cursor-pointer border-b border-ink/10 hover:bg-cream" onClick={() => setSelected(r)}>
            <td className="px-3 py-3"><button type="button" className="text-left" onClick={() => setSelected(r)}><PersonName row={r} /></button></td>
            <td className="px-3 py-3">{r.ci ?? '—'}</td><td className="px-3 py-3">{r.phone ?? '—'}</td>
            <td className="px-3 py-3"><BranchTags row={r} /></td><td className="px-3 py-3">{statusLabel(r.status)}</td>
            <td className="px-3 py-3 tabular-nums">{formatJoined(r.joined_on)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex min-w-0 flex-col gap-3 min-[641px]:hidden">
        {rows.map((r) => <button key={r.key} type="button" className="flex min-w-0 flex-col gap-2 rounded-xl border border-ink/10 p-3 text-left text-sm hover:bg-cream" onClick={() => setSelected(r)}>
          <PersonName row={r} /><span className="break-all">CI: {r.ci ?? '—'} · Celular: {r.phone ?? '—'}</span>
          <BranchTags row={r} /><span>{statusLabel(r.status)}</span><span>Ingreso: {formatJoined(r.joined_on)}</span>
        </button>)}
      </div>
    </>}
    {selected && <FreelancerDialog key={selected.key} row={all.find((r) => r.key === selected.key) ?? selected}
      all={all} branches={s.options} onClose={() => setSelected(null)} />}
  </section>
}

type Step = { type: 'remove'; referrer: number } | { type: 'block' | 'unblock' | 'add' }
function FreelancerDialog({ row, all, branches, onClose }: {
  row: FreelancerRow; all: FreelancerRow[]; branches: { id: number; name: string }[]; onClose: () => void
}) {
  const qc = useQueryClient()
  const [person, setPerson] = useState(row.freelancer_id)
  const detail = useFreelancerDetail(person)
  const current = detail.data ?? row
  const [draft, setDraft] = useState({ full_name: row.name, ci: row.ci ?? '', phone: row.phone ?? '', joined_on: row.joined_on ?? laPazDate(new Date()) })
  const [step, setStep] = useState<Step | null>(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [branch, setBranch] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mergeTarget, setMergeTarget] = useState<number | null>(null)
  async function run(action: () => Promise<unknown>, done?: () => void) {
    if (busy) return
    setBusy(true); setError('')
    try {
      await action()
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['referrals'] }),
        qc.invalidateQueries({ queryKey: ['org', 'freelancers'] }),
      ])
      setStep(null); done?.()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  function openStep(next: Step) { setReason(''); setNote(''); setBranch(''); setError(''); setStep(next) }
  async function save() {
    const issue = ciError(draft.ci)
    if (issue) { setError(issue); return }
    setMergeTarget(null)
    await run(async () => {
      try {
        const id = await saveFreelancer({ ...draft, ...(person !== null ? { id: person } : { referrer_id: row.referrer_id! }) })
        setPerson(id)
        const saved = await getFreelancer(id)
        setDraft({ full_name: saved.name, ci: saved.ci ?? '', phone: saved.phone ?? '', joined_on: saved.joined_on ?? '' })
      } catch (e) {
        if ((e as Error).message.includes('Únelos.')) {
          const same = all.find((r) => r.freelancer_id !== null && ciKey(r.ci ?? '') === ciKey(draft.ci))
          setMergeTarget(same?.branches.find((b) => b.branch_id === row.branches[0]?.branch_id)?.referrer_id ?? null)
        }
        throw e
      }
    })
  }
  function confirm() {
    if (!step) return
    if (step.type === 'add') {
      if (!branch || person === null) return
      void run(() => addFreelancerBranch(person, Number(branch))); return
    }
    const issue = step.type === 'unblock' ? !note.trim() ? 'Escribe el motivo.' : null : reasonError(reason, note)
    if (issue) { setError(issue); return }
    if (step.type === 'remove') void run(() => removeFreelancerBranch(step.referrer, reason, note))
    else if (person !== null) {
      if (step.type === 'block') void run(() => blockFreelancer(person, reason, note))
      else void run(() => unblockFreelancer(person, note))
    }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }} title={step
    ? { remove: 'Dar de baja', block: 'Bloquear', unblock: 'Desbloquear', add: 'Sumar a una sucursal' }[step.type] : current.name}>
    <div className="flex min-w-0 flex-col gap-4">
      {error && <p role="alert" className="text-sm text-rb-red">{error}</p>}
      {detail.isError && <p role="alert">{detail.error.message}</p>}
      {step ? <>
        <Button variant="ghost" disabled={busy} onClick={() => { setStep(null); setError('') }}>← Volver a la ficha</Button>
        {step.type === 'add' ? <label className="flex flex-col gap-2">Sucursal
          <select className={inputCls} value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="">Elige una sucursal</option>
            {branches.filter((b) => !current.branches.some((x) => x.branch_id === b.id && x.active)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label> : <>
          {step.type === 'block' && <p>Se darán de baja todas sus sucursales activas.</p>}
          {step.type === 'unblock' ? <p>Desbloquear no reactiva sucursales. Después elige cuáles reactivar.</p> : <label className="flex flex-col gap-2">Motivo
            <select className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Elige el motivo</option>
              {(step.type === 'block' ? BLOCK_REASONS : REMOVE_REASONS).map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>}
          <Field label="Nota" required={reason === 'other' || step.type === 'unblock'}>
            {(id) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        </>}
        <Button disabled={busy || (step.type === 'add' && !branch)} onClick={confirm}>{busy ? 'Guardando…' : 'Confirmar'}</Button>
      </> : <>
        {person === null && <p>Falta CI. Completa el nombre y CI para enlazar esta fila a su ficha.</p>}
        <Field label="Nombre" required>{(id) => <TextInput id={id} maxLength={60} value={draft.full_name} onChange={(e) => setDraft({ ...draft, full_name: e.target.value })} />}</Field>
        <Field label="CI" required>{(id) => <TextInput id={id} maxLength={30} value={draft.ci} onChange={(e) => { setMergeTarget(null); setDraft({ ...draft, ci: e.target.value }) }} />}</Field>
        <Field label="Celular" optional>{(id) => <TextInput id={id} type="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />}</Field>
        <Field label="Ingreso">{(id) => <TextInput id={id} type="date" max={laPazDate(new Date())} value={draft.joined_on} onChange={(e) => setDraft({ ...draft, joined_on: e.target.value })} />}</Field>
        <Button disabled={busy} onClick={() => void save()}>{busy ? 'Guardando…' : person === null ? 'Completar CI' : 'Guardar ficha'}</Button>
        {mergeTarget !== null && row.referrer_id !== null && <Button disabled={busy} onClick={() => void run(
          () => mergeReferrer({ from_id: row.referrer_id!, into_id: mergeTarget }), onClose,
        )}>Unir</Button>}
        <h3 className="font-semibold">Sucursales</h3>
        {current.branches.map((b) => <div key={b.referrer_id} className="flex flex-col gap-2 rounded-xl border border-ink/10 p-3">
          <p className="break-words">{b.branch_name} · {b.active ? 'Activo' : 'Baja'}{b.reason ? ` · ${reasonLabel(b.reason)}` : ''}</p>
          <div className="flex flex-wrap gap-2">
            {b.active ? <Button variant="secondary" disabled={busy} onClick={() => openStep({ type: 'remove', referrer: b.referrer_id })}>Dar de baja</Button>
              : <Button variant="secondary" disabled={busy || current.status === 'blocked'} onClick={() => void run(() => reactivateFreelancerBranch(b.referrer_id))}>Reactivar</Button>}
            {b.needs_review && <Button variant="secondary" disabled={busy} onClick={() => void run(() => reviewFreelancer(b.referrer_id))}>Marcar como revisada</Button>}
          </div>
        </div>)}
        {person !== null && <>
          <Button variant="secondary" disabled={busy || current.status === 'blocked'} onClick={() => openStep({ type: 'add' })}>+ Sumar a una sucursal</Button>
          <Button variant="secondary" disabled={busy} onClick={() => openStep({ type: current.status === 'blocked' ? 'unblock' : 'block' })}>
            {current.status === 'blocked' ? 'Desbloquear' : 'Bloquear'}
          </Button>
        </>}
        <h3 className="font-semibold">Historial</h3>
        {detail.isPending && person !== null ? <p>Cargando…</p> : (detail.data?.events ?? row.events ?? []).map((e, i) => <div key={i} className="break-words border-b border-ink/10 pb-2 text-sm">
          <p>{new Date(e.at).toLocaleString('es-BO')} · {e.by_name ?? '—'}</p>
          <p>{ACTIONS[e.action] ?? e.action}{e.branch_name ? ` · ${e.branch_name}` : ''}{e.reason ? ` · ${reasonLabel(e.reason)}` : ''}</p>
          {e.note && <p>{e.note}</p>}
        </div>)}
        {person === null && <p className="text-sm text-ink/60">Al completar el CI, este historial se conserva en la ficha.</p>}
      </>}
    </div>
  </Dialog>
}
