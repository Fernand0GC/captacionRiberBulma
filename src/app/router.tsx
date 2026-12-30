import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import { LoginPage } from '@/features/auth/LoginPage'
import { SsoLanding } from '@/features/auth/SsoLanding'
import { canFillKardex, canGrantPermissions, canSeeReferrals, canSeeRulebook, canSeeNight, canSeeTransit } from '@/features/auth/access'
import {
  BRANCH_LEAD_ROLES,
  CAPTURE_ROLES,
  FOLLOWUP_ROLES,
  MANAGER_ROLES,
  ORG_VIEW_ROLES,
  ORG_MANAGE_ROLES,
  ROLE_LABEL,
  VERIFY_SHARES_ROLES,
  type AppRole,
} from '@/features/auth/types'
import { CaptureForm } from '@/features/capture/CaptureForm'
import { RegisterHome } from '@/features/capture/RegisterHome'
import { PortalProvider } from '@/features/portal/PortalProvider'
import { validateManageSearch } from '@/features/prospects/search'
import { validateReferralSearch } from '@/features/referrals/search'
import { AppShell } from './AppShell'
import { HomeRedirect, RequireRole } from './guards'

// Bundle inicial: login, marco de la app y registro de campo. Lo demás se carga lazy (constitución II, research R2).
const ALL_ROLES = Object.keys(ROLE_LABEL) as AppRole[]
const ManagedOutlet = lazyRouteComponent(() => import('./ManagedOutlet'), 'ManagedOutlet')

// Ruta raíz: el puente con el portal vive acá porque necesita el router (abrir, ruta).
const rootRoute = createRootRoute({
  component: () => (
    <PortalProvider>
      <Outlet />
    </PortalProvider>
  ),
})
const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomeRedirect })
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  // ?sso=<motivo>: falla del ingreso con la cuenta única (specs/002-cuenta-unica-portal).
  validateSearch: (s: Record<string, unknown>): { sso?: string } =>
    typeof s.sso === 'string' ? { sso: s.sso } : {},
  component: LoginPage,
})
const ssoLandingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/ingreso-unico',
  component: SsoLanding,
})

// Marco único (barra lateral / barra superior) para todas las secciones.
const shellLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  component: () => (
    <RequireRole roles={ALL_ROLES}>
      <AppShell />
    </RequireRole>
  ),
})

const captureLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'capture',
  component: () => (
    <RequireRole roles={CAPTURE_ROLES}>
      <Outlet />
    </RequireRole>
  ),
})
const registerRoute = createRoute({
  getParentRoute: () => captureLayout,
  path: '/registrar',
  component: RegisterHome,
})
const registerNewRoute = createRoute({
  getParentRoute: () => captureLayout,
  path: '/registrar/nuevo',
  component: CaptureForm,
})

const followupLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'followup',
  component: () => (
    <RequireRole roles={FOLLOWUP_ROLES}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
// Mis registros: la auxiliar ve solo lo que ella registró.
const mineLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'mine',
  component: () => (
    <RequireRole roles={['field_assistant']}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const mineRoute = createRoute({
  getParentRoute: () => mineLayout,
  path: '/mis-registros',
  component: lazyRouteComponent(() => import('@/features/mine/MyCapturesPage'), 'MyCapturesPage'),
})

const followupRoute = createRoute({
  getParentRoute: () => followupLayout,
  path: '/seguimiento',
  component: lazyRouteComponent(() => import('@/features/followup/InboxPage'), 'InboxPage'),
})

// Ficha del cliente: gestores del alcance y el responsable asignado (el servidor decide qué ve cada uno).
const clientLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'client',
  component: () => (
    <RequireRole roles={[...new Set([...MANAGER_ROLES, ...FOLLOWUP_ROLES])]}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const clientRoute = createRoute({
  getParentRoute: () => clientLayout,
  path: '/cliente/$id',
  component: lazyRouteComponent(() => import('@/features/client/ClientPage'), 'ClientPage'),
})

// Planificación = organización comercial (spec 003). La ven todos menos la volantera; el auxiliar, solo lo suyo.
// Qué puede cargar cada uno lo decide el servidor. La planificación anterior queda en /planificacion/historial.
const planningLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'planning',
  component: () => (
    <RequireRole roles={ORG_VIEW_ROLES}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const planningRoute = createRoute({
  getParentRoute: () => planningLayout,
  path: '/planificacion',
  validateSearch: (search: Record<string, unknown>): { dia?: string; revision?: string } => {
    const dia = typeof search.dia === 'string' ? search.dia : ''
    const date = new Date(`${dia}T12:00:00Z`)
    return {
      dia: /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(date.getTime())
        && date.toISOString().slice(0, 10) === dia ? dia : undefined,
      revision: typeof search.revision === 'string'
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(search.revision)
        ? search.revision : undefined,
    }
  },
  component: lazyRouteComponent(() => import('@/features/organization/OrganizationPage'), 'OrganizationPage'),
})
const calendarRoute = createRoute({
  getParentRoute: () => planningLayout,
  path: '/calendario',
  validateSearch: (search: Record<string, unknown>): { dia?: string } => {
    const dia = typeof search.dia === 'string' ? search.dia : ''
    const date = new Date(`${dia}T12:00:00Z`)
    return /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(date.getTime())
      && date.toISOString().slice(0, 10) === dia ? { dia } : {}
  },
  component: lazyRouteComponent(() => import('@/features/calendar/CalendarPage'), 'CalendarPage'),
})
const planningHistoryRoute = createRoute({
  getParentRoute: () => planningLayout,
  path: '/planificacion/historial',
  component: lazyRouteComponent(() => import('@/features/agenda/PlanningPage'), 'PlanningPage'),
})

// Verificar compartidas (spec 006): Cobros (sus sucursales), gerencia y Sistemas. La base lo exige (can_verify_shares).
const verifyLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'verify',
  component: () => (
    <RequireRole roles={VERIFY_SHARES_ROLES}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const verifySharesRoute = createRoute({
  getParentRoute: () => verifyLayout,
  path: '/verificar-compartidas',
  component: lazyRouteComponent(() => import('@/features/verification/VerifySharesPage'), 'VerifySharesPage'),
})

const kardexLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'kardex',
  component: () => <RequireRole allow={canFillKardex}><ManagedOutlet /></RequireRole>,
})
const kardexRoute = createRoute({
  getParentRoute: () => kardexLayout,
  path: '/kardex',
  validateSearch: (s: Record<string, unknown>): Record<string, string | undefined> => Object.fromEntries(
    Object.entries(s).filter(([k, v]) => /^(dia|sucursal)$/.test(k)
      && (typeof v === 'string' || typeof v === 'number')).map(([k, v]) => [k, String(v)]),
  ),
  component: lazyRouteComponent(() => import('@/features/kardex/KardexPage'), 'KardexPage'),
})

const nightLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'night',
  component: () => <RequireRole allow={canSeeNight}><ManagedOutlet /></RequireRole>,
})
const nightRoute = createRoute({
  getParentRoute: () => nightLayout,
  path: '/reporte-noche',
  validateSearch: (s: Record<string, unknown>): Record<string, string | undefined> => Object.fromEntries(
    Object.entries(s).filter(([k, v]) => /^(dia|sucursal|vista|linea|modo|agrupar|todos|detalle|[a-z]+_(q|orden|dir|f[0-9]+))$/.test(k)
      && (typeof v === 'string' || typeof v === 'number')).map(([k, v]) => [k, String(v)]),
  ),
  component: lazyRouteComponent(() => import('@/features/night/NightPage'), 'NightPage'),
})

const transitLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'transit',
  component: () => <RequireRole allow={canSeeTransit}><ManagedOutlet /></RequireRole>,
})
const transitRoute = createRoute({
  getParentRoute: () => transitLayout,
  path: '/transito',
  validateSearch: (s: Record<string, unknown>): Record<string, string | undefined> => Object.fromEntries(
    Object.entries(s).filter(([k, v]) => /^(dia|q|orden|dir|sucursal|linea|cantidad|estado|llegada|proveedor|transporte)$/.test(k)
      && (typeof v === 'string' || typeof v === 'number')).map(([k, v]) => [k, String(v)]),
  ),
  component: lazyRouteComponent(() => import('@/features/transit/TransitPage'), 'TransitPage'),
})

const manageLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'manage',
  component: () => (
    <RequireRole roles={BRANCH_LEAD_ROLES}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const strategiesRoute = createRoute({
  getParentRoute: () => manageLayout,
  path: '/estrategias',
  validateSearch: (search: Record<string, unknown>): Record<string, string> =>
    Object.fromEntries(
      Object.entries(search)
        .filter(
          ([key, value]) =>
            /^(q|orden|dir|nombre|donde|canal|cuando|meta|estado|cambio)$/.test(key) &&
            (typeof value === 'string' || typeof value === 'number'),
        )
        .map(([key, value]) => [key, String(value)]),
    ),
  component: lazyRouteComponent(() => import('@/features/organization/StrategiesPage'), 'StrategiesPage'),
})
const manageRoute = createRoute({
  getParentRoute: () => manageLayout,
  path: '/gestion',
  validateSearch: validateManageSearch,
  // Enlaces viejos con ?buscar=<teléfono> (antes de la corrección): se reescribe la URL sin el dato personal
  // (constitución IV). Se valida la URL cruda: el `search` de beforeLoad arrastra los parámetros sin validar de los
  // padres y volvería a traer `buscar` (bucle de redirecciones). replace: que no quede en el historial.
  beforeLoad: ({ location }) => {
    const raw = location.search as Record<string, unknown>
    if ('buscar' in raw) throw redirect({ to: '/gestion', search: validateManageSearch(raw), replace: true })
  },
  component: lazyRouteComponent(() => import('@/features/prospects/ProspectsPage'), 'ProspectsPage'),
})

const dashboardRoute = createRoute({
  getParentRoute: () => manageLayout,
  path: '/panel',
  component: lazyRouteComponent(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage'),
})

// spec 041: el supervisor entra solo a Ventas del día.
const goalsLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'goals',
  component: () => (
    <RequireRole roles={ORG_MANAGE_ROLES}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const performanceRoute = createRoute({
  getParentRoute: () => goalsLayout,
  path: '/rendimiento',
  component: lazyRouteComponent(() => import('@/features/performance/PerformancePage'), 'PerformancePage'),
})

const alertsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/avisos',
  component: lazyRouteComponent(() => import('@/features/alerts/AlertsPage'), 'AlertsPage'),
})

const goalsRoute = createRoute({
  getParentRoute: () => goalsLayout,
  path: '/metas',
  validateSearch: (search: Record<string, unknown>): { q?: string; estado?: string; orden?: string } => ({
    q: typeof search.q === 'string' ? search.q : undefined,
    estado: typeof search.estado === 'string' ? search.estado : undefined,
    orden: typeof search.orden === 'string' ? search.orden : undefined,
  }),
  component: lazyRouteComponent(() => import('@/features/goals/GoalsPage'), 'GoalsPage'),
})

const distributeRoute = createRoute({
  getParentRoute: () => manageLayout,
  path: '/repartir',
  component: lazyRouteComponent(() => import('@/features/distribution/DistributePage'), 'DistributePage'),
})

// Mi equipo: volanteras de la sucursal (el servidor limita a las sucursales que gestiona cada uno).
const teamRoute = createRoute({
  getParentRoute: () => manageLayout,
  path: '/equipo',
  validateSearch: (search: Record<string, unknown>): {
    turno_orden?: string
    turno_dia?: string
    turno_encargada?: string
    turno_q?: string
  } => ({
    ...search,
    turno_orden: search.turno_orden === 'asc' || search.turno_orden === 'desc' ? search.turno_orden : undefined,
    turno_dia: typeof search.turno_dia === 'string' ? search.turno_dia : undefined,
    turno_encargada: typeof search.turno_encargada === 'string' ? search.turno_encargada : undefined,
    turno_q: typeof search.turno_q === 'string' ? search.turno_q : undefined,
  }),
  component: lazyRouteComponent(() => import('@/features/team/TeamPage'), 'TeamPage'),
})

// Referidos (spec 005): jefe de ventas, gerencia y Sistemas; la encargada (spec 029) y el supervisor (spec 048) con
// el permiso «Referidos», solo su sucursal.
// El servidor lo exige (can_see_referrals).
const referralsLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'referrals',
  component: () => (
    <RequireRole allow={canSeeReferrals}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const referralsRoute = createRoute({
  getParentRoute: () => referralsLayout,
  path: '/referidos',
  validateSearch: validateReferralSearch,
  component: lazyRouteComponent(() => import('@/features/referrals/ReferralsPage'), 'ReferralsPage'),
})

// Permisos por persona (spec 029): Sistemas, gerencia y jefe de ventas; también Sistemas actuando como otro.
// Fuera de manageLayout porque quien se actúa puede ser de campo. El servidor lo exige (permission_set).
const permissionsLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'permissions',
  component: () => (
    <RequireRole allow={canGrantPermissions}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const permissionsRoute = createRoute({
  getParentRoute: () => permissionsLayout,
  path: '/permisos',
  component: lazyRouteComponent(() => import('@/features/permissions/PermissionsPage'), 'PermissionsPage'),
})

const rulebookLayout = createRoute({
  getParentRoute: () => shellLayout,
  id: 'rulebook',
  component: () => (
    <RequireRole allow={canSeeRulebook}>
      <ManagedOutlet />
    </RequireRole>
  ),
})
const rulebookRoute = createRoute({
  getParentRoute: () => rulebookLayout,
  path: '/reglas',
  validateSearch: (search: Record<string, unknown>): { version?: string } =>
    typeof search.version === 'string' && /^[0-9a-f]{8}-[0-9a-f-]{27,}$/.test(search.version)
      ? { version: search.version } : {},
  component: lazyRouteComponent(() => import('@/features/rulebook/RulebookPage'), 'RulebookPage'),
})
const rulebookEditRoute = createRoute({
  getParentRoute: () => rulebookLayout,
  path: '/reglas/editar',
  component: lazyRouteComponent(() => import('@/features/rulebook/RulebookEditPage'), 'RulebookEditPage'),
})

// Sistemas (admin): usuarios y catálogos.
const adminLayout = createRoute({
  getParentRoute: () => manageLayout,
  id: 'admin',
  component: () => (
    <RequireRole roles={['admin']}>
      <Outlet />
    </RequireRole>
  ),
})
const usersRoute = createRoute({
  getParentRoute: () => adminLayout,
  path: '/admin/usuarios',
  component: lazyRouteComponent(() => import('@/features/admin/UsersPage'), 'UsersPage'),
})
const catalogRoute = createRoute({
  getParentRoute: () => adminLayout,
  path: '/admin/catalogo',
  component: lazyRouteComponent(() => import('@/features/organization/CatalogPage'), 'CatalogPage'),
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  ssoLandingRoute,
  alertsRoute,
  shellLayout.addChildren([
    captureLayout.addChildren([registerRoute, registerNewRoute]),
    followupLayout.addChildren([followupRoute]),
    mineLayout.addChildren([mineRoute]),
    clientLayout.addChildren([clientRoute]),
    planningLayout.addChildren([planningRoute, planningHistoryRoute, calendarRoute]),
    goalsLayout.addChildren([goalsRoute, performanceRoute]),
    kardexLayout.addChildren([kardexRoute]),
    nightLayout.addChildren([nightRoute]),
    transitLayout.addChildren([transitRoute]),
    verifyLayout.addChildren([verifySharesRoute]),
    permissionsLayout.addChildren([permissionsRoute]),
    rulebookLayout.addChildren([rulebookRoute, rulebookEditRoute]),
    referralsLayout.addChildren([referralsRoute]),
    manageLayout.addChildren([
      strategiesRoute,
      dashboardRoute,
      manageRoute,
      distributeRoute,
      teamRoute,
      adminLayout.addChildren([usersRoute, catalogRoute]),
    ]),
  ]),
])

export const router = createRouter({ routeTree, defaultPreload: false })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
