import { lazy, Suspense, useState } from 'react'
import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import {
  MdDashboard,
  MdInsights,
  MdPeopleAlt,
  MdSwapHoriz,
  MdFlag,
  MdPhone,
  MdPersonAdd,
  MdManageAccounts,
  MdEventNote,
  MdCalendarMonth,
  MdCategory,
  MdGroups,
  MdListAlt,
  MdShare,
  MdFactCheck,
  MdKey,
} from 'react-icons/md'
import { canGrantPermissions, canSeeReferrals } from '@/features/auth/access'
import { useAuth } from '@/features/auth/AuthProvider'
import { LogoutButton } from '@/features/auth/LogoutButton'
import { InstallCard } from '@/features/install/InstallCard'
import { usePortalMode } from '@/features/portal/portalMode'
import {
  CAPTURE_ROLES,
  FOLLOWUP_ROLES,
  GLOBAL_ROLES,
  MANAGER_ROLES,
  ORG_VIEW_ROLES,
  ROLE_LABEL,
  type AppRole,
  type Profile,
} from '@/features/auth/types'
import { SyncRunner } from '@/features/sync/SyncRunner'

/** `allow` (spec 029) reemplaza a `roles` cuando el acceso depende también de permisos o de «Actuar como». */
type NavItem = {
  to: string
  label: string
  icon: React.ReactNode
  roles?: AppRole[]
  allow?: (p: Profile, acting: boolean) => boolean
}

// Permisos por persona (spec 029): en los dos menús, porque Sistemas puede estar actuando como alguien de campo.
const PERMISSIONS_NAV: NavItem = {
  to: '/permisos',
  label: 'Permisos',
  icon: <MdKey />,
  allow: canGrantPermissions,
}

// Una sola app para todos los roles: cada uno ve solo sus secciones. Gestión primero para quien gestiona;
// para el personal de campo, Mis contactos primero (si hace seguimiento) y luego Registrar.
const MANAGE_NAV: NavItem[] = [
  { to: '/panel', label: 'Panel', icon: <MdDashboard />, roles: MANAGER_ROLES },
  { to: '/gestion', label: 'Captaciones', icon: <MdPeopleAlt />, roles: MANAGER_ROLES },
  { to: '/repartir', label: 'Repartir', icon: <MdSwapHoriz />, roles: MANAGER_ROLES },
  { to: '/planificacion', label: 'Planificación', icon: <MdEventNote />, roles: MANAGER_ROLES },
  { to: '/calendario', label: 'Calendario', icon: <MdCalendarMonth />, roles: MANAGER_ROLES },
  { to: '/metas', label: 'Metas', icon: <MdFlag />, roles: MANAGER_ROLES },
  { to: '/rendimiento', label: 'Rendimiento', icon: <MdInsights />, roles: MANAGER_ROLES },
  { to: '/equipo', label: 'Mi equipo', icon: <MdGroups />, roles: MANAGER_ROLES },
  { to: '/referidos', label: 'Referidos', icon: <MdShare />, allow: canSeeReferrals },
  {
    to: '/verificar-compartidas',
    label: 'Verificar compartidas',
    icon: <MdFactCheck />,
    roles: GLOBAL_ROLES,
  },
  { to: '/seguimiento', label: 'Mis contactos', icon: <MdPhone />, roles: FOLLOWUP_ROLES },
  { to: '/registrar', label: 'Registrar', icon: <MdPersonAdd />, roles: CAPTURE_ROLES },
  { to: '/admin/usuarios', label: 'Usuarios', icon: <MdManageAccounts />, roles: ['admin'] },
  { to: '/admin/catalogo', label: 'Catálogo', icon: <MdCategory />, roles: ['admin'] },
  PERMISSIONS_NAV,
]
const FIELD_NAV: NavItem[] = [
  { to: '/seguimiento', label: 'Mis contactos', icon: <MdPhone />, roles: FOLLOWUP_ROLES },
  { to: '/registrar', label: 'Registrar', icon: <MdPersonAdd />, roles: CAPTURE_ROLES },
  { to: '/mis-registros', label: 'Mis registros', icon: <MdListAlt />, roles: ['field_assistant'] },
  // Organización (spec 003): el supervisor la gestiona; el auxiliar ve solo lo suyo; la volantera no la ve.
  { to: '/planificacion', label: 'Planificación', icon: <MdEventNote />, roles: ['field_supervisor'] },
  { to: '/calendario', label: 'Calendario', icon: <MdCalendarMonth />, roles: ['field_supervisor'] },
  { to: '/metas', label: 'Metas', icon: <MdFlag />, roles: ['field_supervisor'] },
  { to: '/rendimiento', label: 'Rendimiento', icon: <MdInsights />, roles: ['field_supervisor'] },
  // Spec 048: el supervisor con el permiso «Referidos».
  { to: '/referidos', label: 'Referidos', icon: <MdShare />, allow: canSeeReferrals },
  { to: '/planificacion', label: 'Mi plan', icon: <MdEventNote />, roles: ['field_assistant'] },
  { to: '/calendario', label: 'Calendario', icon: <MdCalendarMonth />, roles: ['field_assistant'] },
  // Cobros (spec 006): solo esta pantalla.
  {
    to: '/verificar-compartidas',
    label: 'Verificar compartidas',
    icon: <MdFactCheck />,
    roles: ['collections'],
  },
  PERMISSIONS_NAV,
]

// La banda de «Actuar como» (spec 027) solo se descarga cuando Sistemas actúa como otra persona.
const LazyImpersonationBanner = lazy(() =>
  import('@/features/impersonation/ImpersonationBanner').then((m) => ({ default: m.ImpersonationBanner })),
)

// El contador de Mis contactos trae React Query: se carga aparte para no pesar en Registrar.
const LazyContactsBadge = lazy(() =>
  import('@/features/followup/ContactsBadge').then((m) => ({ default: m.ContactsBadge })),
)
const AlertsBell = lazy(() => import('@/features/alerts/AlertsBell').then((m) => ({ default: m.AlertsBell })))

function ContactsBadge({ className }: { className: string }) {
  return (
    <Suspense fallback={null}>
      <LazyContactsBadge className={className} />
    </Suspense>
  )
}

function useNav(): NavItem[] {
  const { profile, impersonation } = useAuth()
  if (!profile) return []
  const base = MANAGER_ROLES.includes(profile.role) ? MANAGE_NAV : FIELD_NAV
  const acting = impersonation !== null
  return base.filter((n) => (n.allow ? n.allow(profile, acting) : (n.roles ?? []).includes(profile.role)))
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const items = useNav()
  const path = useRouterState({ select: (s) => s.location.pathname })
  return (
    <nav aria-label="Secciones" className="flex flex-col gap-1">
      {items.map((n) => {
        const active = path === n.to || path.startsWith(`${n.to}/`)
        return (
          <Link
            key={n.to}
            to={n.to}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold transition ${
              active
                ? 'bg-gold-gradient text-ink shadow-gold'
                : 'text-white/75 hover:bg-white/5 active:bg-white/10'
            }`}
          >
            <span aria-hidden className="w-5 text-center text-xl">
              {n.icon}
            </span>
            {n.label}
            {n.to === '/seguimiento' && <ContactsBadge className="ml-auto" />}
          </Link>
        )
      })}
    </nav>
  )
}

function UserCard() {
  const { profile } = useAuth()
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/5 p-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-white">{profile?.full_name}</p>
        <p className="truncate text-xs text-white/50">{profile && ROLE_LABEL[profile.role]}</p>
      </div>
      <LogoutButton tone="dark" />
    </div>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <img
        src="/logo-rb-96.webp"
        alt="Riber Bulma"
        width={40}
        height={40}
        className="h-10 w-10 rounded-full"
      />
      <div>
        <p className="font-display text-lg font-semibold leading-tight text-gold-light">Captación</p>
        <p className="text-xs text-white/45">Riber Bulma</p>
      </div>
    </div>
  )
}

/**
 * Marco único de la app (responsive): barra lateral en escritorio; barra superior con menú ☰ en celular.
 * Va en el bundle inicial (sin React Query) para que /registrar abra sin señal.
 */
export function AppShell() {
  const { profile, impersonation } = useAuth()
  // Dentro del portal su barra reemplaza la marca, la cuenta y Salir; las secciones de la app se quedan (puente.md).
  const portal = usePortalMode()
  const [open, setOpen] = useState(false)
  const items = useNav()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const current = items.find((n) => path === n.to || path.startsWith(`${n.to}/`))

  return (
    <div className={`min-h-dvh lg:flex ${impersonation ? 'pb-14' : ''}`}>
      {impersonation && (
        <div className="fixed inset-x-0 bottom-0 z-50 bg-gold pb-[env(safe-area-inset-bottom)]">
          <Suspense fallback={null}>
            <LazyImpersonationBanner />
          </Suspense>
        </div>
      )}
      {/* El envío de captaciones pendientes sigue activo en cualquier sección (p. ej. la auxiliar en Mis contactos). */}
      {profile && CAPTURE_ROLES.includes(profile.role) && <SyncRunner />}

      <aside className="bg-ink-gradient sticky top-0 hidden h-dvh w-64 shrink-0 flex-col justify-between p-4 lg:flex">
        <div className="flex flex-col gap-6">
          {!portal && <Brand />}
          {!portal && profile && ORG_VIEW_ROLES.includes(profile.role) && (
            <Suspense fallback={null}><AlertsBell /></Suspense>
          )}
          <NavLinks />
        </div>
        {!portal && <UserCard />}
      </aside>

      <header className="bg-ink-gradient sticky top-0 z-30 flex items-center justify-between gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] lg:hidden">
        <div className="flex min-w-0 items-center gap-3">
          {!portal && (
            <img
              src="/logo-rb-96.webp"
              alt="Riber Bulma"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-full"
            />
          )}
          <p className="truncate font-display text-lg font-semibold text-gold-light">
            {current?.label ?? 'Captación'}
          </p>
        </div>
        {!portal && profile && ORG_VIEW_ROLES.includes(profile.role) && (
          <Suspense fallback={null}><AlertsBell title={false} /></Suspense>
        )}
        <button
          type="button"
          aria-label="Abrir menú"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl text-gold-light ring-1 ring-gold/40 active:bg-white/10"
        >
          ☰
          {profile && FOLLOWUP_ROLES.includes(profile.role) && (
            <ContactsBadge className="absolute -right-1 -top-1" />
          )}
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
          <button
            type="button"
            aria-label="Cerrar menú"
            className="absolute inset-0 bg-ink/60"
            onClick={() => setOpen(false)}
          />
          <div className="bg-ink-gradient absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col justify-between gap-4 overflow-y-auto p-4">
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between">
                {portal ? <span /> : <Brand />}
                <button
                  type="button"
                  aria-label="Cerrar menú"
                  onClick={() => setOpen(false)}
                  className="h-10 w-10 text-xl text-white/70"
                >
                  ✕
                </button>
              </div>
              <NavLinks onNavigate={() => setOpen(false)} />
            </div>
            {!portal && (
              <div className="flex flex-col gap-3">
                <InstallCard />
                <UserCard />
              </div>
            )}
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  )
}
