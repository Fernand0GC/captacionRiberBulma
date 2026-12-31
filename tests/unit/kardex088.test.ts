import { describe, expect, it } from 'vitest'
import type { AppRole } from '@/features/auth/types'
import { canFillKardex } from '@/features/auth/access'
import {
  addItem, balanceChanges, finalOf, findSame, findSimilar, kardexKey, problems, refreshInitials, salesCheck, tomorrow, type KardexItem,
} from '@/features/kardex/logic'

const eq = (name: string, initial: number, extra: Partial<KardexItem> = {}): KardexItem => ({
  class: 'phone', name, initial, initial_reason: '', supplier: 0, collections: 0, other_branch: 0, from_branch: null,
  sold: 0, sent: 0, to_branch: null, adjusted: 0, adjusted_reason: '', warranty: 0, loaned: 0, ...extra,
})
const previous = [{ class: 'phone' as const, name: 'TECNO SPARK 3 4-128', units: 4, warranty: 0, loaned: 0 }]

describe('088 · cuenta (D7)', () => {
  const item = eq('A', 5, { supplier: 2, other_branch: 1, sold: 1, sent: 1, adjusted: 1, warranty: 1, loaned: 1 })
  it('final resta garantía y prestados; mañana los devuelve al saldo', () => {
    expect(finalOf(item)).toBe(3)
    expect(tomorrow(item)).toBe(5)
  })
  it('puede dar negativo: se muestra, no se esconde', () => {
    expect(finalOf(eq('A', 1, { sold: 2 }))).toBe(-1)
  })
})

describe('088 · nombres (D11), igual que kardex_key en la base', () => {
  it.each([
    ['TECNO SPARK 3 4-128', 'Tecno Spark-3 4GB/128GB'],
    ['Honor 600 e 8 RAM - 256 GB', 'HONOR 600E 8-256'],
    ['Licuadora Básica', 'LICUADORA BASICA'],
    ['REDMI PRO+ 8-256', 'Redmi Pro Plus 8+256'],
    ['REDMI 14 8+ 256', 'REDMI 14 8-256'],
    ['REDMI 14 8GB+ 256GB', 'REDMI 14 8-256'],
    ['BLACK+DECKER X', 'BLACK DECKER X'],
  ])('%s = %s', (a, b) => expect(kardexKey(a)).toBe(kardexKey(b)))
  it.each([['SPARK 3 4-128', 'SPARK 4 3-128'], ['A1 5-128', 'A15 128'],
    ['REDMI NOTE 14 PRO+ 8-256', 'REDMI NOTE 14 PRO 8-256'], ['SAMSUNG S24+ 8-256', 'SAMSUNG S24 8-256'], ['HONOR X9+', 'HONOR X9']])('%s ≠ %s', (a, b) =>
    expect(kardexKey(a)).not.toBe(kardexKey(b)))
  const items = [eq('SPARK 3 4-128', 1), eq('SPARK 3 4-128', 1, { class: 'phone_used' })]
  it('busca el mismo equipo solo en su sección', () => {
    expect(findSame(items, 'phone', 'spark3 4/128')).toBe(items[0])
    expect(findSame(items, 'major', 'spark3 4/128')).toBeUndefined()
  })
  it('avisa los parecidos sin tratarlos como el mismo', () => {
    expect(findSame(items, 'phone', 'SPARK 4 3-128')).toBeUndefined()
    expect(findSimilar(items, 'phone', 'SPARK 4 3-128')).toEqual([items[0]])
    expect(findSimilar(items, 'phone', 'SPARK 3 4-128')).toEqual([])
    expect(findSimilar(items, 'phone', 'HONOR X6')).toEqual([])
  })
  it('agregar no repite ni muta', () => {
    const next = addItem(items, 'phone', '  Honor   X6 ')
    expect(next).toHaveLength(3)
    expect(next[2]).toEqual(eq('Honor X6', 0))
    expect(items).toHaveLength(2)
    expect(addItem(items, 'phone', 'Spark-3 4 128')).toBe(items)
  })
})

describe('088 · lo que falta para cerrar (H2)', () => {
  const codes = (items: KardexItem[], prev: typeof previous | null = previous) => problems(items, prev).map((p) => `${p.code}/${p.name ?? ''}`)
  const T = 'TECNO SPARK 3 4-128'
  it.each<[string, KardexItem[]]>([
    ['negative/' + T, [eq(T, 4, { sold: 5 })]],
    ['from_branch/' + T, [eq(T, 4, { other_branch: 1 })]],
    ['to_branch/' + T, [eq(T, 4, { sent: 1 })]],
    ['reason/' + T, [eq(T, 5, { initial_reason: ' abc ' })]],
    ['reason/' + T, [eq(T, 3)]],
    ['adjusted_reason/' + T, [eq(T, 4, { adjusted: 1 })]],
    ['missing_item/' + T, [eq('OTRO', 0, { supplier: 1 })]],
    ['duplicate/tecno spark3 4 128', [eq(T, 4), eq('tecno spark3 4 128', 0)]],
  ])('%s', (code, items) => expect(codes(items)).toEqual([code]))
  it('lista todo junto, no de a uno', () => {
    expect(codes([eq(T, 4, { sent: 5 })]).sort()).toEqual(['negative/' + T, 'to_branch/' + T].sort())
  })
  it('un equipo nuevo con inicial pide motivo solo si ya había un kárdex', () => {
    expect(codes([eq(T, 4), eq('OTRO', 1)])).toEqual(['reason/OTRO'])
    expect(codes([eq('OTRO', 1)], null)).toEqual([])
  })
  it('vacío no cierra; completo sí', () => {
    expect(codes([], null)).toEqual(['empty/'])
    expect(codes([eq('tecno spark-3 4GB 128GB', 4, { sold: 1, sent: 1, to_branch: 7 })])).toEqual([])
  })
})

describe('088 · ventas del sistema (D9)', () => {
  it('compara las cinco secciones y solo nombra las que no coinciden', () => {
    const sales = { phone: 2, phone_used: 0, major: 0, minor: 1, appliance_used: 0 }
    const r = salesCheck([eq('A', 5, { sold: 2 })], sales)
    expect(r.map((x) => [x.class, x.loaded, x.system, x.difference])).toEqual([
      ['phone', 2, 2, 0], ['phone_used', 0, 0, 0], ['major', 0, 0, 0], ['minor', 0, 1, -1], ['appliance_used', 0, 0, 0],
    ])
  })
  it('sin lectura no inventa ceros', () => {
    expect(salesCheck([eq('A', 5, { sold: 2 })], null)[0]).toEqual({ class: 'phone', loaded: 2, system: null, difference: null })
  })
})

it('088 · quién entra (H5)', () => {
  const roles: AppRole[] = ['admin', 'general_manager', 'sales_lead', 'branch_manager', 'field_supervisor', 'field_assistant', 'field_volunteer', 'collections', 'purchasing']
  expect(roles.filter((role) => canFillKardex({ role, permissions: [] }))).toEqual(['admin', 'general_manager', 'sales_lead', 'branch_manager', 'field_supervisor'])
})

describe('088 · el saldo anterior cambió con el borrador abierto', () => {
  const prev = [{ class: 'phone' as const, name: 'A UNO', units: 1, warranty: 0, loaned: 0 }, { class: 'phone' as const, name: 'NUEVO DOS', units: 2, warranty: 0, loaned: 0 }]
  const items = [eq('A UNO', 5, { sold: 1 }), eq('YA NO TRES', 3), eq('CON MOTIVO', 4, { initial_reason: 'Conteo a mano' }), eq('LLEGÓ HOY', 0, { supplier: 2 })]
  it('nombra lo que cambió y respeta lo que tiene motivo', () => {
    expect(balanceChanges(items, prev)).toEqual([
      { class: 'phone', name: 'A UNO', from: 5, to: 1 }, { class: 'phone', name: 'YA NO TRES', from: 3, to: 0 }, { class: 'phone', name: 'NUEVO DOS', from: null, to: 2 },
    ])
    expect(balanceChanges(items, null)).toEqual([])
  })
  it('actualiza los iniciales sin tocar lo anotado hoy', () => {
    const next = refreshInitials(items, prev)
    expect(next.map((i) => [i.name, i.initial, i.sold])).toEqual([['A UNO', 1, 1], ['CON MOTIVO', 4, 0], ['LLEGÓ HOY', 0, 0], ['NUEVO DOS', 2, 0]])
    expect(balanceChanges(next, prev)).toEqual([])
    expect(items[0]!.initial).toBe(5)
  })
  it('si un equipo sin saldo tuvo movimiento hoy, no lo borra', () => {
    expect(refreshInitials([eq('YA NO TRES', 3, { sold: 1 })], prev).find((i) => i.name === 'YA NO TRES')).toMatchObject({ initial: 0, sold: 1 })
  })
})
