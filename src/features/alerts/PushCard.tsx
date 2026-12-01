import { useEffect, useState } from 'react'
import { disablePush, enablePush, pushSupport, type PushSupport } from './push'

export function PushCard({ standalone = false }: { standalone?: boolean }) {
  const [state, setState] = useState<PushSupport>(pushSupport)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (pushSupport() !== 'enabled') return
    let cancelled = false
    const check = async () => {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (!cancelled) setState(subscription ? 'enabled' : 'available')
    }
    void check().catch(() => { if (!cancelled) setState('available') })
    return () => { cancelled = true }
  }, [])
  if (state === 'no-key') return null
  const change = async () => {
    if (state === 'embedded') {
      window.open(`${window.location.origin}/avisos`, '_blank', 'noopener')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (state === 'enabled') {
        await disablePush()
        setState('available')
        setDone(false)
      } else {
        await enablePush()
        setState('enabled')
        setDone(true)
      }
    } catch (e) {
      if (pushSupport() === 'denied') setState('denied')
      setError(e instanceof Error ? e.message : 'No se pudieron guardar los avisos. Intenta de nuevo.')
    } finally { setBusy(false) }
  }
  return <section className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
    <h2 className="font-semibold">Avisos en esta computadora</h2>
    {state === 'unsupported' && <p>Este navegador no admite avisos</p>}
    {state === 'denied' && <p>El navegador bloqueó los avisos: habilítalos desde el candado de la barra de direcciones</p>}
    {state === 'enabled' && <p>Avisos activados en este navegador</p>}
    {standalone && done && <p role="status">Listo. Ya puedes cerrar esta pestaña.</p>}
    {['available', 'embedded', 'enabled'].includes(state) && <button type="button" disabled={busy} onClick={() => void change()}
      className={`mt-3 min-h-11 rounded-full bg-ink px-5 py-3 font-semibold text-gold-light disabled:opacity-50 ${standalone ? 'w-full text-lg' : ''}`}>
      {busy ? (state === 'enabled' ? 'Guardando…' : 'Activando… (puede tardar hasta un minuto)') : state === 'enabled' ? 'Desactivar' : state === 'embedded' ? 'Activar avisos (se abre una pestaña)' : 'Activar avisos'}
    </button>}
    {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
  </section>
}
