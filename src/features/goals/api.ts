import { cleanSplit, type ChannelOption, type ChannelSplit } from './channelSplit'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toAppError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import type { OverviewBranch } from './overview'
import type { SalesLine, SalesUnits, Shift } from './sales'

export type GoalKey = 'captures' | 'contacts' | 'potential' | 'sales'
export type ShownGoalKey = GoalKey | 'shares'
export type GoalSet = Record<GoalKey, number | null>
export type ChannelGoal = {
  goal_na?: number
  share_goal_na?: number
  result_on_goal?: number
  share_result_on_goal?: number
  channel: string
  goal: number
  result: number
  share_goal: number
  share_result: number
}
export type DayGoals = {
  day: string
  adjusted: boolean
  note: string | null
  captures_from_plan: boolean
  goals: GoalSet & { shares: number | null }
  actuals: Record<ShownGoalKey, number>
  by_channel: ChannelGoal[]
}
export type Override = GoalSet & { day: string; note: string | null }
export type MonthlyRow = {
  branch_id: number
  branch_name: string
  line: SalesLine
  goal: number | null
  sales: number
  sales_credit: number
  sales_cash: number
  system_sales: number
  remaining: number
  days_left: number
  daily_target: number | null
}

export const GOAL_LABEL: Record<ShownGoalKey, string> = {
  captures: 'Captaciones',
  contacts: 'Contactos (recaptación)',
  potential: 'Clientes potenciales',
  sales: 'Ventas',
  shares: 'Compartidas',
}
export const GOAL_KEYS: GoalKey[] = ['captures', 'contacts', 'potential', 'sales']

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw toAppError(error)
  return data as T
}

export function useGoalsForDay(branch: number | undefined, day?: string) {
  return useQuery({
    queryKey: ['goals', 'day', branch ?? null, day ?? 'today'],
    placeholderData: keepPreviousData,
    queryFn: () => rpc<DayGoals>('goals_for_day', { p_branch: branch ?? null, p_day: day ?? null }),
  })
}

export function useDailyConfig(branch: number | undefined) {
  return useQuery({
    queryKey: ['goals', 'config', branch],
    enabled: branch !== undefined,
    queryFn: () =>
      rpc<{ base: (GoalSet & { updated_at: string }) | null; overrides: Override[] }>('daily_goals_config', {
        p_branch: branch,
      }),
  })
}

export function useMonthly(month: string, branch: number | undefined) {
  return useQuery({
    queryKey: ['goals', 'monthly', month, branch ?? null],
    placeholderData: keepPreviousData,
    queryFn: () => rpc<MonthlyRow[]>('monthly_goals_progress', { p_month: month, p_branch: branch ?? null }),
  })
}

export function useGoalMutation<V>(fn: string, toArgs: (v: V) => Record<string, unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: V) => rpc<void>(fn, toArgs(v)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['goals'] })
    },
  })
}

export type SalesShift = Shift
export type DailySalesShift = {
  channels: ChannelSplit
  full_day: boolean
  units: SalesUnits
  total: number
  created_by_name: string
  created_at: string
  updated_by_name: string
  updated_at: string
}
export type DailySales = {
  channel_options: ChannelOption[]
  day_goal: number | null
  day: string
  branch_id: number
  can_edit: boolean
  shifts: Record<SalesShift, DailySalesShift | null>
  month: Record<SalesLine, { credit: number; cash: number }>
}

export function useDailySales(branch: number, day: string) {
  return useQuery({
    queryKey: ['goals', 'daily-sales', branch, day],
    queryFn: () => rpc<DailySales>('daily_sales_get', { p_branch: branch, p_day: day }),
  })
}

export function useSaveDailySales(branch: number, day: string) {
  return useGoalMutation<{ shift: SalesShift; units: SalesUnits | null; channels: ChannelSplit }>(
    'daily_sales_save',
    (v) => ({
      p_branch: branch,
      p_day: day,
      p_shift: v.shift,
      p_units: v.units,
      p_channels: v.units ? cleanSplit(v.units, v.channels) : null,
    }),
  )
}

export function useSaveFullDaySales(branch: number, day: string) {
  return useGoalMutation<{ units: SalesUnits; channels: ChannelSplit }>('daily_sales_save_full_day', (v) => ({
    p_branch: branch,
    p_day: day,
    p_units: v.units,
    p_channels: cleanSplit(v.units, v.channels),
  }))
}

export type DailySalesOverview = { day: string; branches: OverviewBranch[] }

export function useDailySalesOverview(day: string, enabled: boolean) {
  return useQuery({
    queryKey: ['goals', 'daily-sales-overview', day],
    enabled,
    queryFn: () => rpc<DailySalesOverview>('daily_sales_overview', { p_day: day }),
  })
}

type Held = {
  in_report: boolean
  phones: number | null
  appliances: number | null
  updated_by_name: string | null
  updated_at: string | null
  can_edit: boolean
}

export function useHeldUnits(branch: number, day: string) {
  const client = useQueryClient()
  const queryKey = ['held', branch, day]
  const args = { p_branch: branch, p_day: day }
  const query = useQuery({
    queryKey,
    queryFn: () => rpc<Held>('held_units_get', args),
    staleTime: 0,
  })
  const save = useMutation({
    mutationFn: (values: { p_phones: number; p_appliances: number }) =>
      rpc<void>('held_units_save', { ...args, ...values }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({ queryKey: ['night_report', day] }),
      ])
    },
  })
  return { query, save }
}
