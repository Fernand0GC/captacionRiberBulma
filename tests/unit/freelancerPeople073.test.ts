import { describe, expect, it } from 'vitest'
import {
  BLOCK_REASONS,
  REMOVE_REASONS,
  ciError,
  ciKey,
  filterFreelancerRows,
  lookupNotice,
  reasonError,
  statusLabel,
  type FreelancerRow,
} from '@/features/referrals/freelancerPeople'

// Spec 073 · freelancers como personas. Lógica pura (RF-015).

describe('ciKey (RF-004, igual que freelancer_ci_key)', () => {
  it('quita espacios, puntos y la extensión de departamento', () => {
    expect(ciKey('1234567 LP')).toBe('1234567')
    expect(ciKey(' 1.234.567 sc')).toBe('1234567')
    expect(ciKey('1234567EXT')).toBe('1234567')
  })
  it('conserva el complemento en mayúsculas', () => {
    expect(ciKey(' 1.234.567-1b ')).toBe('1234567-1B')
  })
  it('devuelve null si no es válido', () => {
    expect(ciKey('abc')).toBeNull()
    expect(ciKey('123')).toBeNull()
    expect(ciKey('12345678901')).toBeNull()
    expect(ciKey('')).toBeNull()
  })
})

describe('ciError (H1.1)', () => {
  it('pide el CI si está vacío', () => {
    expect(ciError('  ')).toBe('Escribe el CI del freelancer.')
  })
  it('explica el formato si es inválido', () => {
    expect(ciError('12a')).toBe('El CI no es válido. Ejemplo: 1234567 o 1234567-1B.')
  })
  it('sin error si es válido', () => {
    expect(ciError('1234567 LP')).toBeNull()
  })
})

describe('lookupNotice (H1.3 a H1.5)', () => {
  it('nuevo: sin aviso', () => {
    expect(lookupNotice({ status: 'new' })).toBeNull()
  })
  it('en otra sucursal: se sumará', () => {
    expect(lookupNotice({ status: 'elsewhere', name: 'DALIA NOE SORIA', branches: ['GUAYARAMERÍN'] })).toEqual({
      tone: 'info',
      blocking: false,
      text: 'Ya existe: DALIA NOE SORIA (GUAYARAMERÍN). Se sumará a esta sucursal.',
    })
  })
  it('varias sucursales se separan con coma', () => {
    expect(lookupNotice({ status: 'elsewhere', name: 'ANA', branches: ['RURRE', 'TRINIDAD'] })?.text).toBe(
      'Ya existe: ANA (RURRE, TRINIDAD). Se sumará a esta sucursal.',
    )
  })
  it('ya está aquí', () => {
    expect(lookupNotice({ status: 'here', name: 'DALIA NOE SORIA' })).toEqual({
      tone: 'info',
      blocking: false,
      text: 'Ya está en la lista: DALIA NOE SORIA',
    })
  })
  it('baja en esta sucursal: bloquea el guardado', () => {
    expect(lookupNotice({ status: 'removed_here', name: 'X' })).toEqual({
      tone: 'error',
      blocking: true,
      text: 'Este freelancer fue dado de baja en esta sucursal. Pide a Sistemas que lo reactive.',
    })
  })
  it('bloqueado: bloquea el guardado', () => {
    expect(lookupNotice({ status: 'blocked', name: 'X' })).toEqual({
      tone: 'error',
      blocking: true,
      text: 'Este freelancer está bloqueado. Habla con Sistemas.',
    })
  })
  it('inválido: mensaje de formato', () => {
    expect(lookupNotice({ status: 'invalid' })).toEqual({
      tone: 'error',
      blocking: true,
      text: 'El CI no es válido. Ejemplo: 1234567 o 1234567-1B.',
    })
  })
})

describe('motivos (H4.4, H4.6)', () => {
  it('lista de baja en sucursal', () => {
    expect(REMOVE_REASONS.map((r) => r.value)).toEqual(['quit', 'inactive', 'performance', 'left_branch', 'other'])
    expect(REMOVE_REASONS.map((r) => r.label)).toEqual([
      'Renunció',
      'Sin actividad',
      'Mal desempeño',
      'Ya no trabaja en esta sucursal',
      'Otro',
    ])
  })
  it('lista de bloqueo', () => {
    expect(BLOCK_REASONS.map((r) => r.value)).toEqual(['performance', 'fraud', 'quit_final', 'other'])
    expect(BLOCK_REASONS.map((r) => r.label)).toEqual(['Mal desempeño', 'Fraude', 'Renuncia definitiva', 'Otro'])
  })
  it('motivo obligatorio y «Otro» pide nota', () => {
    expect(reasonError('', '')).toBe('Elige el motivo.')
    expect(reasonError('other', '  ')).toBe('Escribe el motivo.')
    expect(reasonError('other', 'Se mudó')).toBeNull()
    expect(reasonError('quit', '')).toBeNull()
  })
})

describe('estado y filtros de la tabla (H3)', () => {
  const rows: FreelancerRow[] = [
    {
      key: 'p1', freelancer_id: 1, referrer_id: null, name: 'DALIA SORIA', ci: '1234567', phone: '76517073',
      joined_on: '2026-11-01', status: 'active', needs_review: true,
      branches: [
        { referrer_id: 10, branch_id: 5, branch_name: 'VERDOLAGO', active: true, reason: null, needs_review: true },
        { referrer_id: 11, branch_id: 7, branch_name: 'TRINIDAD', active: false, reason: 'quit', needs_review: false },
      ],
    },
    {
      key: 'r20', freelancer_id: null, referrer_id: 20, name: 'WALKER', ci: null, phone: null, joined_on: null,
      status: 'missing_ci', needs_review: false,
      branches: [{ referrer_id: 20, branch_id: 5, branch_name: 'VERDOLAGO', active: true, reason: null, needs_review: false }],
    },
    {
      key: 'p2', freelancer_id: 2, referrer_id: null, name: 'TAMARA', ci: '7654321', phone: null, joined_on: '2026-10-01',
      status: 'blocked', needs_review: false, branches: [],
    },
  ]

  it('etiquetas de estado', () => {
    expect(statusLabel('active')).toBe('Activo')
    expect(statusLabel('missing_ci')).toBe('Falta CI')
    expect(statusLabel('blocked')).toBe('Bloqueado')
    expect(statusLabel('no_branch')).toBe('Sin sucursal activa')
  })
  it('atajo «Altas nuevas sin revisar»', () => {
    expect(filterFreelancerRows(rows, { shortcut: 'review' }).map((r) => r.key)).toEqual(['p1'])
  })
  it('atajo «Falta CI»', () => {
    expect(filterFreelancerRows(rows, { shortcut: 'missing_ci' }).map((r) => r.key)).toEqual(['r20'])
  })
  it('filtro por sucursal (solo donde está activo)', () => {
    expect(filterFreelancerRows(rows, { branch: 7 }).map((r) => r.key)).toEqual([])
    expect(filterFreelancerRows(rows, { branch: 5 }).map((r) => r.key)).toEqual(['p1', 'r20'])
  })
  it('buscador por nombre o CI, sin tildes ni mayúsculas', () => {
    expect(filterFreelancerRows(rows, { q: 'dalia' }).map((r) => r.key)).toEqual(['p1'])
    expect(filterFreelancerRows(rows, { q: '7654' }).map((r) => r.key)).toEqual(['p2'])
  })
  it('filtro por estado', () => {
    expect(filterFreelancerRows(rows, { status: 'blocked' }).map((r) => r.key)).toEqual(['p2'])
  })
})
