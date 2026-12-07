import { useEffect, useRef, useState } from 'react'
import { uuidv7 } from '@/lib/uuidv7'
import { laPazDate } from '@/lib/dates'
import { Button } from '@/ui/Button'
import { useToast } from '@/ui/Toast'
import { mySeenState, pendingForGroup, threadView, type ReviewSummary } from './review'
import { reviewReply, reviewSign, reviewSignMany, useRefreshReviews, useReviewThread } from './reviewApi'

function when(iso: string) {
  const date = new Date(iso)
  const time = new Intl.DateTimeFormat('es-BO', {
    timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date)
  return laPazDate(date) === laPazDate(new Date()) ? time
    : `${new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)} ${time}`
}

export function ReviewToggle({ summary, open, onClick }: {
  summary: ReviewSummary | undefined; open: boolean; onClick: () => void
}) {
  const state = summary ? mySeenState(summary) : 'none'
  return (
    <button
      type="button" data-testid="review-toggle" aria-label="Revisión" aria-expanded={open}
      onClick={onClick} className="min-h-9 whitespace-nowrap rounded-xl px-2 text-xs ring-1 ring-ink/15"
    >
      <span className={state === 'current' ? 'font-semibold text-emerald-700' : state === 'stale' ? 'text-amber-700' : ''}>
        👁 {summary?.signers ?? 0}
      </span> · 💬 {summary?.observations ?? 0}
    </button>
  )
}

export function ReviewAll({ rows, summaries }: {
  rows: { id: string }[]; summaries: Map<string, ReviewSummary>
}) {
  const pending = pendingForGroup(rows, summaries)
  const refresh = useRefreshReviews()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const signable = rows.some((r) => summaries.get(r.id)?.can_sign)
  if (!signable) return null
  async function signAll() {
    setBusy(true)
    setError('')
    try {
      await reviewSignMany(pending)
      toast('Visto registrado', 'success')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  return (
    <span className="ml-2 inline-flex max-w-full flex-wrap items-center gap-2 text-sm normal-case tracking-normal">
      {pending.length ? (
        <button
          type="button" data-testid="review-all" disabled={busy} onClick={() => void signAll()}
          className="min-h-9 rounded-xl px-2 ring-1 ring-ink/15 disabled:opacity-50"
        >
          {busy ? 'Guardando…' : 'Visto a todo'}
        </button>
      ) : <span className="text-emerald-700">Todo visto ✓</span>}
      {error && <span role="alert" className="text-rb-red">{error}</span>}
    </span>
  )
}

export function ReviewPanel({ id, summary }: { id: string; summary: ReviewSummary | undefined }) {
  const thread = useReviewThread(id)
  const refresh = useRefreshReviews()
  const toast = useToast()
  const root = useRef<HTMLDivElement>(null)
  const request = useRef<{ payload: string; id: string }>()
  const [text, setText] = useState('')
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const view = threadView(thread.data ?? [], summary?.version ?? 0)
  useEffect(() => {
    // Se montan tabla y tarjetas: desplazar únicamente el panel que se ve.
    if (root.current?.getClientRects().length) root.current.scrollIntoView({ block: 'nearest' })
  }, [])

  async function submit(kind: 'seen' | 'observation' | 'reply') {
    if (!summary) return
    const value = kind === 'reply' ? reply : kind === 'observation' ? text : null
    const payload = JSON.stringify([kind, id, replyTo, value])
    if (request.current?.payload !== payload) request.current = { payload, id: uuidv7() }
    setBusy(true)
    setError('')
    try {
      if (kind === 'reply' && replyTo) await reviewReply(replyTo, request.current.id, reply)
      else await reviewSign(id, summary.version, request.current.id, value)
      request.current = undefined
      if (kind === 'observation') setText('')
      if (kind === 'reply') { setReply(''); setReplyTo(null) }
      toast(kind === 'reply' ? 'Respuesta enviada' : kind === 'observation'
        ? 'Observación publicada y visto registrado' : 'Visto registrado', 'success')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  return (
    <div ref={root} data-testid="review-panel" className="mt-2 min-w-0 space-y-3 rounded-2xl bg-sand/60 p-3 text-sm break-words">
      {thread.isPending ? <p>Cargando revisión…</p> : thread.isError ? (
        <p role="alert" className="text-rb-red">{thread.error.message}</p>
      ) : (
        <>
          <h3 className="font-semibold">{view.seen.length ? 'Quiénes la vieron' : 'Nadie la vio todavía'}</h3>
          {view.seen.map((s) => (
            <p key={s.author_id}>
              {s.author_name} · {when(s.at)}
              {s.stale && <span className="text-amber-700"> · Antes del último cambio</span>}
            </p>
          ))}
          {view.observations.map((o) => (
            <div key={o.id} className="space-y-2 border-t border-ink/10 pt-2">
              <p className="font-semibold">{o.author_name} · {when(o.created_at)}</p>
              {o.stale && <p className="text-xs text-amber-700">Antes del último cambio</p>}
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{o.text}</p>
              {o.replies.map((r) => (
                <div key={r.id} className="ml-4 border-l border-ink/15 pl-3">
                  <p className="font-semibold">{r.author_name} · {when(r.created_at)}</p>
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{r.text}</p>
                </div>
              ))}
              {summary?.can_reply && (
                <Button variant="ghost" disabled={busy} onClick={() => { setReplyTo(o.id); setReply('') }}>
                  Responder
                </Button>
              )}
              {summary?.can_reply && replyTo === o.id && (
                <div className="ml-4 space-y-2">
                  <label className="block">
                    Respuesta
                    <textarea
                      value={reply} maxLength={300} disabled={busy} onChange={(e) => setReply(e.target.value)}
                      className="block min-h-20 w-full min-w-0 rounded-xl border border-ink/15 p-2"
                    />
                  </label>
                  <p className="text-xs text-ink/60">{reply.length}/300</p>
                  <Button disabled={busy || !reply.trim()} onClick={() => void submit('reply')}>Enviar</Button>
                </div>
              )}
            </div>
          ))}
        </>
      )}
      {summary?.can_sign && (
        <div className="space-y-2 border-t border-ink/10 pt-2">
          <Button disabled={busy || mySeenState(summary) === 'current'} onClick={() => void submit('seen')}>
            {mySeenState(summary) === 'current' ? 'Visto por ti' : 'Dar visto'}
          </Button>
          <label className="block">
            Observación
            <textarea
              value={text} maxLength={300} disabled={busy} onChange={(e) => setText(e.target.value)}
              className="block min-h-20 w-full min-w-0 rounded-xl border border-ink/15 p-2"
            />
          </label>
          <p className="text-xs text-ink/60">{text.length}/300</p>
          <p className="text-xs text-ink/60">Al publicar se registra tu visto.</p>
          <Button disabled={busy || !text.trim()} onClick={() => void submit('observation')}>Publicar</Button>
        </div>
      )}
      {error && <p role="alert" className="text-rb-red">{error}</p>}
    </div>
  )
}
