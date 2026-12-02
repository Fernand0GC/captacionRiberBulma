import { useEffect, useState } from 'react'

/** Actualiza al volver a la pestaña y cada minuto visible, sin consultas de red. */
export function useCalendarClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined
    const change = () => {
      clearInterval(timer)
      if (document.visibilityState === 'visible') {
        setNow(new Date())
        timer = setInterval(() => setNow(new Date()), 60_000)
      }
    }
    change()
    document.addEventListener('visibilitychange', change)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', change)
    }
  }, [])
  return now
}
