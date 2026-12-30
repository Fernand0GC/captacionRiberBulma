import {
  MdCalendarMonth,
  MdCategory,
  MdDashboard,
  MdEventNote,
  MdFactCheck,
  MdFlag,
  MdGroups,
  MdInsights,
  MdKey,
  MdListAlt,
  MdLocalShipping,
  MdManageAccounts,
  MdMenuBook,
  MdPeopleAlt,
  MdPersonAdd,
  MdNightlightRound,
  MdPhone,
  MdShare,
  MdSwapHoriz,
} from 'react-icons/md'
import { canFillKardex, canGrantPermissions, canSeeReferrals, canSeeRulebook, canSeeNight, canSeeTransit } from '@/features/auth/access'
import {
  BRANCH_LEAD_ROLES,
  CAPTURE_ROLES,
  FOLLOWUP_ROLES,
  GLOBAL_ROLES,
  type AppRole,
  type Profile,
} from '@/features/auth/types'

type NavProfile = Pick<Profile, 'role' | 'permissions'>

/** `allow` reemplaza a `roles` cuando el acceso depende también de permisos o de «Actuar como». */
export type NavItem = {
  to: string
  label: string
  icon: React.ReactNode
  roles?: AppRole[]
  allow?: (p: NavProfile, acting: boolean) => boolean
}

export type NavGroup = { title: string | null; items: NavItem[] }

// Sistemas conserva Permisos cuando actúa como alguien de campo.
const PERMISSIONS_NAV: NavItem = {
  to: '/permisos', label: 'Permisos', icon: <MdKey />, allow: canGrantPermissions,
}

const MANAGE_GROUPS: NavGroup[] = [
  {
    title: 'Día a día',
    items: [
      { to: '/panel', label: 'Panel', icon: <MdDashboard />, roles: BRANCH_LEAD_ROLES },
      { to: '/gestion', label: 'Captaciones', icon: <MdPeopleAlt />, roles: BRANCH_LEAD_ROLES },
      { to: '/kardex', label: 'Kárdex', icon: <MdListAlt />, allow: canFillKardex },
      { to: '/reporte-noche', label: 'Reporte de la noche', icon: <MdNightlightRound />, allow: canSeeNight },
      { to: '/transito', label: 'Tránsito', icon: <MdLocalShipping />, allow: canSeeTransit },
      { to: '/seguimiento', label: 'Mis contactos', icon: <MdPhone />, roles: FOLLOWUP_ROLES },
      { to: '/registrar', label: 'Registrar', icon: <MdPersonAdd />, roles: CAPTURE_ROLES },
    ],
  },
  {
    title: 'Planificación',
    items: [
      { to: '/planificacion', label: 'Planificación', icon: <MdEventNote />, roles: BRANCH_LEAD_ROLES },
      { to: '/estrategias', label: 'Estrategias', icon: <MdMenuBook />, roles: BRANCH_LEAD_ROLES },
      { to: '/calendario', label: 'Calendario', icon: <MdCalendarMonth />, roles: BRANCH_LEAD_ROLES },
      { to: '/metas', label: 'Metas', icon: <MdFlag />, roles: BRANCH_LEAD_ROLES },
      { to: '/rendimiento', label: 'Rendimiento', icon: <MdInsights />, roles: BRANCH_LEAD_ROLES },
    ],
  },
  {
    title: 'Clientes y equipo',
    items: [
      { to: '/repartir', label: 'Repartir', icon: <MdSwapHoriz />, roles: BRANCH_LEAD_ROLES },
      { to: '/equipo', label: 'Mi equipo', icon: <MdGroups />, roles: BRANCH_LEAD_ROLES },
      { to: '/referidos', label: 'Referidos', icon: <MdShare />, allow: canSeeReferrals },
      { to: '/verificar-compartidas', label: 'Verificar compartidas', icon: <MdFactCheck />, roles: GLOBAL_ROLES },
    ],
  },
  {
    title: 'Administración',
    items: [
      PERMISSIONS_NAV,
      { to: '/reglas', label: 'Reglas', icon: <MdListAlt />, allow: canSeeRulebook },
      { to: '/admin/usuarios', label: 'Usuarios', icon: <MdManageAccounts />, roles: ['admin'] },
      { to: '/admin/catalogo', label: 'Catálogo', icon: <MdCategory />, roles: ['admin'] },
    ],
  },
]

const FIELD_NAV: NavItem[] = [
  { to: '/seguimiento', label: 'Mis contactos', icon: <MdPhone />, roles: FOLLOWUP_ROLES },
  { to: '/registrar', label: 'Registrar', icon: <MdPersonAdd />, roles: CAPTURE_ROLES },
  { to: '/mis-registros', label: 'Mis registros', icon: <MdListAlt />, roles: ['field_assistant'] },
  { to: '/planificacion', label: 'Mi plan', icon: <MdEventNote />, roles: ['field_assistant'] },
  { to: '/calendario', label: 'Calendario', icon: <MdCalendarMonth />, roles: ['field_assistant'] },
  { to: '/verificar-compartidas', label: 'Verificar compartidas', icon: <MdFactCheck />, roles: ['collections'] },
  PERMISSIONS_NAV,
]

function visible(item: NavItem, profile: NavProfile, acting: boolean): boolean {
  return item.allow ? item.allow(profile, acting) : (item.roles ?? []).includes(profile.role)
}

export function navGroupsFor(profile: NavProfile, acting: boolean): NavGroup[] {
  if (BRANCH_LEAD_ROLES.includes(profile.role) || profile.role === 'purchasing') {
    return MANAGE_GROUPS.map(({ title, items }) => ({
      title,
      items: items.filter((item) => visible(item, profile, acting)),
    })).filter(({ items }) => items.length > 0)
  }

  const items = FIELD_NAV.filter((item) => visible(item, profile, acting))
  return items.length ? [{ title: null, items }] : []
}
