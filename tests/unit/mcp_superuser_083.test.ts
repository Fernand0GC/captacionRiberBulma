import { describe, expect, it } from 'vitest'
import { AppError } from '@/lib/errors'
import {
  SUPERUSER_ERRORS,
  SUPERUSER_TOOLS,
  isConfirmCode,
  newConfirmCode,
  parseToolArgs,
  superuserMessage,
} from '@/features/mcp/superuser'

// Spec 083 · MCP de superusuario de Captación. Lógica pura que usa la Edge Function superuser-mcp.

const tool = (name: string) => {
  const t = SUPERUSER_TOOLS.find((x) => x.name === name)
  if (!t) throw new Error(`falta ${name}`)
  return t
}

describe('herramientas (D1, H5)', () => {
  it('publica exactamente catalog, read, prepare y confirm', () => {
    expect(SUPERUSER_TOOLS.map((t) => t.name).sort()).toEqual(['catalog', 'confirm', 'prepare', 'read'])
  })

  it('solo confirm cambia datos', () => {
    expect(tool('catalog').annotations).toEqual({ readOnlyHint: true })
    expect(tool('read').annotations).toEqual({ readOnlyHint: true })
    expect(tool('prepare').annotations).toEqual({ readOnlyHint: true })
    expect(tool('confirm').annotations).toEqual({ readOnlyHint: false, destructiveHint: true })
  })

  it('cada una trae descripción en español y esquema de objeto (D9)', () => {
    for (const t of SUPERUSER_TOOLS) {
      expect(t.description.length).toBeGreaterThan(30)
      expect(t.inputSchema.type).toBe('object')
    }
  })

  it('prepare explica que hay que mostrar el ensayo y pedir un sí antes de confirm', () => {
    expect(tool('prepare').description).toMatch(/confirm/)
    expect(tool('confirm').description).toMatch(/sí/i)
  })
})

describe('parseToolArgs (RF-13)', () => {
  it('catalog acepta filtros opcionales', () => {
    expect(parseToolArgs(tool('catalog'), {})).toEqual({ area: null, search: null })
    expect(parseToolArgs(tool('catalog'), { area: 'metas', search: ' turno ' })).toEqual({ area: 'metas', search: 'turno' })
  })

  it('read y prepare piden fn y args de objeto (args vacío por defecto)', () => {
    expect(parseToolArgs(tool('read'), { fn: 'get_prospect', args: { p_id: 'x' } })).toEqual({ fn: 'get_prospect', args: { p_id: 'x' } })
    expect(parseToolArgs(tool('prepare'), { fn: 'duty_clear' })).toEqual({ fn: 'duty_clear', args: {} })
  })

  it('rechaza fn con caracteres fuera de [a-z0-9_] (no se arma SQL con texto libre)', () => {
    expect(() => parseToolArgs(tool('read'), { fn: 'get_prospect; drop table x' })).toThrow(AppError)
    expect(() => parseToolArgs(tool('read'), { fn: '' })).toThrow(AppError)
    expect(() => parseToolArgs(tool('read'), {})).toThrow(AppError)
  })

  it('rechaza args que no son objeto', () => {
    expect(() => parseToolArgs(tool('read'), { fn: 'get_prospect', args: [1] })).toThrow(AppError)
    expect(() => parseToolArgs(tool('read'), { fn: 'get_prospect', args: 'x' })).toThrow(AppError)
  })

  it('confirm pide un código con formato válido', () => {
    const code = newConfirmCode()
    expect(parseToolArgs(tool('confirm'), { code })).toEqual({ code })
    expect(() => parseToolArgs(tool('confirm'), { code: 'cualquier-cosa' })).toThrow(AppError)
  })
})

describe('código de confirmación (RF-12)', () => {
  it('es cap- y 10 caracteres base32 en minúsculas', () => {
    expect(newConfirmCode()).toMatch(/^cap-[a-z2-7]{10}$/)
  })

  it('no se repite', () => {
    const codes = new Set(Array.from({ length: 200 }, () => newConfirmCode()))
    expect(codes.size).toBe(200)
  })

  it('isConfirmCode valida el formato', () => {
    expect(isConfirmCode('cap-abcdefgh23')).toBe(true)
    expect(isConfirmCode('CAP-ABCDEFGH23')).toBe(false)
    expect(isConfirmCode('cap-abc')).toBe(false)
  })
})

describe('mensajes de error (H2.2, H3.4)', () => {
  it('traduce los códigos nuevos al español', () => {
    expect(superuserMessage('not_enabled')).toBe('Función no habilitada.')
    expect(superuserMessage('use_prepare')).toBe('Es una escritura: usa prepare.')
    expect(superuserMessage('invalid_code')).toBe('Código inválido o vencido.')
    expect(superuserMessage('ambiguous_call')).toBe('Llamada ambigua: indica todos los parámetros.')
  })

  it('unknown_param nombra el parámetro', () => {
    expect(superuserMessage('unknown_param:p_hack')).toBe('Parámetro desconocido: p_hack.')
  })

  it('devuelve null para lo que no es suyo (lo traduce toAppError)', () => {
    expect(superuserMessage('forbidden')).toBeNull()
    expect(Object.keys(SUPERUSER_ERRORS).sort()).toEqual(['ambiguous_call', 'invalid_code', 'not_enabled', 'unknown_param', 'use_prepare'])
  })
})
