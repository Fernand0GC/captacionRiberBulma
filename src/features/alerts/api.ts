import { supabase } from '@/lib/supabase'
import { alertRanges, laPazDate } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import type { Profile } from '@/features/auth/types'
import type { QualityRow } from '@/features/dashboard/qualityAlerts'
import type { PerformanceData } from '@/features/performance/api'
import { collectAlerts } from './summary'

export async function loadAppAlerts(profile: Profile, now = new Date()) {
  const today = laPazDate(now)
  const ranges = alertRanges(today)
  // scoped_branch(null) toma solo la primera del jefe: consultar explícitamente cada sucursal suya.
  const branches = profile.role === 'sales_lead' ? (profile.branch_ids ?? []) : [null]
  const groups = await Promise.all(branches.map(async (branch) => {
    const [quality, performance] = await Promise.all([
      supabase.rpc('data_quality_alerts', { p_from: ranges.quality.from, p_to: ranges.quality.to, p_branch: branch }),
      supabase.rpc('channel_performance', { p_from: ranges.performance.from, p_to: ranges.performance.to, p_branch: branch }),
    ])
    if (quality.error && quality.error.message !== 'forbidden') throw toAppError(quality.error)
    if (performance.error) throw toAppError(performance.error)
    return collectAlerts((quality.data ?? []) as QualityRow[], performance.data as PerformanceData | null, today)
  }))
  const order = { high: 0, medium: 1, info: 2 }
  return groups.flat().sort((a, b) => order[a.severity] - order[b.severity])
}
