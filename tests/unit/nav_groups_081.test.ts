import { describe, expect, it } from 'vitest'
import { navGroupsFor } from '@/app/nav'
import type { AppRole, Permission } from '@/features/auth/types'

// Spec 081 · Menú lateral con grupos. La lista de opciones sale de una función pura
// (navGroupsFor) para poder fijar qué ve cada rol sin abrir el navegador.
const person = (role: AppRole, permissions: Permission[] = []) => ({ role, permissions })

const labels = (role: AppRole, permissions: Permission[] = [], acting = false) =>
  navGroupsFor(person(role, permissions), acting).flatMap((g) => g.items.map((i) => i.label))

const titles = (role: AppRole, permissions: Permission[] = [], acting = false) =>
  navGroupsFor(person(role, permissions), acting).map((g) => g.title)

const sorted = (xs: string[]) => [...xs].sort((a, b) => a.localeCompare(b))

// ── C3 · Caracterización: el conjunto de opciones por rol es el de main 8019650/c7e43d2, más «Estrategias» (086), «Tránsito» y «Reporte de la noche» (087) ──
const BASE_LEAD = ['Panel', 'Captaciones', 'Repartir', 'Planificación', 'Estrategias', 'Calendario', 'Metas', 'Rendimiento', 'Mi equipo']

// «Kárdex» (088): lo llenan encargada y supervisor; la jefa y gerencia también entran.
const KARDEX_LEAD = [...BASE_LEAD, 'Kárdex']
const TRANSIT_LEAD = [...KARDEX_LEAD, 'Tránsito']
// «Reporte de la noche» (087, D3): solo gerencia, Sistemas y jefas.
const NIGHT_LEAD = [...TRANSIT_LEAD, 'Reporte de la noche']

const TODAY: [string, AppRole, Permission[], boolean, string[]][] = [
  ['Sistemas', 'admin', [], false, [...NIGHT_LEAD, 'Referidos', 'Verificar compartidas', 'Mis contactos', 'Registrar', 'Usuarios', 'Catálogo', 'Permisos', 'Reglas']],
  ['Gerente', 'general_manager', [], false, [...NIGHT_LEAD, 'Referidos', 'Verificar compartidas', 'Mis contactos', 'Registrar', 'Permisos', 'Reglas']],
  ['Jefe de ventas', 'sales_lead', [], false, [...NIGHT_LEAD, 'Referidos', 'Mis contactos', 'Registrar', 'Permisos']],
  ['Jefe de ventas con «Reglas»', 'sales_lead', ['rulebook'], false, [...NIGHT_LEAD, 'Referidos', 'Mis contactos', 'Registrar', 'Permisos', 'Reglas']],
  ['Encargada', 'branch_manager', [], false, [...TRANSIT_LEAD, 'Mis contactos', 'Registrar']],
  ['Encargada con «Referidos» y «Reglas»', 'branch_manager', ['referrals', 'rulebook'], false, [...TRANSIT_LEAD, 'Referidos', 'Mis contactos', 'Registrar', 'Reglas']],
  ['Supervisor', 'field_supervisor', [], false, [...KARDEX_LEAD, 'Mis contactos', 'Registrar']],
  ['Supervisor con «Referidos»', 'field_supervisor', ['referrals'], false, [...KARDEX_LEAD, 'Referidos', 'Mis contactos', 'Registrar']],
  ['Sistemas actuando como encargada', 'branch_manager', [], true, [...TRANSIT_LEAD, 'Mis contactos', 'Registrar', 'Permisos']],
  ['Auxiliar', 'field_assistant', [], false, ['Mis contactos', 'Registrar', 'Mis registros', 'Mi plan', 'Calendario']],
  ['Volantera', 'field_volunteer', [], false, ['Registrar']],
  ['Compras', 'purchasing', [], false, ['Tránsito']],
  ['Cobros', 'collections', [], false, ['Verificar compartidas']],
  ['Sistemas actuando como volantera', 'field_volunteer', [], true, ['Registrar', 'Permisos']],
]

describe('C3 · mismas opciones que hoy, por rol y permiso', () => {
  it.each(TODAY)('%s', (_name, role, perms, acting, expected) => {
    expect(sorted(labels(role, perms, acting))).toEqual(sorted(expected))
  })

  it('ninguna opción aparece dos veces', () => {
    for (const [, role, perms, acting] of TODAY) {
      const ls = labels(role, perms, acting)
      expect(new Set(ls).size).toBe(ls.length)
    }
  })

  it('un permiso que el rol no admite no agrega nada (Referidos al jefe ya va por rol; «Planificar» no suma opciones)', () => {
    expect(sorted(labels('field_assistant', ['rulebook', 'referrals']))).toEqual(sorted(labels('field_assistant')))
    expect(sorted(labels('branch_manager', ['plan', 'replan_past']))).toEqual(sorted(labels('branch_manager')))
  })
})

// ── C2 · Grupos del menú de gestión ──
const GROUPS = ['Día a día', 'Planificación', 'Clientes y equipo', 'Administración']

describe('C2 · grupos con título en el menú de gestión', () => {
  it('Sistemas ve los 4 grupos, en este orden y con este contenido', () => {
    const g = navGroupsFor(person('admin'), false)
    expect(g.map((x) => x.title)).toEqual(GROUPS)
    expect(g.map((x) => x.items.map((i) => i.label))).toEqual([
      ['Panel', 'Captaciones', 'Kárdex', 'Reporte de la noche', 'Tránsito', 'Mis contactos', 'Registrar'],
      ['Planificación', 'Estrategias', 'Calendario', 'Metas', 'Rendimiento'],
      ['Repartir', 'Mi equipo', 'Referidos', 'Verificar compartidas'],
      ['Permisos', 'Reglas', 'Usuarios', 'Catálogo'],
    ])
  })

  it('las rutas no cambian', () => {
    const routes = navGroupsFor(person('admin'), false).flatMap((g) => g.items.map((i) => `${i.label}=${i.to}`))
    expect(sorted(routes)).toEqual(
      sorted([
        'Panel=/panel', 'Captaciones=/gestion', 'Kárdex=/kardex', 'Reporte de la noche=/reporte-noche', 'Tránsito=/transito', 'Mis contactos=/seguimiento', 'Registrar=/registrar',
        'Planificación=/planificacion', 'Estrategias=/estrategias', 'Calendario=/calendario', 'Metas=/metas', 'Rendimiento=/rendimiento',
        'Repartir=/repartir', 'Mi equipo=/equipo', 'Referidos=/referidos', 'Verificar compartidas=/verificar-compartidas',
        'Permisos=/permisos', 'Reglas=/reglas', 'Usuarios=/admin/usuarios', 'Catálogo=/admin/catalogo',
      ]),
    )
  })

  it('cada opción conserva su ícono', () => {
    for (const g of navGroupsFor(person('admin'), false)) for (const i of g.items) expect(i.icon).toBeTruthy()
  })

  it('un grupo sin opciones no muestra su título: encargada sin permisos no tiene «Administración»', () => {
    expect(titles('branch_manager')).toEqual(['Día a día', 'Planificación', 'Clientes y equipo'])
  })

  it('la encargada con «Reglas» sí ve «Administración», solo con Reglas', () => {
    const adm = navGroupsFor(person('branch_manager', ['rulebook']), false).find((g) => g.title === 'Administración')
    expect(adm?.items.map((i) => i.label)).toEqual(['Reglas'])
  })

  it('el jefe sin «Reglas» ve «Administración» solo con Permisos', () => {
    const adm = navGroupsFor(person('sales_lead'), false).find((g) => g.title === 'Administración')
    expect(adm?.items.map((i) => i.label)).toEqual(['Permisos'])
  })

  it('ningún grupo queda vacío, para ningún rol', () => {
    for (const [, role, perms, acting] of TODAY) {
      for (const g of navGroupsFor(person(role, perms), acting)) expect(g.items.length).toBeGreaterThan(0)
    }
  })
})

describe('C3 · el menú de campo queda como hoy, sin títulos', () => {
  it.each(['field_assistant', 'field_volunteer', 'collections'] as AppRole[])('%s: un solo bloque sin título', (role) => {
    expect(titles(role)).toEqual([null])
  })

  it('la auxiliar conserva su orden de hoy', () => {
    expect(labels('field_assistant')).toEqual(['Mis contactos', 'Registrar', 'Mis registros', 'Mi plan', 'Calendario'])
  })

  it('Sistemas actuando como volantera: Registrar y Permisos, sin títulos', () => {
    const g = navGroupsFor(person('field_volunteer'), true)
    expect(g.map((x) => x.title)).toEqual([null])
    expect(g[0]?.items.map((i) => i.label)).toEqual(['Registrar', 'Permisos'])
  })
})

describe('C5 · perfil con permisos viejos en caché (sin campo permissions)', () => {
  it('no se rompe y muestra lo del rol', () => {
    const g = navGroupsFor({ role: 'branch_manager' }, false)
    expect(g.map((x) => x.title)).toEqual(['Día a día', 'Planificación', 'Clientes y equipo'])
  })
})
