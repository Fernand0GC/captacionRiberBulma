import type { InboxEntry, ReviewEntry, ReviewSummary } from './review'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import { useAuth } from '@/features/auth/AuthProvider'

type Validator<T> = (data: unknown) => data is T
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const string = (v: unknown): v is string => typeof v === 'string'
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const nullableString = (v: unknown) => v === null || string(v)
const summary: Validator<ReviewSummary> = (v): v is ReviewSummary => record(v)
  && string(v.id) && integer(v.version) && integer(v.observations) && integer(v.signers)
  && (v.my_version === null || integer(v.my_version))
  && typeof v.can_sign === 'boolean' && typeof v.can_reply === 'boolean'
const entry: Validator<ReviewEntry> = (v): v is ReviewEntry => record(v)
  && string(v.id) && (v.kind === 'seen' || v.kind === 'observation' || v.kind === 'reply')
  && string(v.author_id) && string(v.author_name) && string(v.created_at) && integer(v.version)
  && nullableString(v.text) && nullableString(v.reply_to)
const inbox: Validator<InboxEntry> = (v): v is InboxEntry => record(v)
  && string(v.id) && (v.kind === 'observation' || v.kind === 'reply') && string(v.assignment_id)
  && string(v.work_date) && string(v.branch) && string(v.activity) && string(v.author_name)
  && string(v.text) && string(v.created_at)
const array = <T>(validate: Validator<T>): Validator<T[]> =>
  (v): v is T[] => Array.isArray(v) && v.every(validate)
export const REVIEW_CHANGED = 'La asignación cambió. Revisa lo nuevo antes de dar visto.'

async function rpc<T>(name: string, args: Record<string, unknown>, validate: Validator<T>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) {
    if (error.message === 'review_changed') throw new Error(REVIEW_CHANGED)
    if (error.message === 'invalid_input' && error.details === 'text')
      throw new Error('Escribe hasta 300 caracteres.')
    throw toAppError(error)
  }
  if (!validate(data)) throw new Error('No se pudo leer la revisión. Intenta de nuevo.')
  return data
}
export const reviewSign = (id: string, version: number, request: string, text: string | null = null) =>
  rpc('org_review_sign', { p_id: id, p_version: version, p_request: request, p_text: text }, string)
export const reviewSignMany = (items: { id: string; version: number }[]) =>
  rpc('org_review_sign_many', { p_items: items }, integer)
export const reviewReply = (replyTo: string, request: string, text: string) =>
  rpc('org_review_reply', { p_reply_to: replyTo, p_request: request, p_text: text }, string)
export async function reviewSummary(ids: string[]) {
  const batches: Promise<ReviewSummary[]>[] = []
  for (let i = 0; i < ids.length; i += 500) {
    batches.push(rpc('org_review_summary', { p_ids: ids.slice(i, i + 500) }, array(summary)))
  }
  return (await Promise.all(batches)).flat()
}
export const reviewThread = (id: string) => rpc('org_review_thread', { p_id: id }, array(entry))
export const reviewInbox = () => rpc('org_review_inbox', {}, array(inbox))

export function useReviewSummary(ids: string[], listUpdatedAt: number) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['org', 'reviews', 'summary', profile?.id, ids, listUpdatedAt],
    queryFn: () => reviewSummary(ids), enabled: ids.length > 0, placeholderData: keepPreviousData,
  })
}
export function useReviewThread(id: string) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['org', 'reviews', 'thread', profile?.id, id], queryFn: () => reviewThread(id),
  })
}
export function useRefreshReviews() {
  const qc = useQueryClient()
  return async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['org', 'reviews'] }),
      qc.invalidateQueries({ queryKey: ['org', 'list'] }),
      qc.invalidateQueries({ queryKey: ['app-alerts'] }),
    ])
  }
}
