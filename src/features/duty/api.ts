import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { laPazDate } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import type { DutyData, DutySetResult, DutyToday } from './duty'

/** Cambia la clave también si la pestaña permanece abierta al pasar medianoche. */
export function useDutyDate(): string {
  const [today, setToday] = useState(() => laPazDate(new Date()))
  useEffect(() => {
    const update = () => setToday(laPazDate(new Date()))
    const timer = window.setInterval(update, 60_000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return today
}
export function useDutyToday() {
  const today = useDutyDate()
  return useQuery({
    queryKey: ['duty-today', today],
    refetchOnWindowFocus: 'always',
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('duty_today')
      if (error) throw toAppError(error)
      return data as DutyToday | null
    },
  })
}
export function useDutyList(from: string, to: string) {
  return useQuery({
    queryKey: ['duty-list', from, to],
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('duty_list', { p_from: from, p_to: to })
      if (error) throw toAppError(error)
      return data as DutyData
    },
  })
}
function useInvalidateDuty() {
  const qc = useQueryClient()
  return async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['duty-list'] }),
      qc.invalidateQueries({ queryKey: ['duty-today'] }),
    ])
  }
}
export function useDutySet() {
  const invalidate = useInvalidateDuty()
  return useMutation({
    mutationFn: async ({ date, profileId }: { date: string; profileId: string }) => {
      const { data, error } = await supabase.rpc('duty_set', { p_date: date, p_profile: profileId })
      if (error) throw toAppError(error)
      return data as DutySetResult
    },
    onSuccess: invalidate,
  })
}
export function useDutyClear() {
  const invalidate = useInvalidateDuty()
  return useMutation({
    mutationFn: async (date: string) => {
      const { error } = await supabase.rpc('duty_clear', { p_date: date })
      if (error) throw toAppError(error)
    },
    onSuccess: invalidate,
  })
}
