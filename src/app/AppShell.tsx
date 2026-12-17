import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { useAuth } from '@/features/auth/AuthProvider'
import { LogoutButton } from '@/features/auth/LogoutButton'
import { InstallCard } from '@/features/install/InstallCard'
import { usePortalMode } from '@/features/portal/portalMode'
import { CAPTURE_ROLES, FOLLOWUP_ROLES, ORG_VIEW_ROLES, ROLE_LABEL } from '@/features/auth/types'
import { SyncRunner } from '@/features/sync/SyncRunner'
import { navGroupsFor, type NavGroup } from './nav'

// La banda de «Actuar como» (spec 027) solo se descarga cuando Sistemas actúa como otra persona.
const LazyImpersonationBanner = lazy(() =>
  import('@/features/impersonation/ImpersonationBanner').then((m) => ({ default: m.ImpersonationBanner })),
)

// El contador de Mis contactos trae React Query: se carga aparte para no pesar en Registrar.
const LazyContactsBadge = lazy(() =>
  import('@/features/followup/ContactsBadge').then((m) => ({ default: m.ContactsBadge })),
)
const DutyBanner = lazy(() => import('@/features/duty/DutyBanner').then((m) => ({ default: m.DutyBanner })))
const AlertsBell = lazy(() => import('@/features/alerts/AlertsBell').then((m) => ({ default: m.AlertsBell })))

function ContactsBadge({ className }: { className: string }) {
  return (
    <Suspense fallback={null}>
      <LazyContactsBadge className={className} />
    </Suspense>
  )
}

function useNav(): NavGroup[] {
  const { profile, impersonation } = useAuth()
  return profile ? navGroupsFor(profile, impersonation !== null) : []
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const groups = useNav()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const navRef = useRef<HTMLElement>(null)
  const currentTo = groups.flatMap((group) => group.items)
    .find((item) => path === item.to || path.startsWith(`${item.to}/`))?.to

  useEffect(() => {
    if (currentTo) {
      navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
    }
  }, [path, currentTo])

  return (
    <nav ref={navRef} aria-label="Secciones" className="flex flex-col gap-3">
      {groups.map(({ title, items }, index) => (
        <div key={title ?? 'campo'} role="group" aria-label={title ?? 'Secciones'} className="flex flex-col gap-1">
          {title && (
            <p className={`px-3 text-[11px] font-semibold uppercase tracking-widest text-white/40 ${index > 0 ? 'pt-3' : ''}`}>
              {title}
            </p>
          )}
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
        </div>
      ))}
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
  const groups = useNav()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const current = groups.flatMap((group) => group.items)
    .find((item) => path === item.to || path.startsWith(`${item.to}/`))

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

      <aside className="bg-ink-gradient sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-4 p-4 lg:flex">
        <div className="flex shrink-0 flex-col gap-4">
          {!portal && <Brand />}
          {!portal && profile && ORG_VIEW_ROLES.includes(profile.role) && (
            <Suspense fallback={null}><AlertsBell /></Suspense>
          )}
        </div>
        <div className="sidebar-scroll -mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3">
          <NavLinks />
        </div>
        {!portal && <div className="shrink-0"><UserCard /></div>}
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
          <div className="bg-ink-gradient absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col justify-between gap-4 overflow-y-auto overscroll-contain p-4">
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
        {profile && (
          <Suspense fallback={null}><DutyBanner /></Suspense>
        )}
        <Outlet />
      </div>
    </div>
  )
}
