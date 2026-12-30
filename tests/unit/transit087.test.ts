import { describe, expect, it } from 'vitest'
import { canManageTransit, canSeeTransit } from '@/features/auth/access'
import { homePath, type AppRole } from '@/features/auth/types'
import { navGroupsFor } from '@/app/nav'
import {
  SHEET_COLUMNS, isInTransit, sheetRows, shipmentStatus, sortShipments, totals, transitImageLines, validateShipment, type Shipment,
} from '@/features/transit/logic'

const BRANCHES = [{ id: 2, name: 'COBIJA' }, { id: 7, name: 'TRINIDAD' }, { id: 5, name: 'VERDOLAGO' }]
const s = (x: Partial<Shipment> = {}): Shipment => ({
  id: 'a', revision: 1, branch_id: 7, branch: 'TRINIDAD', line: 'phones', units: 25, supplier: 'Ever Cell', origin_city: 'Santa Cruz',
  sent_on: '2026-12-29', expected_on: '2026-12-31', expected_time: '09:00', tracking: '', carrier: 'Flota Unificado', contact: '71142106',
  note: '', loaded_on: '2026-12-29', arrived_on: null, voided_at: null, void_reason: null, in_transit: true, late: false,
  updated_by_name: 'Compras', updated_at: '2026-12-29T23:00:00Z', ...x,
})

describe('qué cuenta en tránsito cada día (D11)', () => {
  it('desde el día de carga hasta el día antes de llegar', () => {
    const e = s({ arrived_on: '2026-12-31' })
    expect(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'].map((d) => isInTransit(e, d))).toEqual([false, true, true, false])
  })
  it('vencido sin marcar sigue contando y está atrasado', () => {
    expect(isInTransit(s(), '2027-01-05')).toBe(true)
    expect(shipmentStatus(s(), '2027-01-05')).toBe('late')
    expect(shipmentStatus(s(), '2026-12-31')).toBe('on_way')
    expect(shipmentStatus(s({ expected_on: null }), '2027-01-05')).toBe('on_way')
  })
  it('lo anulado no cuenta ningún día', () => {
    const e = s({ voided_at: '2026-12-30T12:00:00Z', arrived_on: null })
    expect(isInTransit(e, '2026-12-29')).toBe(false)
    expect(shipmentStatus(e, '2026-12-29')).toBe('voided')
  })
  it('cifra de control del 29/12/2026: 49 celulares', () => {
    const all = [s(), s({ id: 'b', branch_id: 4, units: 24 }), s({ id: 'c', arrived_on: '2026-12-29', loaded_on: '2026-12-28' }), s({ id: 'd', line: 'appliances', units: 3 })]
    expect(totals(all, '2026-12-29')).toEqual({ phones: 49, appliances: 3 })
  })
})

describe('orden', () => {
  it('primero lo que llega antes; sin fecha, al final; no cambia el arreglo recibido', () => {
    const l = [s({ id: 'x', expected_on: null }), s({ id: 'y', expected_on: '2027-01-02' }), s({ id: 'z', expected_on: '2026-12-31', expected_time: '08:00' }), s({ id: 'w' })]
    expect(sortShipments(l).map((e) => e.id)).toEqual(['z', 'w', 'y', 'x'])
    expect(l[0]!.id).toBe('x')
  })
})

describe('validación antes de guardar', () => {
  const ok = { branch_id: 7, line: 'phones' as const, units: '25', sent_on: '2026-12-29', expected_on: '2026-12-31' }
  it('acepta lo mínimo', () => { expect(validateShipment({ ...ok, sent_on: '', expected_on: '' })).toEqual({}) })
  it('explica cada error', () => {
    expect(validateShipment({ ...ok, branch_id: null }).branch_id).toBe('Elige la sucursal.')
    for (const units of ['', '0', '1.5', '5001', 'veinte']) expect(validateShipment({ ...ok, units }).units).toBe('Escribe una cantidad entera de 1 a 5000.')
    expect(validateShipment({ ...ok, expected_on: '2026-12-28' }).expected_on).toBe('La llegada no puede ser antes de la salida.')
  })
})

describe('planilla de Compras (H1.8)', () => {
  const sheet = { stock_phones: [7], stock_appliances: [] }
  it('tiene las 14 columnas en su orden', () => {
    expect(SHEET_COLUMNS).toEqual(['N°', 'Fecha de salida', 'Ciudad de envío', 'Sucursal', 'Proveedor', 'Cantidad', 'Stock', 'Guía', 'Producto',
      'Fecha aprox. de llegada', 'Hora aprox. de llegada', 'Transporte', 'Contacto', 'Observaciones'])
  })
  it('una fila por envío, y una fila vacía por sucursal sin envíos', () => {
    const rows = sheetRows([s(), s({ id: 'b', units: 5, expected_on: null, expected_time: null, tracking: '99' }), s({ id: 'c', line: 'appliances' })], BRANCHES, sheet, 'phones', '2026-12-29')
    expect(rows).toEqual([
      [1, '', '', 'COBIJA', '', '', '', '', '', '', '', '', '', ''],
      [2, '29/12', 'Santa Cruz', 'TRINIDAD', 'Ever Cell', 25, 'Envió', 'Pendiente', 'Celulares', '31/12', '09:00', 'Flota Unificado', '71142106', ''],
      [3, '29/12', 'Santa Cruz', 'TRINIDAD', 'Ever Cell', 5, '', '99', 'Celulares', '', '', 'Flota Unificado', '71142106', ''],
      [4, '', '', 'VERDOLAGO', '', '', '', '', '', '', '', '', '', ''],
    ])
  })
  it('corta el texto largo de la imagen en renglones, sin perder letras', () => {
    const w = (t: string) => t.length * 10
    expect(transitImageLines('Flota Unificado del Norte', 160, w)).toEqual(['Flota Unificado', 'del Norte'])
    const largo = transitImageLines('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 100, w)
    expect(largo.join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
    expect(largo.every((t) => w(t) <= 100)).toBe(true)
    expect(transitImageLines('', 100, w)).toEqual([''])
  })
})

describe('accesos (D5, D6)', () => {
  const p = (role: AppRole) => ({ role, permissions: [] })
  it('cargan Compras, Gerencia y Sistemas; miran además la jefa y la encargada', () => {
    const roles: AppRole[] = ['purchasing', 'general_manager', 'admin', 'sales_lead', 'branch_manager', 'field_supervisor', 'field_assistant', 'field_volunteer', 'collections']
    expect(roles.filter((r) => canManageTransit(p(r)))).toEqual(['purchasing', 'general_manager', 'admin'])
    expect(roles.filter((r) => canSeeTransit(p(r)))).toEqual(['purchasing', 'general_manager', 'admin', 'sales_lead', 'branch_manager'])
  })
  it('Compras entra directo a Tránsito y no tiene otra pantalla', () => {
    expect(homePath('purchasing')).toBe('/transito')
    expect(navGroupsFor(p('purchasing'), false).flatMap((g) => g.items.map((i) => i.to))).toEqual(['/transito'])
  })
})
