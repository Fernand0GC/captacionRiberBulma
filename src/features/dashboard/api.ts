import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { toAppError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import type { SalesByChannel, StrategyDay } from './officialSales'
import type { Shift, StrategyPending, StrategyReport } from './strategyReport'
import type { QualityRow } from './qualityAlerts'
import type { AppRole } from '@/features/auth/types'

export type Metrics = {
  kpis: {
    captures: number
    contacts: number
    effective: number
    potential: number
    sales: number
    sales_loaded: number
    visits: number
    captures_sold: number
    unassigned: number
  }
  funnel: Record<'capture' | 'recapture' | 'followup' | 'interested' | 'sale' | 'lost', number>
  by_day: { day: string; n: number }[]
  by_channel: { name: string; n: number }[]
  by_author: { name: string; role: AppRole; captures: number; contacted: number; sales: number }[]
  by_agent: { name: string; role: AppRole; contacts: number; effective: number; visits: number; sales: number }[]
  by_branch: { name: string; captures: number; sales: number; sales_loaded: number }[] | null
}

export function useMetrics(f: { from: string; to: string; branch_id?: number }) {
  return useQuery({
    queryKey: ['metrics', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('dashboard_metrics', { f })
      if (error) throw toAppError(error)
      return data as Metrics
    },
  })
}

export function useDataQuality(from: string, to: string, branch?: number) {
  return useQuery({
    queryKey: ['data-quality', from, to, branch],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('data_quality_alerts', { p_from: from, p_to: to, p_branch: branch ?? null })
      if (error) throw toAppError(error)
      return data as QualityRow[]
    },
  })
}

export function useSalesByChannel(from: string, to: string, branch?: number) {
  return useQuery({
    queryKey: ['sales-by-channel', from, to, branch],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('daily_sales_by_channel', { p_from: from, p_to: to, p_branch: branch ?? null })
      if (error) throw toAppError(error)
      return data as SalesByChannel
    },
  })
}

export function useStrategyDay(day: string, branch?: number) {
  return useQuery({
    queryKey: ['strategy-day', day, branch],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('strategy_day', { p_day: day, p_branch: branch ?? null })
      if (error) throw toAppError(error)
      return data as StrategyDay
    },
  })
}

export function useStrategyReport(from: string, to: string, branch?: number) {
  return useQuery({
    queryKey: ['strategy-report', from, to, branch],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('strategy_report', { p_from: from, p_to: to, p_branch: branch ?? null })
      if (error) throw toAppError(error)
      return data as StrategyReport
    },
  })
}

export type StrategyPendingFilter = { from: string; to: string; branch?: number; channel?: number; shift?: Shift }

export async function fetchStrategyPending({ from, to, branch, channel, shift }: StrategyPendingFilter) {
  const { data, error } = await supabase.rpc('strategy_pending_tasks', {
    p_from: from, p_to: to, p_branch: branch ?? null, p_channel: channel ?? null, p_shift: shift ?? null,
  })
  if (error) throw toAppError(error)
  return data as StrategyPending
}

export function useStrategyPending(filter: StrategyPendingFilter, enabled: boolean) {
  return useQuery({
    queryKey: ['strategy-pending', filter],
    enabled,
    queryFn: () => fetchStrategyPending(filter),
  })
}
