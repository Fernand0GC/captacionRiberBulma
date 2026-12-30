// Spec 087 · Lectura de Riber Bulma por la Puerta. Ventas, equipos y nombres inventados.
import { describe, expect, it } from 'vitest'
import { classOf, readKardex, readSales, readStock, resolveKardex, syncAll, type Call } from '../../supabase/functions/_shared/riber'

type Row = Record<string, unknown>
const at = (day: string, time = '10:00') => new Date(`${day}T${time}:00-04:00`).toISOString()
const CEL = { category: 'Celulares', typeCat: 'MOVILES Y TABLETS', brand: 'TECNO', model: 'SPARK' }
const MAJOR = { category: 'COCINAS', typeCat: 'ELECTRO MAYOR', brand: 'LG', model: 'C1' }
const MINOR = { category: 'LICUADORA', typeCat: 'ELECTRO MENOR', brand: 'OSTER', model: 'L1' }
let n = 0
const sale = (p: Row, sellType: string, createdAt: string, more: Row = {}): Row => ({ _id: `v${n++}`, originalProduct: p, sellType, createdAt, client: { name: 'Ada Secreta' }, creditPrice: 7777, ...more })
const item = (p: Row, more: Row = {}): Row => ({ _id: `e${n++}`, ...p, serialNumberIMEI: 'serie-secreta', ...more })

const world = () => ({
  'cobija/sells': [
    sale(CEL, 'credito', at('2026-12-29', '00:00')), sale(CEL, 'credito', at('2026-12-29')), sale(CEL, 'credito', at('2026-12-29'), { isProductReturned: true }),
    sale(MAJOR, 'contado', at('2026-12-29')), sale({ category: 'TELEVISORES' }, 'credito', at('2026-12-29')), sale(MINOR, 'credito', at('2026-12-29'), { isProductReturned: true }),
    sale(CEL, 'credito', at('2026-12-29'), { cancel: true }), sale(CEL, 'credito', at('2026-12-29'), { deleted: true }), sale(CEL, 'devolucion', at('2026-12-29')),
    sale(CEL, 'contado', at('2026-12-28', '23:59')), sale(CEL, 'credito', at('2026-11-30', '23:59')),
  ],
  'cobija/inventory': [item(CEL, { quantity: 4 }), item(CEL, { quantity: 3 }), item(MAJOR, { quantity: 5 }), item({ category: 'TELEVISORES' }, { quantity: 1 }), item(MINOR, { quantity: 2 }), item(CEL, { quantity: 0 })],
  'cobija/returned': [item(CEL, { available: true }), item(CEL, { available: true, isLoaned: true }), item(MAJOR, { available: true }), item(MINOR, { available: true }), item(CEL, { available: false })],
  'cobija/guarantee': [item(CEL, { warrantyStatus: 'garantia' }), item(MAJOR, { warrantyStatus: 'enviado' }), item(CEL, { warrantyStatus: 'cerrada' })],
}) as Record<string, Row[]>

// Puerta simulada: mismo contrato que `bd_riber__consultar` y `bd_riber__contar`, con páginas de 200 como máximo.
function gate(data = world()) {
  const m = { live: 0, max: 0, calls: [] as { tool: string; args: Row }[], down: new Set<string>(), once: new Set<string>() }
  const call: Call = async (tool, args) => {
    m.calls.push({ tool, args })
    const path = String(args.coleccion), key = path.replace('branchOffices/', '')
    m.live++; m.max = Math.max(m.max, m.live)
    await new Promise((r) => setTimeout(r, 0))
    m.live--
    if (m.once.delete(key) || m.down.has(key)) return { text: 'secreto interno', failed: true }
    const val = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d\d-\d\dT/.test(x) ? Date.parse(x) : x)
    let rows = (data[key] ?? []).filter((r) => (args.filtros as { campo: string; op: string; valor: unknown }[]).every((f) => {
      const a = val(r[f.campo]) as number, b = val(f.valor) as number
      return a === undefined ? false : f.op === '==' ? a === b : f.op === '>' ? a > b : f.op === '>=' ? a >= b : a < b
    }))
    if (tool === 'bd_riber__contar') return { text: JSON.stringify({ cantidad: rows.length }), failed: false }
    if (args.orden) rows = rows.filter((r) => r.createdAt).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    const page = rows.slice(0, Number(args.limite))
    return { failed: false, text: JSON.stringify({ cantidad: page.length, recortado: rows.length > page.length, filas: page.map(({ _id, ...x }) => ({ ...x, _ruta: `${path}/${String(_id)}` })) }) }
  }
  return { m, call, data }
}
const units = (rows: { day: string; class: string; payment: string; units: number }[], day: string) =>
  Object.fromEntries(rows.filter((r) => r.day === day).map((r) => [`${r.class}/${r.payment}`, r.units]))

describe('087 · clases', () => {
  it('celular, tablet, menor, usado y todo lo demás a mayor', () => {
    expect([classOf('Celulares', '', false), classOf('TABLET', '', false), classOf('X', 'MOVILES Y TABLETS', true), classOf('X', 'ELECTRO MENOR', false),
      classOf('X', 'ELECTRO MENOR', true), classOf('PLANCHAS', undefined, false)]).toEqual(['phone', 'phone', 'phone_used', 'minor', 'appliance_used', 'major'])
  })
})

describe('087 · ventas', () => {
  it('cuenta por día de Bolivia, clase y pago, sin anuladas, borradas ni otros tipos', async () => {
    const r = await readSales(gate().call, 'cobija', '2026-12', '2026-12-29')
    expect(units(r.sales, '2026-12-29')).toEqual({ 'phone/credit': 2, 'phone_used/credit': 1, 'major/cash': 1, 'major/credit': 1, 'appliance_used/credit': 1 })
    expect(units(r.sales, '2026-12-28')).toEqual({ 'phone/cash': 1 })
    expect(r.sales.every((x) => x.day.startsWith('2026-12'))).toBe(true)
    expect(r.top.find((t) => t.class === 'phone')).toEqual({ month: '2026-12', class: 'phone', name: 'TECNO SPARK', units: 3 })
  })
  it('no salen dinero, clientes ni series, ni se piden', async () => {
    const g = gate(), r = await readSales(g.call, 'cobija', '2026-12', '2026-12-29')
    expect(JSON.stringify(r)).not.toMatch(/secret|7777/i)
    expect(JSON.stringify(g.m.calls)).not.toMatch(/price|client|serial|imei/i)
    expect(g.m.calls.every((c) => /^bd_riber__(consultar|contar)$/.test(c.tool))).toBe(true)
  })
  it('más de 200 ventas, con empates en el corte, se leen todas una vez', async () => {
    const data = world()
    data['cobija/sells'] = Array.from({ length: 450 }, (_, i) => sale(CEL, 'credito', at('2026-12-10', i < 190 ? '08:00' : i < 230 ? '09:00' : `1${i % 9}:0${i % 7}`)))
    const r = await readSales(gate(data).call, 'cobija', '2026-12', '2026-12-29')
    expect(units(r.sales, '2026-12-10')).toEqual({ 'phone/credit': 450 })
  })
  it('un fallo suelto se reintenta; dos seguidos rechazan sin contar el motivo', async () => {
    const g = gate(); g.m.once.add('cobija/sells')
    await expect(readSales(g.call, 'cobija', '2026-12', '2026-12-29')).resolves.toBeTruthy()
    g.m.down.add('cobija/sells')
    const e = await readSales(g.call, 'cobija', '2026-12', '2026-12-29').catch((x: unknown) => x)
    expect(e).toBeInstanceOf(Error)
    expect(String(e)).not.toMatch(/secreto/)
  })
  it('una venta que entra mientras se lee no descarta la sucursal', async () => {
    const g = gate(); let counts = 0
    const live: Call = async (tool, args) => {
      if (tool === 'bd_riber__contar' && ++counts === 2) g.data['cobija/sells']!.push(sale(CEL, 'credito', at('2026-12-29', '20:59')))
      return g.call(tool, args)
    }
    const r = await readSales(live, 'cobija', '2026-12', '2026-12-29')
    expect(units(r.sales, '2026-12-29')['phone/credit']).toBe(2)
  })
  it('una lectura incompleta es una falla, no un número menor', async () => {
    const g = gate()
    const short: Call = async (tool, args) => {
      const r = await g.call(tool, args)
      return tool === 'bd_riber__contar' ? { ...r, text: JSON.stringify({ cantidad: 99 }) } : r
    }
    await expect(readSales(short, 'cobija', '2026-12', '2026-12-29')).rejects.toThrow()
  })
})

describe('087 · existencias', () => {
  it('prestados fuera de existencias y dentro de garantía', async () => {
    const r = await readStock(gate().call, 'cobija')
    expect(r.stock).toEqual({ phone: 7, phone_used: 1, major: 6, minor: 2, appliance_used: 2 })
    expect(r.warranty).toEqual({ phones: 2, appliances: 1 })
  })
  it('una página recortada o una cantidad rara es una falla', async () => {
    const many = world(); many['cobija/inventory'] = Array.from({ length: 201 }, () => item(CEL, { quantity: 1 }))
    await expect(readStock(gate(many).call, 'cobija')).rejects.toThrow()
    const odd = world(); odd['cobija/inventory'] = [item(CEL, { quantity: 1.5 })]
    await expect(readStock(gate(odd).call, 'cobija')).rejects.toThrow()
  })
})

describe('087 · una vuelta completa', () => {
  const run = async (over: Partial<Parameters<typeof syncAll>[0]> = {}, g = gate()) => {
    const saved: Row[] = [], kardex: Row[] = []
    const r = await syncAll({ now: new Date('2026-12-29T21:00:00-04:00'), today: '2026-12-29', lastDay: '2027-01-14', branches: ['cobija', 'reyes'], closed: [], call: g.call,
      kardex: async () => [], save: async (p) => { saved.push(p as Row) }, saveKardex: async (p) => { kardex.push(p as Row) }, ...over })
    return { r, saved, kardex, g }
  }
  it('lee el mes en curso, el anterior, julio y noviembre; un mes ya leído no se repite', async () => {
    const a = await run()
    expect(new Set(a.saved.flatMap((s) => s.months as string[]))).toEqual(new Set(['2026-07', '2026-11', '2026-12']))
    const b = await run({ closed: ['cobija:2026-07', 'cobija:2026-11', 'reyes:2026-07', 'reyes:2026-11'] })
    expect(new Set(b.saved.flatMap((s) => s.months as string[]))).toEqual(new Set(['2026-12']))
  })
  it('como máximo seis consultas a la vez', async () => {
    const { g } = await run({ branches: ['cobija', 'reyes', 'trinidad', 'guayara', 'sanborja'] })
    expect(g.m.max).toBeLessThanOrEqual(6)
  })
  it('si falla una sucursal, las demás se guardan y esa queda como fallida', async () => {
    const g = gate(); g.m.down.add('reyes/inventory')
    const { r, saved } = await run({}, g)
    expect(r).toEqual({ ok: ['cobija'], failed: ['reyes'], kardex: true })
    expect(saved.filter((s) => s.branch === 'reyes').map((s) => s.ok)).toEqual([false])
    expect(saved.some((s) => s.branch === 'cobija' && s.ok === true && s.read_at === '2026-12-30T01:00:00.000Z')).toBe(true)
  })
  it('si no se puede guardar, esa sucursal cuenta como fallida y sigue', async () => {
    const { r } = await run({ save: async (p) => { if ((p as Row).branch === 'cobija') throw Error('x') } })
    expect(r.failed).toEqual(['cobija'])
  })
  it('después del 14/01/2027 no lee nada', async () => {
    const { r, g } = await run({ today: '2027-01-15' })
    expect(g.m.calls).toHaveLength(0)
    expect(r).toEqual({ ok: [], failed: [], kardex: false })
  })
  it('si falla el kárdex, se guarda «no se pudo leer» para todas y no frena las ventas', async () => {
    const { r, kardex } = await run({ kardex: async () => { throw Error('secreto') } })
    expect(r).toEqual({ ok: ['cobija', 'reyes'], failed: [], kardex: false })
    expect((kardex[0]!.rows as Row[]).map((x) => x.status)).toEqual(['unreadable', 'unreadable'])
  })
  it('relee el kárdex de hoy y de los dos días anteriores: hay cierres después de las 23:55', async () => {
    const asked: string[] = []
    const { kardex, r } = await run({ today: '2027-01-01', kardex: async (day: string) => { asked.push(day); if (day === '2026-12-31') throw Error('x'); return [] } })
    expect([...asked].sort()).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'])
    expect(kardex.map((k) => k.day).sort()).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'])
    expect(kardex.filter((k) => (k.rows as Row[]).some((x) => x.status === 'unreadable')).map((k) => k.day)).toEqual(['2026-12-31'])
    expect(r.kardex).toBe(false)
  })
  it('si la Puerta y el kárdex se cuelgan, al vencer el plazo guarda la falla de todas y no consulta más', async () => {
    let calls = 0
    const hang = () => new Promise<never>(() => {})
    const branches = ['cobija', 'reyes', 'trinidad', 'guayara', 'sanborja']
    const { r, saved, kardex } = await run({ branches, budgetMs: 40, call: () => { calls++; return hang() }, kardex: hang })
    expect(r).toEqual({ ok: [], failed: branches, kardex: false })
    expect(saved.map((s) => [s.branch, s.ok]).sort()).toEqual([...branches].sort().map((b) => [b, false]))
    expect(kardex).toHaveLength(3)
    const made = calls; await new Promise((x) => setTimeout(x, 60))
    expect(calls).toBe(made); expect(saved).toHaveLength(5)
  }, 2000)
  it('lo que responde después del plazo no se guarda como bueno', async () => {
    const g = gate()
    const { saved } = await run({ budgetMs: 20, call: async (t, a) => { await new Promise((x) => setTimeout(x, 40)); return g.call(t, a) } }, g)
    await new Promise((x) => setTimeout(x, 100))
    expect(saved.map((s) => s.ok)).toEqual([false, false])
  })
})

const F = '2026-12-29', NEW = 'celulares nuevos'
const line = (movementType: string, quantity: number, more: Row = {}): Row => ({ brand: 'TECNO', model: 'SPARK 3', characteristics: '4 RAM-128 GB', quantity, movementType, warrantyQuantity: 0, loanQuantity: 0,
  cashPrice: 98765, provider: 'Proveedor Secreto', userCode: 'serie-secreta', ...more })
const report = (branch_id: string, more: Row = {}): Row => ({ branch_id, report_date: F, status: 'FINALIZED', deleted: false,
  history: [{ action: 'CREATED' }, { action: 'FINALIZED', timestamp: '2026-12-29 23:40:00', user: { name: 'Luz Prueba' } }],
  report_data: { [NEW]: [line('CONTEO INICIAL', 10), line('INGRESOS DE PROVEEDOR', 5), line('INGRESOS DE OTRA SUCURSAL', 2), line('SALIDAS - SALIDAS', 4), line('SALIDAS - ENVIOS A OTRA SUCURSAL', 1),
    line('CONTEO FINAL', 9, { warrantyQuantity: 2, loanQuantity: 1 })] }, ...more })

describe('087 · kárdex', () => {
  it('cierre, cuentas por clase y cuadre', () => {
    const r = resolveKardex('cobija', [report('cobija')])
    expect(r).toMatchObject({ branch: 'cobija', status: 'closed', closed_by: 'Luz Prueba', closed_at: '2026-12-30T03:40:00.000Z', reopens: 0, mismatches: 0 })
    expect(r.classes!.phone).toEqual({ initial: 10, supplier: 5, collections: 0, other_branch: 2, sent: 1, adjusted: 0, sold: 4, warranty: 2, loaned: 1, final: 9 })
    expect(r.items).toEqual([expect.objectContaining({ class: 'phone', name: 'TECNO SPARK 3 4 RAM-128 GB', final: 9, balanced: true })])
    expect(JSON.stringify(r)).not.toMatch(/98765|secret/i)
  })
  it('dos errores que se compensan se notan igual', () => {
    const r = resolveKardex('cobija', [report('cobija', { report_data: { [NEW]: [line('CONTEO INICIAL', 1, { model: 'A' }), line('CONTEO FINAL', 1, { model: 'B' })] } })])
    expect(r.mismatches).toBe(2)
  })
  it('un equipo escrito distinto es el mismo, y un modelo puede ser número', () => {
    const r = resolveKardex('cobija', [report('cobija', { report_data: { [NEW]: [line('CONTEO INICIAL', 4), line('SALIDAS - SALIDAS', 1, { brand: 'Tecno', model: 'Spark-3', characteristics: '4-128' }), line('CONTEO FINAL', 3),
      line('CONTEO INICIAL', 2, { model: 15 }), line('CONTEO FINAL', 2, { model: '15' }), line('CONTEO INICIAL', 0, { model: 'VACIO' })] } })])
    expect(r.items!.map((i) => [i.name, i.final, i.balanced]).sort()).toEqual([['TECNO 15 4 RAM-128 GB', 2, true], ['TECNO SPARK 3 4 RAM-128 GB', 3, true]])
  })
  it('borrador, pide reabrir, falta, borrado y lo que no se entiende', () => {
    const status = (rows: Row[]) => resolveKardex('cobija', rows).status
    expect(status([report('cobija', { status: 'DRAFT' })])).toBe('draft')
    expect(status([report('cobija', { status: 'REQUEST_REOPEN' })])).toBe('reopen_requested')
    expect(status([])).toBe('missing')
    expect(status([report('cobija', { deleted: true })])).toBe('missing')
    expect(status([report('cobija'), report('cobija')])).toBe('unreadable')
    expect(status([report('cobija', { status: 'OTRO' })])).toBe('unreadable')
    expect(status([report('cobija', { report_data: { motos: [line('CONTEO INICIAL', 1)] } })])).toBe('unreadable')
    expect(status([report('cobija', { report_data: { [NEW]: [line('MOVIMIENTO NUEVO', 1)] } })])).toBe('unreadable')
  })
  it('un solo pedido GET, sin precios; cualquier rareza se rechaza sin contar el motivo', async () => {
    const urls: URL[] = []
    const reply = (status: number, body: unknown) => (async (u: string | URL | Request, o?: RequestInit) => {
      urls.push(new URL(String(u))); expect(o?.method ?? 'GET').toBe('GET'); expect(o?.signal).toBeTruthy()
      return new Response(JSON.stringify(body), { status })
    }) as typeof fetch
    const conn = { url: 'https://base.inventada', key: 'llave-inventada' }
    const rows = await readKardex(reply(200, [report('cobija')]), conn, F, ['cobija', 'reyes'])
    expect(rows.map((r) => [r.branch, r.status])).toEqual([['cobija', 'closed'], ['reyes', 'missing']])
    expect(urls[0]!.pathname).toBe('/rest/v1/kardex_reports')
    expect(urls[0]!.searchParams.get('report_date')).toBe('eq.' + F)
    expect(urls[0]!.searchParams.get('select')).not.toMatch(/\*|price|provider/)
    for (const f of [reply(500, []), reply(401, { message: 'clave secreta' }), reply(200, { no: 'lista' }), reply(200, [report('otra')])]) {
      const e = await readKardex(f, conn, F, ['cobija']).catch((x: unknown) => x)
      expect(e).toBeInstanceOf(Error); expect(String(e)).not.toMatch(/secreta/)
    }
  })
  it('cero filas para todas: solo es «Falta» si la llave ve algún kárdex; si no, no se pudo leer', async () => {
    const conn = { url: 'https://base.inventada', key: 'llave-inventada' }
    const reply = (any: Row[]) => (async (u: string | URL | Request) => new Response(JSON.stringify(new URL(String(u)).searchParams.has('report_date') ? [] : any), { status: 200 })) as typeof fetch
    expect((await readKardex(reply([{ branch_id: 'cobija' }]), conn, F, ['cobija', 'reyes'])).map((r) => r.status)).toEqual(['missing', 'missing'])
    await expect(readKardex(reply([]), conn, F, ['cobija', 'reyes'])).rejects.toThrow()
  })
})
