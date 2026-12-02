import { useEffect, useState, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { ORG_VIEW_ROLES } from '@/features/auth/types'
import { calculateAppAlerts, loadAppAlertData } from './api'
import { useCalendarClock } from '@/features/calendar/useCalendarClock'
import { laPazDate } from '@/lib/dates'
import { unseenCount } from './summary'

const subscribe = (notify: () => void) => {
  window.addEventListener('storage', notify)
  window.addEventListener('alerts-seen', notify)
  return () => {
    window.removeEventListener('storage', notify)
    window.removeEventListener('alerts-seen', notify)
  }
}

export function useAppAlerts() {
  const { profile } = useAuth()
  const now = useCalendarClock()
  const [visible, setVisible] = useState(document.visibilityState === 'visible')
  useEffect(() => {
    const change = () => setVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  const query = useQuery({
    queryKey: ['app-alerts', laPazDate(now), profile?.id, profile?.role, profile?.branch_ids, profile?.branch_id],
    queryFn: async () => profile ? loadAppAlertData(profile) : { alerts: [], rows: [] },
    enabled: !!profile?.active && ORG_VIEW_ROLES.includes(profile.role),
    refetchInterval: visible ? 600_000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })
  const storageKey = `captacion.alerts.seen.${profile?.id}`
  const raw = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(storageKey) ?? '[]' } catch { return '[]' }
  })
  let seen: string[] = []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) seen = parsed.filter((key): key is string => typeof key === 'string').slice(-200)
  } catch { /* Un valor dañado se trata como no visto. */ }
  const alerts = query.data ? calculateAppAlerts(query.data, now) : []
  const markSeen = () => {
    const keys = [...new Set([...seen, ...alerts.map((a) => a.key)])].slice(-200)
    try { localStorage.setItem(storageKey, JSON.stringify(keys)) } catch { /* Sin almacenamiento disponible. */ }
    window.dispatchEvent(new Event('alerts-seen'))
  }
  return { ...query, alerts, count: unseenCount(alerts, seen), markSeen }
}
