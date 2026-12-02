import { Link } from '@tanstack/react-router'
import { PushCard } from './PushCard'
import { useAppAlerts } from './useAppAlerts'
import { useAuth } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { ORG_MANAGE_ROLES, ORG_VIEW_ROLES } from '@/features/auth/types'
import { RequireRole } from '@/app/guards'
import { QueryProvider } from '@/app/QueryProvider'
import { laPazDate } from '@/lib/dates'

function AlertsContent() {
  const { profile } = useAuth()
  const { alerts, isPending, isError, markSeen } = useAppAlerts()
  return <main className="mx-auto flex max-w-lg flex-col gap-4 p-4">
    <h1 className="text-2xl font-bold">Avisos</h1>
    {profile && ORG_MANAGE_ROLES.includes(profile.role) && <PushCard standalone />}
    {isPending && <p>Cargando alertas…</p>}
    {isError && <p role="alert">No se pudieron cargar las alertas.</p>}
    {!isPending && !isError && !alerts.length && <p>No hay alertas.</p>}
    {!!alerts.length && <button type="button" onClick={markSeen}
      className="min-h-11 self-start rounded-full px-3 ring-1 ring-ink/15">Marcar como vistas</button>}
    <ul className="flex flex-col gap-3">
      {alerts.map((alert) => <li key={alert.key}
        className={`break-words rounded-xl p-3 ${alert.severity === 'high' ? 'bg-red-50 text-red-800'
          : alert.severity === 'medium' ? 'bg-orange-50 text-orange-800' : 'bg-blue-50 text-blue-800'}`}>
        <Link to={alert.url} search={alert.url === '/calendario' ? { dia: laPazDate(new Date()) } : {}}
          onClick={markSeen} className="hover:underline">{alert.text} →</Link>
      </li>)}
    </ul>
  </main>
}

export function AlertsPage() {
  const { status } = useAuth()
  if (status === 'anonymous') return <LoginPage />
  return <RequireRole roles={ORG_VIEW_ROLES}>
    <QueryProvider><AlertsContent /></QueryProvider>
  </RequireRole>
}
