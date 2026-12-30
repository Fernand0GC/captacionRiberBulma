import { describe, expect, it } from 'vitest'
import { eventChanges, formatDay, formatWhen, type Shipment } from '@/features/transit/logic'

const names = [{ id: 7, name: 'TRINIDAD' }, { id: 2, name: 'COBIJA' }]
const base: Shipment = {
  id: 'a', revision: 1, branch_id: 7, branch: 'TRINIDAD', line: 'phones', units: 4, supplier: 'Tecno', origin_city: '',
  sent_on: '2026-12-29', expected_on: '2026-12-31', expected_time: '15:30:00', tracking: '', carrier: '', contact: '', note: '',
  loaded_on: '2026-12-29', arrived_on: null, voided_at: null, void_reason: null, in_transit: true, late: false,
  updated_by_name: '', updated_at: '2026-12-30T17:44:09Z',
}

describe('087 · historial de un envío', () => {
  it('una corrección lista solo lo que cambió, con el valor anterior y el nuevo', () => {
    expect(eventChanges(base, { ...base, revision: 2, units: 5, tracking: 'G-1' }, names)).toEqual([
      { label: 'Cantidad', from: '4', to: '5' },
      { label: 'Guía', from: 'Pendiente', to: 'G-1' },
    ])
  })
  it('sucursal, línea, fechas y hora se leen como en la pantalla', () => {
    expect(eventChanges(base, { ...base, branch_id: 2, line: 'appliances', expected_on: '2027-01-02', expected_time: null }, names)).toEqual([
      { label: 'Sucursal', from: 'TRINIDAD', to: 'COBIJA' },
      { label: 'Línea', from: 'Celulares', to: 'Electro' },
      { label: 'Llegada estimada', from: '31/12/2026', to: '02/01/2027' },
      { label: 'Hora estimada', from: '15:30', to: 'Pendiente' },
    ])
  })
  it('la llegada, deshacerla y anular también se explican', () => {
    const arrived = { ...base, arrived_on: '2026-12-31' }
    expect(eventChanges(base, arrived, names)).toEqual([{ label: 'Llegó el', from: 'Pendiente', to: '31/12/2026' }])
    expect(eventChanges(arrived, base, names)).toEqual([{ label: 'Llegó el', from: '31/12/2026', to: 'Pendiente' }])
    expect(eventChanges(base, { ...base, voided_at: '2026-12-30T17:44:09Z', void_reason: 'Duplicado' }, names)).toEqual([
      { label: 'Motivo', from: 'Pendiente', to: 'Duplicado' },
    ])
  })
  it('revisión, autor y hora de cambio no cuentan como cambios', () => {
    expect(eventChanges(base, { ...base, revision: 9, updated_at: '2026-12-31T00:00:00Z', updated_by_name: 'x' }, names)).toEqual([])
  })
  it('fechas día/mes/año y hora de Bolivia en 24 h sin segundos', () => {
    expect(formatDay('2026-12-30')).toBe('30/12/2026')
    expect(formatWhen('2026-12-30T17:44:09Z')).toBe('30/12/2026 13:44')
    expect(formatWhen('2026-12-31T04:05:00Z')).toBe('31/12/2026 00:05')
  })
})
