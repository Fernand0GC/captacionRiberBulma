type Row = Record<string, unknown>
type Tool = 'bd_riber__consultar' | 'bd_riber__contar'
export type Call = (tool: Tool, args: Row, signal?: AbortSignal) => Promise<{ text: string; failed: boolean }>
type Class = 'phone' | 'phone_used' | 'major' | 'minor' | 'appliance_used'
const dayMs = 86400000
const iso = (ms: number) => new Date(ms).toISOString()
const label = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v).trim().replace(/\s+/g, ' ') : ''

function check(valid: unknown): asserts valid {
  if (!valid) throw Error('Lectura inválida')
}
function object(v: unknown): Row {
  check(v && typeof v === 'object' && !Array.isArray(v))
  return v as Row
}
function list(v: unknown): Row[] {
  check(Array.isArray(v))
  return v.map(object)
}
function quantity(v: unknown) {
  check(typeof v === 'number' && Number.isSafeInteger(v) && v >= 0)
  return v
}

export function classOf(category: unknown, type: unknown, used: boolean): Class {
  if (['CELULARES', 'TABLET'].includes(label(category).toUpperCase()) || label(type) === 'MOVILES Y TABLETS')
    return used ? 'phone_used' : 'phone'
  if (used) return 'appliance_used'
  return label(type) === 'ELECTRO MENOR' ? 'minor' : 'major'
}

async function query<T>(call: Call, tool: Tool, args: Row, parse: (data: Row) => T) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await call(tool, args)
      if (!response.failed) return parse(object(JSON.parse(response.text)))
    } catch { /* No propagar respuestas ni errores del origen. */ }
  }
  throw Error('No se pudo leer la Puerta')
}

async function page(call: Call, coleccion: string, args: Row) {
  return await query(call, 'bd_riber__consultar', { coleccion, limite: 200, ...args }, (data) => {
    const rows = list(data.filas)
    check(rows.length <= 200 && data.cantidad === rows.length && typeof data.recortado === 'boolean')
    const paths = new Set<string>()
    for (const { _ruta } of rows) {
      check(typeof _ruta === 'string' && _ruta.startsWith(coleccion + '/') && /^[^/]+$/.test(_ruta.slice(coleccion.length + 1)))
      paths.add(_ruta)
    }
    check(paths.size === rows.length)
    return { rows, more: data.recortado }
  })
}

type Sale = { day: string; class: Class; payment: 'credit' | 'cash'; units: number }
type Top = { month: string; class: Class; name: string; units: number }

export async function readSales(call: Call, branch: string, month: string, today: string) {
  const coleccion = 'branchOffices/' + branch + '/sells'
  const start = new Date(month + '-01T04:00:00Z')
  const next = new Date(start)
  next.setUTCMonth(next.getUTCMonth() + 1)
  const end = Math.min(+next, Date.parse(today + 'T04:00:00Z') + dayMs)
  const filters = (from: number) => [
    { campo: 'createdAt', tipo: 'fecha', op: '>=', valor: iso(from) },
    { campo: 'createdAt', tipo: 'fecha', op: '<', valor: iso(end) },
  ]
  const count = async () => await query(call, 'bd_riber__contar', { coleccion, filtros: filters(+start) }, d => quantity(d.cantidad))
  const before = await count()
  const seen = new Map<unknown, string>()
  const sales = new Map<string, Sale>()
  const top = new Map<string, Top>()
  let from = +start
  for (;;) {
    const { rows, more } = await page(call, coleccion, {
      campos: ['createdAt', 'sellType', 'cancel', 'deleted', 'isProductReturned',
        'originalProduct.category', 'originalProduct.typeCat', 'originalProduct.brand', 'originalProduct.model'],
      orden: [{ campo: 'createdAt', direccion: 'asc' }], filtros: filters(from),
    })
    let last = from
    for (const row of rows) {
      check(typeof row.createdAt === 'string')
      const at = Date.parse(row.createdAt)
      check(at >= last && at < end)
      last = at
      const product = row.originalProduct == null ? {} : object(row.originalProduct)
      const field = (key: string) => product[key] ?? row['originalProduct.' + key]
      const kind = classOf(field('category'), field('typeCat'), row.isProductReturned === true)
      const name = [label(field('brand')), label(field('model'))].join(' ').trim().toUpperCase()
      const signature = JSON.stringify([at, kind, name, row.sellType, row.cancel, row.deleted])
      if (seen.has(row._ruta)) {
        check(seen.get(row._ruta) === signature)
        continue
      }
      seen.set(row._ruta, signature)
      if (row.cancel === true || row.deleted === true || (row.sellType !== 'credito' && row.sellType !== 'contado')) continue
      const payment = row.sellType === 'credito' ? 'credit' : 'cash'
      const day = iso(at - 4 * 3600000).slice(0, 10)
      const key = day + kind + payment
      const sale = sales.get(key) ?? { day, class: kind, payment, units: 0 }
      sale.units++
      sales.set(key, sale)
      if (name) {
        const id = kind + ':' + name
        const item = top.get(id) ?? { month, class: kind, name, units: 0 }
        item.units++
        top.set(id, item)
      }
    }
    if (!more) break
    // Repetir el instante de corte. Si toda la página empata, no es posible avanzar.
    check(last > from)
    from = last
  }
  const after = await count()
  check(seen.size >= Math.min(before, after) && seen.size <= Math.max(before, after))
  return { sales: [...sales.values()], top: [...top.values()] }
}

export async function readStock(call: Call, branch: string) {
  async function equipment(collection: string, campo: string, valor: unknown, ...extra: string[]) {
    const result = await page(call, 'branchOffices/' + branch + '/' + collection, {
      campos: ['category', 'typeCat', ...extra], filtros: [{ campo, op: campo === 'quantity' ? '>' : '==', valor }],
    })
    check(!result.more)
    return result.rows
  }
  const [inventory, returned, loaned, ...open] = await Promise.all([
    equipment('inventory', 'quantity', 0, 'quantity'), equipment('returned', 'available', true, 'isLoaned'),
    equipment('returned', 'isLoaned', true),
    ...['garantia', 'en_tienda', 'enviado'].map(status => equipment('guarantee', 'warrantyStatus', status)),
  ])
  const stock = { phone: 0, phone_used: 0, major: 0, minor: 0, appliance_used: 0 }
  const warranty = { phones: 0, appliances: 0 }
  for (const row of inventory) stock[classOf(row.category, row.typeCat, false)] += quantity(row.quantity)
  for (const row of returned) if (row.isLoaned !== true) stock[classOf(row.category, row.typeCat, true)]++
  for (const row of [...loaned, ...open.flat()]) warranty[classOf(row.category, row.typeCat, false) === 'phone' ? 'phones' : 'appliances']++
  return { stock, warranty }
}

const groups = {
  'celulares nuevos': 'phone', 'celulares seminuevo': 'phone_used',
  'electrodomesticos nuevos mayor': 'major', 'electrodomesticos nuevos menor': 'minor',
  'electrodomesticos semi nuevos': 'appliance_used',
} as const
const movements = {
  'CONTEO INICIAL': 'initial', 'INGRESOS DE PROVEEDOR': 'supplier', 'INGRESO DE COBROS': 'collections',
  'INGRESOS DE OTRA SUCURSAL': 'other_branch', 'SALIDAS - SALIDAS': 'sold',
  'SALIDAS - ENVIOS A OTRA SUCURSAL': 'sent', 'SALIDAS - AJUSTE': 'adjusted', 'CONTEO FINAL': 'final',
} as const
const statuses = { FINALIZED: 'closed', DRAFT: 'draft', REQUEST_REOPEN: 'reopen_requested' } as const
function lookup<T extends object>(map: T, key: unknown) {
  check(typeof key === 'string' && Object.hasOwn(map, key))
  return map[key as keyof T]
}
const empty = () => ({ initial: 0, supplier: 0, collections: 0, other_branch: 0, sold: 0, sent: 0, adjusted: 0, final: 0, warranty: 0, loaned: 0 })
type Counts = ReturnType<typeof empty>
type Item = Counts & { class: Class; name: string; balanced: boolean }
type Kardex = {
  branch: string; status: typeof statuses[keyof typeof statuses] | 'missing' | 'unreadable'
  closed_by: string | null; closed_at: string | null; reopens: number; mismatches: number
  classes: Record<Class, Counts> | null; items: Item[]
}
function unavailable(branch: string): Kardex {
  return { branch, status: 'unreadable', closed_by: null, closed_at: null, reopens: 0, mismatches: 0, classes: null, items: [] }
}

export function resolveKardex(branch: string, rows: Row[]): Kardex {
  const active = rows.filter(r => r.branch_id === branch && r.deleted !== true)
  if (!active.length) return { ...unavailable(branch), status: 'missing' }
  try {
    const row = active[0]
    check(active.length === 1 && row?.deleted === false)
    const status = lookup(statuses, row.status)
    const history = list(row.history)
    check(history.every(h => typeof h.action === 'string' && h.action.trim()))
    const reopens = history.filter(h => h.action === 'REOPEN' || h.action === 'REOPEN_APPROVED').length
    let closed_by = null, closed_at = null
    if (status === 'closed') {
      const event = history.reverse().find(h => h.action === 'FINALIZED')
      check(event && typeof event.timestamp === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(event.timestamp))
      const name = object(event.user).name
      check(typeof name === 'string' && name.trim())
      closed_by = name.trim()
      const local = event.timestamp.replace(' ', 'T')
      check(iso(Date.parse(local + 'Z')).slice(0, 19) === local)
      closed_at = iso(Date.parse(local + '-04:00'))
    }
    const classes = { phone: empty(), phone_used: empty(), major: empty(), minor: empty(), appliance_used: empty() }
    const items: Item[] = []
    for (const [group, lines] of Object.entries(object(row.report_data))) {
      const kind = lookup(groups, group)
      const byModel = new Map<string, Item>()
      for (const line of list(lines)) {
        const parts = [line.brand, line.model, line.characteristics]
        check(parts.every(p => typeof p === 'string' || typeof p === 'number') && label(line.brand) && label(line.model))
        const id = JSON.stringify(parts.map(p => label(p).toUpperCase().replace(/GB|RAM|[\s-]/g, '')))
        const item = byModel.get(id) ?? { class: kind, name: parts.map(label).join(' ').trim(), balanced: true, ...empty() }
        const field = lookup(movements, line.movementType)
        item[field] += quantity(line.quantity)
        if (field === 'final') {
          item.warranty += quantity(line.warrantyQuantity)
          item.loaned += quantity(line.loanQuantity)
        }
        byModel.set(id, item)
      }
      const fields = Object.keys(empty()) as (keyof Counts)[]
      for (const item of byModel.values()) {
        if (!fields.some(k => item[k])) continue
        item.balanced = item.initial + item.supplier + item.collections + item.other_branch
          - item.sold - item.sent - item.adjusted - item.warranty - item.loaned === item.final
        for (const field of fields) classes[kind][field] += item[field]
        items.push(item)
      }
    }
    return { branch, status, closed_by, closed_at, reopens, classes, items, mismatches: items.filter(i => !i.balanced).length }
  } catch { return unavailable(branch) }
}

export async function readKardex(request: typeof fetch, conn: { url: string; key: string }, day: string, branches: string[], signal?: AbortSignal) {
  if (!branches.length) return []
  try {
    check(branches.every(b => /^[a-zA-Z0-9_-]+$/.test(b)) && /^\d{4}-\d\d-\d\d$/.test(day))
    const url = new URL('/rest/v1/kardex_reports', conn.url)
    url.searchParams.set('select', 'branch_id,report_date,deleted,status,history,report_data')
    url.searchParams.set('report_date', 'eq.' + day)
    url.searchParams.set('branch_id', 'in.(' + branches.join(',') + ')')
    const timeout = AbortSignal.timeout(20000)
    const init: RequestInit = {
      method: 'GET', signal: signal ? AbortSignal.any([signal, timeout]) : timeout, redirect: 'error',
      headers: { apikey: conn.key, Authorization: 'Bearer ' + conn.key },
    }
    const response = await request(url, { ...init, headers: { ...init.headers, Prefer: 'count=exact' } })
    check(response.status === 200)
    const rows = list(await response.json())
    const range = response.headers.get('content-range')
    check(!range || Number(range.split('/')[1]) === rows.length)
    check(rows.every(r => r.report_date === day && typeof r.branch_id === 'string' && branches.includes(r.branch_id)))
    if (!rows.length) {
      // Una llave sin visibilidad también puede devolver una lista vacía con HTTP 200.
      signal?.throwIfAborted()
      const probe = new URL('/rest/v1/kardex_reports?select=branch_id&limit=1', conn.url)
      const visible = await request(probe, init)
      check(visible.status === 200)
      const sample = list(await visible.json())
      check(sample.length === 1 && label(sample[0]?.branch_id))
    }
    return branches.map(b => resolveKardex(b, rows))
  } catch { throw Error('No se pudo leer el kárdex') }
}

type Save = (p: Row, signal: AbortSignal) => Promise<void>
type Sync = {
  now: Date; today: string; lastDay: string; branches: string[]; closed: string[]; call: Call
  budgetMs?: number; kardex: (day: string, signal: AbortSignal) => Promise<Kardex[]>
  save: Save; saveKardex: Save
}

export async function syncAll(options: Sync) {
  const { today: day, branches, closed, now, save } = options
  const ok: string[] = [], failed: string[] = []
  if (day > options.lastDay) return { ok, failed, kardex: false }
  const read_at = now.toISOString()
  const month = day.slice(0, 7)
  const previous = iso(Date.parse(month + '-01') - dayMs).slice(0, 7)
  const periods = [...new Set([month, previous, '2026-07', '2026-11'])]
  const budget = options.budgetMs ?? 100000
  const deadline = performance.now() + budget
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), budget)
  const expired = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(Error('Plazo vencido')), { once: true })
  })
  // Una cola común para la Puerta, el kárdex y las escrituras.
  const outOfTime = () => controller.signal.aborted || performance.now() >= deadline
  const queue: (() => void)[] = []
  let slots = 6
  async function limit<T>(run: () => Promise<T>) {
    check(!outOfTime())
    if (slots) slots--
    else await new Promise<void>(resolve => queue.push(resolve))
    try {
      check(!outOfTime())
      return await Promise.race([run(), expired])
    } finally {
      const next = queue.shift()
      if (next) next()
      else slots++
    }
  }
  const call: Call = async (tool, args) => await limit(() => options.call(tool, args, controller.signal))
  // Si el plazo vence en la cola, guardar la falla por fuera. Nunca repetir una escritura iniciada.
  async function persist(write: Save, payload: Row | null, failure: Row) {
    let started = false
    try {
      await limit(() => {
        started = true
        return write(payload ?? failure, controller.signal)
      })
      return payload !== null
    } catch {
      if (!started) {
        // Solo las marcas de falla tienen cinco segundos de margen fuera de la cola.
        const signal = AbortSignal.timeout(5000)
        try { await write(failure, signal) }
        catch { return false }
      }
      return false
    }
  }
  async function syncKardex(day: string) {
    let rows: Kardex[] | null = null
    try { rows = await limit(() => options.kardex(day, controller.signal)) }
    catch { /* Guardar la falla de este día y continuar con los demás. */ }
    const saved = await persist(options.saveKardex, rows && { day, read_at, rows },
      { day, read_at, rows: branches.map(unavailable) })
    return saved && rows !== null && rows.every(r => r.status !== 'unreadable')
  }
  const kardex = Promise.all([0, 1, 2].map(offset => syncKardex(iso(Date.parse(day) - offset * dayMs).slice(0, 10))))
  const results = await Promise.all(branches.map(async branch => {
    const base = { branch, day, read_at }
    const months = periods.filter(m => m === month || (m < month && !closed.includes(branch + ':' + m)))
    let payload: Row | null = null
    try {
      const [stock, ...reports] = await Promise.all([readStock(call, branch), ...months.map(m => readSales(call, branch, m, day))])
      payload = { ...base, ok: true, months, ...stock, sales: reports.flatMap(r => r.sales), top: reports.flatMap(r => r.top) }
    } catch { /* Conservar la lectura anterior. */ }
    return await persist(save, payload, { ...base, ok: false })
  }))
  branches.forEach((branch, i) => (results[i] ? ok : failed).push(branch))
  const days = await kardex
  clearTimeout(timer)
  return { ok, failed, kardex: days.every(Boolean) }
}
