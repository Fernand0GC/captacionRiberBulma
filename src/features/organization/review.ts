import type { AppAlert } from '@/features/alerts/summary'

export type ReviewSummary = {
  id: string
  version: number
  observations: number
  signers: number
  my_version: number | null
  can_sign: boolean
  can_reply: boolean
}
export type ReviewEntry = {
  id: string
  kind: 'seen' | 'observation' | 'reply'
  author_id: string
  author_name: string
  created_at: string
  version: number
  text: string | null
  reply_to: string | null
}
export type InboxEntry = {
  id: string
  kind: 'observation' | 'reply'
  assignment_id: string
  work_date: string
  branch: string
  activity: string
  author_name: string
  text: string
  created_at: string
}
export type ReviewFilter = 'observed' | 'unseen' | 'changed'

export function mySeenState(s: ReviewSummary): 'none' | 'current' | 'stale' {
  return s.my_version === null ? 'none' : s.my_version < s.version ? 'stale' : 'current'
}
export function eyeAction(s: ReviewSummary | undefined): 'sign' | 'list' {
  return s?.can_sign && mySeenState(s) !== 'current' ? 'sign' : 'list'
}
export function eyeLabel(s: ReviewSummary | undefined): string {
  if (!s?.can_sign) return 'Quiénes la vieron'
  return eyeAction(s) === 'sign' ? 'Dar visto' : 'Visto por ti'
}
export function messageLabel(s: ReviewSummary | undefined): string {
  return `Observaciones (${s?.observations ?? 0})`
}
export function pendingForGroup(rows: { id: string }[], summaries: Map<string, ReviewSummary>) {
  return rows.flatMap(({ id }) => {
    const s = summaries.get(id)
    return s?.can_sign && mySeenState(s) !== 'current' ? [{ id, version: s.version }] : []
  })
}
export function threadView(entries: ReviewEntry[], version: number) {
  const sorted = [...entries].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
    || a.id.localeCompare(b.id))
  const authors = new Map<string, ReviewEntry>()
  for (const e of sorted) if (e.kind !== 'reply') authors.set(e.author_id, e)
  return {
    seen: [...authors.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).map((e) => ({
      author_id: e.author_id, author_name: e.author_name, at: e.created_at, stale: e.version < version,
    })),
    observations: sorted.filter((e) => e.kind === 'observation').map((e) => ({
      ...e, stale: e.version < version,
      replies: sorted.filter((r) => r.kind === 'reply' && r.reply_to === e.id),
    })),
  }
}
export function matchesReview(s: ReviewSummary | undefined, filter: ReviewFilter): boolean {
  if (!s) return false
  if (filter === 'observed') return s.observations > 0
  if (filter === 'unseen') return s.can_sign && s.my_version === null
  return s.my_version !== null && s.my_version < s.version
}
export function reviewAlerts(inbox: InboxEntry[]): AppAlert[] {
  return inbox.map((e) => ({
    key: `review:${e.id}`, kind: 'review', severity: 'medium',
    text: `${e.author_name} ${e.kind === 'observation' ? 'observó' : 'respondió'}: ${e.text.slice(0, 80)}${e.text.length > 80 ? '…' : ''}`,
    url: `/planificacion?dia=${e.work_date}&revision=${e.assignment_id}`, branch: e.branch,
  }))
}
