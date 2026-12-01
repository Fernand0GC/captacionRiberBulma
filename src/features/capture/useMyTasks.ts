import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { laPazDate } from '@/lib/dates'
import { supabase } from '@/lib/supabase'
import type { TaskOption } from './taskPick'

type TaskCache = { day: string; tasks: TaskOption[] }
const key = (profileId: string) => `captacion.mytasks.${profileId}`

function readCache(profileId: string): TaskCache | null {
  try {
    const raw = localStorage.getItem(key(profileId))
    const saved = raw ? JSON.parse(raw) as TaskCache : null
    return saved?.day === laPazDate(new Date()) && Array.isArray(saved.tasks) ? saved : null
  } catch {
    return null
  }
}

export function useMyTasks(): TaskOption[] {
  const { profile } = useAuth()
  const profileId = profile?.id
  const day = laPazDate(new Date())
  const [cached, setCached] = useState<{ profileId: string; value: TaskCache | null } | null>(
    () => profileId ? { profileId, value: readCache(profileId) } : null,
  )

  useEffect(() => {
    if (!profileId) return
    let cancelled = false
    const load = async () => {
      let value = readCache(profileId)
      if (navigator.onLine) {
        try {
          const { data, error } = await supabase.rpc('my_tasks_today')
          if (error) throw error
          value = data as TaskCache
          try {
            localStorage.setItem(key(profileId), JSON.stringify(value))
          } catch {
            /* Sin almacenamiento: las tareas siguen disponibles en memoria. */
          }
        } catch {
          value = readCache(profileId)
        }
      }
      if (!cancelled) setCached({ profileId, value })
    }
    void load()
    window.addEventListener('online', load)
    return () => {
      cancelled = true
      window.removeEventListener('online', load)
    }
  }, [profileId, day])

  return cached?.profileId === profileId && cached?.value?.day === day ? cached.value.tasks : []
}
