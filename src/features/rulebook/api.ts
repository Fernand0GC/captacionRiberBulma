import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toAppError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import type { RuleItem } from './logic'

export type RuleVersion = {
  id: string
  number: number
  status: 'draft' | 'published'
  effective_from: string | null
  published_at: string | null
  published_by_name: string | null
  rules_count?: number
  rules: RuleItem[]
}
export type VersionSummary = Omit<RuleVersion, 'rules'> & { rules_count: number }
export type CurrentRulebook = {
  version: Omit<RuleVersion, 'status' | 'rules'> | null
  rules: RuleItem[]
  scheduled: { id: string; number: number; effective_from: string } | null
  draft: { id: string; number: number } | null
  system: { shift_cutoff: string }
}
export type VersionsResult = {
  versions: VersionSummary[]
  draft: { id: string; number: number } | null
}
const KEY = ['rulebook'] as const

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw toAppError(error)
  return data as T
}

export function useRulebookCurrent() {
  return useQuery({ queryKey: [...KEY, 'current'], queryFn: () => rpc<CurrentRulebook>('rulebook_current') })
}
export function useRulebookVersions() {
  return useQuery({ queryKey: [...KEY, 'versions'], queryFn: () => rpc<VersionsResult>('rulebook_versions') })
}
export function useRulebookVersion(id: string | undefined) {
  return useQuery({
    queryKey: [...KEY, 'version', id],
    queryFn: () => rpc<RuleVersion>('rulebook_version', { p_id: id }),
    enabled: !!id,
  })
}
function useRulebookMutation<T>(fn: (vars: T) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: KEY }) },
  })
}
export function useOpenRulebookDraft() {
  return useRulebookMutation<void>(() => rpc<string>('rulebook_draft'))
}
export function useSaveRulebookRule() {
  return useRulebookMutation<{ version: string; rule: Partial<RuleItem> }>(
    ({ version, rule }) => rpc<string>('rulebook_rule_save', { p_version: version, p_rule: rule }),
  )
}
export function useRemoveRulebookRule() {
  return useRulebookMutation<{ version: string; ruleKey: string }>(
    ({ version, ruleKey }) => rpc<void>('rulebook_rule_remove', { p_version: version, p_rule_key: ruleKey }),
  )
}
export function usePublishRulebook() {
  return useRulebookMutation<{ version: string; effectiveFrom: string }>(
    ({ version, effectiveFrom }) =>
      rpc<void>('rulebook_publish', { p_version: version, p_effective_from: effectiveFrom }),
  )
}
export function useDiscardRulebook() {
  return useRulebookMutation<string>((version) => rpc<void>('rulebook_draft_discard', { p_version: version }))
}
