import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import type { CalendarRow } from './logic'

export type CalendarData = { today: string; rows: CalendarRow[] }
export function useCalendar(from: string, to: string, branch: number | null) {
  return useQuery({
    queryKey: ['calendar', from, to, branch],
    queryFn: async (): Promise<CalendarData> => {
      const { data, error } = await supabase.rpc('org_calendar', { p_from: from, p_to: to, p_branch: branch })
      if (error) throw toAppError(error)
      return data as CalendarData
    },
    placeholderData: keepPreviousData,
    refetchInterval: 600_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })
}
