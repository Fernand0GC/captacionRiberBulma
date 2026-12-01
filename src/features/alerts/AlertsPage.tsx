import { PushCard } from './PushCard'
import { useAuth } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { ORG_MANAGE_ROLES } from '@/features/auth/types'
import { RequireRole } from '@/app/guards'

export function AlertsPage() {
  const { status } = useAuth()
  if (status === 'anonymous') return <LoginPage />
  return <RequireRole roles={ORG_MANAGE_ROLES}>
    <main className="mx-auto flex max-w-lg flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">Avisos</h1>
      <PushCard standalone />
    </main>
  </RequireRole>
}
