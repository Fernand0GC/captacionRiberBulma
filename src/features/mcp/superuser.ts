import { isRecord } from '@/features/jarvis/mcp'
import { AppError } from '@/lib/errors'

const fnPattern = '^[a-z0-9_]+$'
const codePattern = '^cap-[a-z2-7]{10}$'
const callSchema = {
  type: 'object',
  properties: {
    fn: { type: 'string', pattern: fnPattern, description: 'Nombre exacto del catálogo.' },
    args: { type: 'object', description: 'Parámetros de la función por nombre.' },
  },
  required: ['fn'],
  additionalProperties: false,
}

export const SUPERUSER_TOOLS = [
  {
    name: 'catalog',
    description: 'Lista las funciones disponibles y sus parámetros. Filtra por área o busca en el nombre y el resumen.',
    inputSchema: {
      type: 'object', properties: { area: { type: 'string' }, search: { type: 'string' } }, additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'read',
    description: 'Consulta una función de lectura del catálogo con los permisos del dueño de la llave.',
    inputSchema: callSchema,
    annotations: { readOnlyHint: true },
  },
  {
    name: 'prepare',
    description: 'Ensaya una escritura y la deshace. Muestra el ensayo al usuario y pide un sí explícito antes de usar confirm.',
    inputSchema: callSchema,
    annotations: { readOnlyHint: true },
  },
  {
    name: 'confirm',
    description: 'Solo tras un sí explícito, aplica el cambio ensayado con el código de un solo uso que vence en 10 minutos.',
    inputSchema: {
      type: 'object', properties: { code: { type: 'string', pattern: codePattern } },
      required: ['code'], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
] as const

export const SUPERUSER_ERRORS = {
  not_enabled: 'Función no habilitada.',
  use_prepare: 'Es una escritura: usa prepare.',
  invalid_code: 'Código inválido o vencido.',
  ambiguous_call: 'Llamada ambigua: indica todos los parámetros.',
  unknown_param: 'Parámetro desconocido',
}

export function superuserMessage(code: string): string | null {
  if (code.startsWith('unknown_param:')) return SUPERUSER_ERRORS.unknown_param + ': ' + code.slice(14) + '.'
  return Object.hasOwn(SUPERUSER_ERRORS, code) ? SUPERUSER_ERRORS[code as keyof typeof SUPERUSER_ERRORS] : null
}

export function newConfirmCode(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567'
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  return 'cap-' + Array.from(bytes, byte => alphabet[byte & 31]).join('')
}

export function isConfirmCode(text: unknown): text is string {
  return typeof text === 'string' && new RegExp(codePattern).test(text)
}

function filterText(value: unknown) {
  if (value === undefined) return null
  if (typeof value !== 'string') throw new AppError('invalid_input')
  return value.trim() || null
}

export function parseToolArgs(tool: typeof SUPERUSER_TOOLS[number], input: unknown = {}) {
  if (!isRecord(input) || Object.keys(input).some(key => !Object.hasOwn(tool.inputSchema.properties, key))) {
    throw new AppError('invalid_input')
  }
  if (tool.name === 'catalog') return { area: filterText(input.area), search: filterText(input.search) }
  if (tool.name === 'confirm') {
    if (!isConfirmCode(input.code)) throw new AppError('invalid_input', SUPERUSER_ERRORS.invalid_code)
    return { code: input.code }
  }
  const { fn, args = {} } = input
  if (typeof fn !== 'string' || !new RegExp(fnPattern).test(fn) || !isRecord(args)) throw new AppError('invalid_input')
  return { fn, args }
}
