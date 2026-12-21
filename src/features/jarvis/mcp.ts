import { laPazDate } from '@/lib/dates'
import { AppError } from '@/lib/errors'

const date = { type: 'string', format: 'date', description: 'AAAA-MM-DD, por defecto hoy en Bolivia.' }
const branch = { branch_id: { type: 'integer', minimum: 1, maximum: 32767, description: 'Id de sucursal. Omite para todas.' } }
const range = { from: date, to: date, ...branch }

function tool<Name extends string>(name: Name, description: string, properties: Record<string, object>) {
  return {
    name, description,
    inputSchema: { type: 'object', properties, additionalProperties: false },
    annotations: { readOnlyHint: true },
  }
}

export const MCP_TOOLS = [
  tool('branches', 'Devuelve nombres e identificadores de sucursales activas para buscar una sucursal por nombre.', {}),
  tool('sales_overview', 'Consulta las ventas oficiales del día por sucursal para comparar metas y avance.', { day: date }),
  tool('sales_by_channel', 'Desglosa ventas por medio para comparar canales en un período de hasta 93 días.', range),
  tool('monthly_goals', 'Consulta metas y avance por sucursal para evaluar el mes actual o el indicado.', {
    month: { type: 'string', description: 'AAAA-MM o AAAA-MM-DD. Por defecto el mes actual en Bolivia.' }, ...branch,
  }),
  tool('strategies_day', 'Consulta tareas realizadas y totales, captaciones y ventas para evaluar las estrategias del día.', { day: date, ...branch }),
  tool('daily_report', 'Resume registros nuevos, base del promedio semanal y seguimientos para revisar la actividad del día.', { day: date, ...branch }),
  tool('recontact_agenda', 'Consulta la carga del día por persona y sucursal para revisar recontactos previstos, resueltos, pendientes y atrasados.', branch),
  tool('quality_alerts', 'Devuelve indicadores de calidad por sucursal para investigar faltantes en hasta 93 días.', range),
  tool('alerts', 'Consulta las alertas actuales de calidad y rendimiento para priorizar problemas por sucursal.', branch),
]

export function resolveDay(value: unknown, now = new Date()): string {
  if (value === undefined) return laPazDate(now)
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000') ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    throw new AppError('invalid_input', 'Fecha inválida. Usa AAAA-MM-DD.')
  }
  return value
}

export function resolveMonth(value: unknown, now = new Date()): string {
  const day = typeof value === 'string' && /^\d{4}-\d{2}$/.test(value) ? value + '-01' : value
  return resolveDay(day, now).slice(0, 7) + '-01'
}

export function resolveRange(start: unknown, end: unknown, now = new Date()) {
  const from = resolveDay(start, now)
  const to = resolveDay(end, now)
  if (from > to || Date.parse(to) - Date.parse(from) >= 93 * 86_400_000) {
    throw new AppError('invalid_input', 'Rango de fechas inválido')
  }
  return { from, to }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function resolveArgs(tool: typeof MCP_TOOLS[number], args: unknown = {}, now = new Date()) {
  if (!isRecord(args) || Object.keys(args).some(key => !Object.hasOwn(tool.inputSchema.properties, key))) {
    throw new AppError('invalid_input', 'Argumentos inválidos para esta herramienta.')
  }
  const id = args.branch_id
  if (id !== undefined && (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 32767)) {
    throw new AppError('invalid_input', 'Identificador de sucursal inválido.')
  }
  return {
    branch: id ?? null,
    day: resolveDay(args.day, now),
    month: resolveMonth(args.month, now),
    ...resolveRange(args.from, args.to, now),
  }
}

export const MCP_MAX_TEXT = 50000

export function capText(value: unknown): string {
  const text = JSON.stringify(value)
  if (text.length <= MCP_MAX_TEXT) return text
  // Measure after escaping the preview so the envelope always fits.
  const preview = (length: number) => JSON.stringify({ truncated: true, preview: text.slice(0, length) })
  let low = 0
  let high = MCP_MAX_TEXT
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    if (preview(mid).length <= MCP_MAX_TEXT) low = mid
    else high = mid
  }
  return preview(low)
}

export function bearerToken(header: string | null): string | null {
  return header?.match(/^Bearer\s+(\S+)\s*$/i)?.[1] ?? null
}

export async function digestToken(token: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}
