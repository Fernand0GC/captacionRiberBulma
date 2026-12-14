import { useEffect, useRef } from 'react'
import { QueryProvider } from '@/app/QueryProvider'
import { useAuth } from '@/features/auth/AuthProvider'
import { useDutyToday } from './api'

function Banner() {
  const { profile, refreshProfile } = useAuth()
  const duty = useDutyToday()
  const observed = useRef({ change: '', refreshed: false })
  const own = !!profile && duty.data?.profile_id === profile.id
  const change = `${profile?.id}:${duty.data?.work_date ?? 'none'}:${duty.data?.profile_id ?? 'none'}`
  useEffect(() => {
    if (!profile || !duty.isSuccess) return
    if (observed.current.change !== change) observed.current = { change, refreshed: false }
    if (own === !!profile.on_duty || observed.current.refreshed) return
    observed.current.refreshed = true
    void refreshProfile()
  }, [profile, duty.isSuccess, own, change, refreshProfile])
  if (!profile || !duty.data) return null
  return (
    <div data-testid="duty-banner" role="status" className="bg-gold/15 px-4 py-3 text-sm text-ink">
      {own
        ? 'Estás de turno hoy: ves todas las sucursales'
        : `Turno de hoy: ${duty.data.full_name} (todas las sucursales)`}
    </div>
  )
}
export function DutyBanner() {
  return (
    <QueryProvider>
      <Banner />
    </QueryProvider>
  )
}
