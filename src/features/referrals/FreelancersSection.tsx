import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { normalizeText } from '@/lib/search'
import { laPazDate } from '@/lib/dates'
import { Button } from '@/ui/Button'
import { ColumnFilter } from '@/ui/ColumnFilter'
import { Dialog } from '@/ui/Dialog'
import { Field, TextInput } from '@/ui/Field'
import {
  addFreelancerBranch, blockFreelancer, getFreelancer, mergeReferrer, reactivateFreelancerBranch,
  removeFreelancerBranch, reviewFreelancer, saveFreelancer, unblockFreelancer,
  useFreelancerDetail, useFreelancerPeople,
} from './api'
import {
  BLOCK_REASONS, REMOVE_REASONS, ciError, ciKey, filterFreelancerRows, reasonError, statusLabel,
  type FreelancerRow,
} from './freelancerPeople'
import { inputCls, type ReferralScope } from './parts'

const COLUMNS = ['Nombre', 'CI', 'Celular', 'Sucursales', 'Estado', 'Alta nueva', 'Ingreso'] as const
const ACTIONS: Record<string, string> = {
  created: 'Creado', branch_added: 'Sumado a sucursal', branch_removed: 'Baja en sucursal',
  branch_reactivated: 'Reactivado', blocked: 'Bloqueado', unblocked: 'Desbloqueado',
  edited: 'Ficha editada', ci_completed: 'CI completado', reviewed: 'Alta revisada',
}
const reasonLabel = (reason: string | null) => [...REMOVE_REASONS, ...BLOCK_REASONS, { value: 'blocked', label: 'Bloqueado' }]
  .find((r) => r.value === reason)?.label ?? reason
function cells(r: FreelancerRow): string[] {
  return [r.name, r.ci ?? '—', r.phone ?? '—', r.branches.map((b) => `${b.branch_name} (${b.active ? 'Activo' : 'Baja'})`).join(', '),
    statusLabel(r.status), r.needs_review ? 'Sí' : 'No', r.joined_on ?? '—']
}

export function FreelancersSection({ s }: { s: ReferralScope }) {
  const query = useFreelancerPeople()
  const [shortcut, setShortcut] = useState<string>()
  // Nombre, CI y celular permanecen en memoria: nunca en la URL.
  const [filters, setFilters] = useState<Record<number, string>>({})
  const [sort, setSort] = useState({ column: 0, desc: false })
  const [selected, setSelected] = useState<FreelancerRow | null>(null)
  const all = query.data ?? []
  const rows = filterFreelancerRows(all, { shortcut, branch: s.branch })
    .filter((r) => Object.entries(filters).every(([column, q]) => normalizeText(cells(r)[Number(column)] ?? '').includes(normalizeText(q))))
    .sort((a, b) => (cells(a)[sort.column] ?? '').localeCompare(cells(b)[sort.column] ?? '', 'es', { numeric: true }) * (sort.desc ? -1 : 1))
  return <section className="flex min-w-0 flex-col gap-4 rounded-3xl bg-white p-4">
    <h2 className="text-xl font-semibold">Freelancers</h2>
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" aria-pressed={shortcut === 'review'} onClick={() => setShortcut(shortcut === 'review' ? undefined : 'review')}>
        Altas nuevas sin revisar ({all.filter((r) => r.needs_review).length})
      </Button>
      <Button variant="secondary" aria-pressed={shortcut === 'missing_ci'} onClick={() => setShortcut(shortcut === 'missing_ci' ? undefined : 'missing_ci')}>
        Falta CI ({all.filter((r) => r.status === 'missing_ci').length})
      </Button>
      <Button variant="ghost" onClick={() => { setShortcut(undefined); setFilters({}) }}>Quitar filtros</Button>
    </div>
    {query.isError ? <p role="alert">{query.error.message}</p> : query.isPending ? <p>Cargando…</p> : <>
      <div className="max-w-full overflow-x-auto">
        <table className="w-full min-w-[56rem] text-left text-sm" aria-label="Freelancers">
          <thead className="bg-ink text-white"><tr>{COLUMNS.map((label, i) => <th key={label} scope="col"
            aria-sort={sort.column === i ? sort.desc ? 'descending' : 'ascending' : 'none'}>
            <ColumnFilter label={label} active={!!filters[i]} onClear={() => setFilters({ ...filters, [i]: '' })}>
              <input type="search" aria-label={`Buscar ${label}`} value={filters[i] ?? ''} className={`${inputCls} w-full`}
                onChange={(e) => setFilters({ ...filters, [i]: e.target.value })} />
              <div className="flex gap-2 p-2">
                <Button variant="secondary" onClick={() => setSort({ column: i, desc: false })}>Ascendente</Button>
                <Button variant="secondary" onClick={() => setSort({ column: i, desc: true })}>Descendente</Button>
              </div>
            </ColumnFilter>
          </th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.key} className="cursor-pointer border-b border-ink/10 hover:bg-cream" onClick={() => setSelected(r)}>
            {cells(r).map((value, i) => <td key={i} className="px-4 py-3">{i === 0
              ? <button type="button" className="text-left font-semibold" onClick={() => setSelected(r)}>{value}</button> : value}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {!rows.length && <p>No hay freelancers con estos filtros.</p>}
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
