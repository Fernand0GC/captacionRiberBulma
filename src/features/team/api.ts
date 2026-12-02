import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminUsers } from '@/lib/adminUsers'
import { toAppError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import type { Member } from './team'
import type { OutingDraft, OutingsData } from './outings'

export function useTeam(branch: number | undefined) {
  return useQuery({
    queryKey: ['team', branch],
    enabled: branch !== undefined,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('team_members', { p_branch: branch })
      if (error) throw toAppError(error)
      return data as Member[]
    },
  })
}

type TeamResult = { id: string; username?: string; password?: string; archived?: boolean }

/** Altas, bajas y claves de volanteras: pasan por la Edge Function (acciones team_*), que valida la sucursal. */
export function useTeamAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => adminUsers<TeamResult>(body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['team'] })
      void qc.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useOutings(branch: number | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['outings', branch, from, to],
    enabled: branch !== undefined,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('volunteer_outings', {
        p_branch: branch,
        p_from: from,
        p_to: to,
      })
      if (error) throw toAppError(error)
      return data as OutingsData
    },
  })
}

export function useSaveOuting() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: Omit<OutingDraft, 'paid'> & { paid: number }) => {
      const { data, error } = await supabase.rpc('volunteer_outing_save', { p })
      if (error) throw toAppError(error)
      return data as string
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['outings'] }),
        qc.invalidateQueries({ queryKey: ['team'] }),
      ])
    },
  })
}

export function useDeleteOuting() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('volunteer_outing_delete', { p_id: id })
      if (error) throw toAppError(error)
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['outings'] }),
        qc.invalidateQueries({ queryKey: ['team'] }),
      ])
    },
  })
}
