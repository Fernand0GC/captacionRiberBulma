import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { laPazDate } from '@/lib/dates'
import { Dialog } from '@/ui/Dialog'
import { PageTitle } from '@/ui/PageTitle'
import {
  useDiscardRulebook, useOpenRulebookDraft, usePublishRulebook, useRemoveRulebookRule,
  useRulebookCurrent, useRulebookVersion, useSaveRulebookRule,
} from './api'
import { diffRules, RULE_GROUPS, type RuleItem } from './logic'

type RuleForm = Pick<RuleItem, 'group_key' | 'title' | 'body'> & { rule_key?: string; position?: number }
const emptyForm: RuleForm = { group_key: 'capture', title: '', body: '' }
const dateText = (value: string) => value.split('-').reverse().join('/')

export function RulebookEditPage() {
  const navigate = useNavigate()
  const current = useRulebookCurrent()
  const openDraft = useOpenRulebookDraft()
  const { mutateAsync: openDraftAsync, isPending: openingDraft, isError: openDraftFailed } = openDraft
  const save = useSaveRulebookRule()
  const remove = useRemoveRulebookRule()
  const publish = usePublishRulebook()
  const discard = useDiscardRulebook()
  const [draftId, setDraftId] = useState<string>()
  const draft = useRulebookVersion(draftId)
  const [form, setForm] = useState<RuleForm | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<'publish' | 'discard' | null>(null)
  const [effectiveFrom, setEffectiveFrom] = useState(() => laPazDate(new Date()))

  useEffect(() => {
    if (!draftId && !openingDraft && !openDraftFailed) {
      void openDraftAsync().then((id) => setDraftId(id as string)).catch(() => undefined)
    }
  }, [draftId, openingDraft, openDraftFailed, openDraftAsync])
  const rules = draft.data?.rules ?? []
  const diff = diffRules(current.data?.rules ?? [], rules)
  const busy = save.isPending || remove.isPending || publish.isPending || discard.isPending
  const operationError = openDraft.error || draft.error || current.error
  const err = (e: unknown) => setError(e instanceof Error ? e.message : 'No se pudo guardar.')

  async function saveForm() {
    if (!draftId || !form) return
    setError('')
    try {
      await save.mutateAsync({ version: draftId, rule: form })
      setForm(null)
    } catch (e) { err(e) }
  }
  async function removeRule(ruleKey: string) {
    if (!draftId) return
    setError('')
    try { await remove.mutateAsync({ version: draftId, ruleKey }) } catch (e) { err(e) }
  }
  async function restoreRule(rule: RuleItem) {
    if (!draftId) return
    setError('')
    try { await save.mutateAsync({ version: draftId, rule }) } catch (e) { err(e) }
  }
  async function confirmAction() {
    if (!draftId || !confirm) return
    setError('')
    try {
      if (confirm === 'publish') await publish.mutateAsync({ version: draftId, effectiveFrom })
      else await discard.mutateAsync(draftId)
      setConfirm(null)
      await navigate({ to: '/reglas', search: {} })
    } catch (e) { err(e) }
  }

  return <main className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-5 pb-28 sm:px-6">
    <PageTitle title="Editar reglas" actions={<Link to="/reglas" search={{}} className="text-sm underline">
      Volver al reglamento</Link>} />
    {operationError && <p role="alert" className="text-red-700">{operationError.message}</p>}
    {(!draft.data || current.isPending) && !operationError && <p>Cargando borrador…</p>}
    {draft.data && <>
      <p className="rounded-2xl bg-white p-4">Borrador · Versión {draft.data.number}</p>
      {error && !form && !confirm && <p role="alert" className="text-red-700">{error}</p>}
      <button type="button" onClick={() => { setError(''); setForm({ ...emptyForm }) }}
        className="w-fit rounded-xl bg-ink px-4 py-2 font-semibold text-white">Agregar regla</button>
      {RULE_GROUPS.map((group) => {
        const rows = rules.filter((r) => r.group_key === group.key).sort((a, b) => a.position - b.position)
        return rows.length > 0 && <section key={group.key}>
          <h2 className="mb-2 font-display text-xl font-semibold">{group.name}</h2>
          <div className="space-y-2">{rows.map((r) => <article key={r.rule_key}
            className="min-w-0 break-words rounded-2xl bg-white p-4 ring-1 ring-ink/10">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{r.title}</h3>
              {diff.status[r.rule_key] !== 'unchanged' && <span className="rounded-full bg-gold/20 px-2 py-0.5 text-xs">
                {diff.status[r.rule_key] === 'new' ? 'Nueva' : 'Cambiada'}</span>}
            </div>
            <p className="whitespace-pre-wrap text-sm text-ink/70">{r.body}</p>
            {r.updated_by_name && <p className="mt-2 text-xs text-ink/50">Editado por {r.updated_by_name}</p>}
            <div className="mt-3 flex gap-3 text-sm">
              <button type="button" onClick={() => { setError(''); setForm({ ...r }) }} className="underline">Editar</button>
              <button type="button" disabled={busy} onClick={() => void removeRule(r.rule_key)}
                className="underline">Quitar</button>
            </div>
          </article>)}</div>
        </section>
      })}
      {diff.removed.length > 0 && <section>
        <h2 className="mb-2 font-display text-xl font-semibold">Quitadas en este borrador</h2>
        <div className="space-y-2">{diff.removed.map((r) => <article key={r.rule_key}
          className="flex flex-wrap justify-between gap-2 rounded-2xl bg-white p-4">
          <span>{r.title}</span>
          <button type="button" disabled={busy} onClick={() => void restoreRule(r)}
            className="underline">Devolver</button>
        </article>)}</div>
      </section>}
      <section className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
        <label className="block text-sm font-semibold">Rige desde
          <input type="date" value={effectiveFrom} min={laPazDate(new Date())}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            className="mt-1 block w-full max-w-xs rounded-xl border border-ink/20 p-2" /></label>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => { setError(''); setConfirm('publish') }}
            className="rounded-xl bg-ink px-4 py-2 font-semibold text-white">
            Publicar versión {draft.data.number}</button>
          <button type="button" onClick={() => { setError(''); setConfirm('discard') }}
            className="rounded-xl border border-ink/20 px-4 py-2">
            Descartar borrador</button>
        </div>
      </section>
    </>}
    <Dialog open={!!form} onOpenChange={(on) => { if (!on) setForm(null) }}
      title={form?.rule_key ? 'Editar regla' : 'Agregar regla'}>
      {form && <form onSubmit={(e) => { e.preventDefault(); void saveForm() }} className="space-y-4">
        <label className="block text-sm font-semibold">Grupo
          <select value={form.group_key}
            onChange={(e) => setForm({ ...form, group_key: e.target.value as RuleForm['group_key'] })}
            className="mt-1 w-full rounded-xl border border-ink/20 bg-white p-2">
            {RULE_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.name}</option>)}
          </select></label>
        <label className="block text-sm font-semibold">Título
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="mt-1 w-full rounded-xl border border-ink/20 bg-white p-2" /></label>
        <label className="block text-sm font-semibold">Explicación
          <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })}
            rows={5} className="mt-1 w-full rounded-xl border border-ink/20 bg-white p-2" /></label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className="rounded-xl bg-ink px-4 py-2 text-white">Guardar</button>
          <button type="button" onClick={() => setForm(null)} className="rounded-xl border px-4 py-2">Cancelar</button>
        </div>
      </form>}
    </Dialog>
    <Dialog open={!!confirm} onOpenChange={(on) => { if (!on) setConfirm(null) }}
      title={confirm === 'publish' ? 'Publicar reglamento' : 'Descartar borrador'}>
      <p>{confirm === 'publish'
        ? `¿Publicar la versión ${draft.data?.number} desde ${dateText(effectiveFrom)}?`
        : '¿Descartar este borrador y sus cambios?'}</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void confirmAction()}
          className="rounded-xl bg-ink px-4 py-2 text-white">
          {confirm === 'publish' ? 'Publicar' : 'Descartar'}</button>
        <button type="button" onClick={() => setConfirm(null)} className="rounded-xl border px-4 py-2">Cancelar</button>
      </div>
    </Dialog>
  </main>
}
