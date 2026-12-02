import { useEffect, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import { MdNotifications } from 'react-icons/md'
import { QueryProvider } from '@/app/QueryProvider'
import { laPazDate } from '@/lib/dates'
import { useAppAlerts } from './useAppAlerts'

function Bell({ title }: { title: boolean }) {
  const { alerts, count, markSeen, isError, isPending } = useAppAlerts()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!title) return
    const previous = document.title
    document.title = count > 0 ? `(${count}) Captación` : 'Captación'
    return () => { document.title = previous }
  }, [count, title])
  return <>
    <button type="button" aria-label={count ? `Alertas (${count} sin ver)` : 'Alertas'}
      onClick={() => { dialog.current?.showModal(); markSeen() }}
      className="flex min-h-11 shrink-0 items-center gap-2 rounded-full px-3 text-gold-light">
      <MdNotifications className="text-2xl" />{count > 0 && <span>{count}</span>}
    </button>
    <dialog ref={dialog} className="fixed inset-0 m-auto max-h-[80dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-4 text-ink backdrop:bg-black/50">
      <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">Alertas</h2>
        <button type="button" className="min-h-11 px-3" onClick={() => dialog.current?.close()}>Cerrar</button></div>
      {isPending && <p>Cargando alertas…</p>}
      {isError && <p role="alert">No se pudieron cargar las alertas.</p>}
      {!isPending && !isError && !alerts.length && <p>No hay alertas.</p>}
      <ul className="flex flex-col gap-3">{alerts.map((a) => <li key={a.key}
        className={`break-words rounded-xl p-3 ${a.severity === 'high' ? 'bg-red-50 text-red-800' : a.severity === 'medium' ? 'bg-orange-50 text-orange-800' : 'bg-blue-50 text-blue-800'}`}>
        <Link to={a.url} search={a.url === '/calendario' ? { dia: laPazDate(new Date()) } : {}} onClick={() => dialog.current?.close()}
          className="flex items-center justify-between gap-3 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">
          <span className="min-w-0">{a.text}</span>
          <span className="shrink-0 font-semibold">Ver →</span>
        </Link>
      </li>)}</ul>
    </dialog>
  </>
}

export function AlertsBell({ title = true }: { title?: boolean }) {
  return <QueryProvider><Bell title={title} /></QueryProvider>
}
