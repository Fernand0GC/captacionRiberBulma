import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import type { PerfRow } from './logic'

export type PerformanceData = {
  since: string
  mature_from: string
  mature: boolean
  from: string
  to: string
  rows: PerfRow[]
}

export function usePerformance(from: string, to: string, branch: number | undefined) {
  return useQuery({
    queryKey: ['performance', from, to, branch ?? null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('channel_performance', {
        p_from: from,
        p_to: to,
        p_branch: branch ?? null,
      })
      if (error) throw toAppError(error)
      return data as PerformanceData
    },
  })
}
