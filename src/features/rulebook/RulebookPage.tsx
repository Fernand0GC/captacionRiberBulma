import { useMemo, useState } from 'react'
import { Link, useSearch } from '@tanstack/react-router'
import { PageTitle } from '@/ui/PageTitle'
import { laPazDate } from '@/lib/dates'
import { useRulebookCurrent, useRulebookVersion, useRulebookVersions } from './api'
import { filterRules, RULE_GROUPS, systemRules, versionState, type ShownRule } from './logic'

const dateText = (value: string | null | undefined) => value ? value.slice(0, 10).split('-').reverse().join('/') : '—'
const publishedDateText = (value: string | null | undefined) =>
  value ? dateText(laPazDate(new Date(value))) : '—'
const stateLabel = { current: 'Vigente', scheduled: 'Programada', previous: 'Anterior', draft: 'Borrador' }

export function RulebookPage() {
  const { version: selectedId } = useSearch({ from: '/app/rulebook/reglas' })
  const current = useRulebookCurrent()
  const versions = useRulebookVersions()
  const selected = useRulebookVersion(selectedId)
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const [source, setSource] = useState<'' | 'management' | 'system'>('')
  const [showVersions, setShowVersions] = useState(false)
  const viewing = selectedId ? selected.data : current.data?.version
  const all = useMemo<ShownRule[]>(() => [
    ...(selectedId ? selected.data?.rules ?? [] : current.data?.rules ?? [])
      .map((r) => ({ ...r, source: 'management' as const })),
    ...systemRules(current.data?.system.shift_cutoff ?? '13:00'),
  ], [selectedId, selected.data?.rules, current.data?.rules, current.data?.system.shift_cutoff])
  const filtered = filterRules(all, { q, group, source: source || undefined })
  const groups = RULE_GROUPS.map((g) => ({ ...g, rules: filtered.filter((r) => r.group_key === g.key) }))
  const reset = () => { setQ(''); setGroup(''); setSource('') }
  const loading = current.isPending || versions.isPending || (selectedId && selected.isPending)
  const error = current.error || versions.error || selected.error

  return <main className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-5 pb-28 sm:px-6">
    <PageTitle title="Reglamento de Captación" actions={!selectedId &&
      <Link to="/reglas/editar" className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white">
        {viewing ? 'Editar reglas' : 'Escribir reglas'}
      </Link>} />
    {loading && <p>Cargando…</p>}
    {error && <p role="alert" className="text-red-700">{error.message}</p>}
    {!loading && !error && <>
      {selectedId && <Link to="/reglas" search={{}} className="text-sm font-semibold text-ink underline">
        Volver a la vigente</Link>}
      {viewing ? <p className="rounded-2xl bg-white p-4 text-ink ring-1 ring-ink/10">
        <strong>Versión {viewing.number} {selectedId ? '' : 'vigente'}</strong> · Desde {dateText(viewing.effective_from)}
      </p> : <p className="rounded-2xl bg-white p-4 text-ink">Todavía no hay reglas de la gerencia</p>}
      {!selectedId && current.data?.scheduled && <p className="rounded-2xl bg-gold/15 p-4 text-ink">
        Versión {current.data.scheduled.number} programada desde {dateText(current.data.scheduled.effective_from)}
      </p>}
      <section className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
        <button type="button" onClick={() => setShowVersions(!showVersions)} className="font-semibold text-ink">
          Versiones {showVersions ? '▴' : '▾'}</button>
        {showVersions && <ul className="mt-3 space-y-2">
          {versions.data?.versions.map((v) => <li key={v.id} className="rounded-xl border border-ink/10 p-3 text-sm">
            <Link to="/reglas" search={{ version: v.id }} className="font-semibold underline">Versión {v.number}</Link>
            {' · '}Rige desde {dateText(v.effective_from)} · Publicada por {v.published_by_name ?? '—'}
            {' '}el {publishedDateText(v.published_at)}
            {' · '}{v.rules_count} {v.rules_count === 1 ? 'regla' : 'reglas'} ·
            {' '}{stateLabel[versionState(v, versions.data?.versions ?? [], laPazDate(new Date()))]}
          </li>)}
        </ul>}
      </section>
      <section className="space-y-3">
        <label className="block text-sm font-semibold">Buscar una regla
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar una regla"
            className="mt-1 w-full rounded-xl border border-ink/20 bg-white p-2" /></label>
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => setGroup('')}
            className="shrink-0 rounded-full bg-white px-3 py-1 text-sm">Todos ({all.length})</button>
          {RULE_GROUPS.map((g) => <button type="button" key={g.key} onClick={() => setGroup(g.key)}
            aria-pressed={group === g.key}
            className="shrink-0 rounded-full bg-white px-3 py-1 text-sm aria-pressed:bg-gold/30">
            {g.name} ({all.filter((r) => r.group_key === g.key).length})</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select value={source} onChange={(e) => setSource(e.target.value as typeof source)} aria-label="Origen"
            className="rounded-xl border border-ink/20 bg-white p-2">
            <option value="">Gerencia / Sistema</option>
            <option value="management">Gerencia</option>
            <option value="system">Sistema</option>
          </select>
          <span>{filtered.length} {filtered.length === 1 ? 'regla' : 'reglas'}</span>
          {(q || group || source) && <button type="button" onClick={reset} className="underline">Quitar filtros</button>}
        </div>
      </section>
      {filtered.length === 0 && <p className="rounded-2xl bg-white p-6 text-center">Ninguna regla coincide</p>}
      {groups.map((g) => g.rules.some((r) => r.source === 'management') && <section key={g.key}>
        <h2 className="mb-2 font-display text-xl font-semibold">{g.name}</h2>
        <div className="space-y-2">{g.rules.filter((r) => r.source === 'management')
          .sort((a, b) => a.position - b.position).map((r) => <article key={r.rule_key}
            className="min-w-0 break-words rounded-2xl bg-white p-4 ring-1 ring-ink/10">
            <h3 className="font-semibold">{r.title}</h3><p className="whitespace-pre-wrap text-sm text-ink/70">{r.body}</p>
          </article>)}</div>
      </section>)}
      <section><h2 className="mb-2 font-display text-xl font-semibold">Lo que el sistema ya aplica</h2>
        <div className="space-y-2">{groups.map((g) => g.rules.filter((r) => r.source === 'system')
          .map((r) => <article key={r.rule_key} className="min-w-0 break-words rounded-2xl bg-white p-4 ring-1 ring-ink/10">
            <span className="text-xs font-semibold uppercase text-ink/50">Sistema · {r.origin}</span>
            <h3 className="font-semibold">{r.title}</h3><p className="text-sm text-ink/70">{r.body}</p>
          </article>))}</div>
      </section>
    </>}
  </main>
}
