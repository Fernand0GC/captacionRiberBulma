import { describe, expect, it } from 'vitest'
import { AppError } from '@/lib/errors'
import {
  MCP_MAX_TEXT,
  MCP_TOOLS,
  bearerToken,
  capText,
  digestToken,
  resolveDay,
  resolveMonth,
  resolveRange,
} from '@/features/jarvis/mcp'

// Spec 082 · Conector MCP de Captación para Agapito. Lógica pura que usa la Edge Function jarvis-mcp.
// 2026-12-19 03:30 UTC = 2026-12-18 23:30 en La Paz: «hoy» es el día de Bolivia, no el de UTC.
const NOW = new Date('2026-12-19T03:30:00Z')

describe('herramientas (RF-07, H7)', () => {
  it('publica exactamente las 9 herramientas de H1–H5', () => {
    expect(MCP_TOOLS.map((t) => t.name).sort()).toEqual(
      ['alerts', 'branches', 'daily_report', 'monthly_goals', 'quality_alerts', 'recontact_agenda', 'sales_by_channel',
        'sales_overview', 'strategies_day'].sort(),
    )
  })

  it('todas son de solo lectura (D1)', () => {
    for (const t of MCP_TOOLS) expect(t.annotations).toEqual({ readOnlyHint: true })
  })

  it('cada una trae descripción en español y esquema de entrada de objeto (D8)', () => {
    for (const t of MCP_TOOLS) {
      expect(t.description.length).toBeGreaterThan(30)
      expect(t.description).toMatch(/[áéíóúñ]|ventas|sucursal|meta|alerta/i)
      expect(t.inputSchema.type).toBe('object')
    }
  })

  it('las fechas se piden como AAAA-MM-DD y la sucursal como número', () => {
    const channel = MCP_TOOLS.find((t) => t.name === 'sales_by_channel')
    expect(channel?.inputSchema.properties).toMatchObject({
      from: { type: 'string' },
      to: { type: 'string' },
      branch_id: { type: 'integer' },
    })
  })
})

describe('fechas en hora de Bolivia (D6)', () => {
  it('sin fecha, hoy es el día de La Paz', () => {
    expect(resolveDay(undefined, NOW)).toBe('2026-12-18')
  })

  it('respeta una fecha válida', () => {
    expect(resolveDay('2026-12-01', NOW)).toBe('2026-12-01')
  })

  it('rechaza una fecha mal escrita', () => {
    expect(() => resolveDay('18/12/2026', NOW)).toThrow(AppError)
    expect(() => resolveDay('2026-02-30', NOW)).toThrow(AppError)
  })

  it('sin mes, es el mes calendario de La Paz (primer día)', () => {
    expect(resolveMonth(undefined, NOW)).toBe('2026-12-01')
    expect(resolveMonth(undefined, new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-01')
  })

  it('acepta el mes como AAAA-MM o como fecha', () => {
    expect(resolveMonth('2026-11', NOW)).toBe('2026-11-01')
    expect(resolveMonth('2026-11-20', NOW)).toBe('2026-11-01')
  })
})

describe('rangos (H1.3)', () => {
  it('sin rango, es solo hoy', () => {
    expect(resolveRange(undefined, undefined, NOW)).toEqual({ from: '2026-12-18', to: '2026-12-18' })
  })

  it('con solo «desde», llega hasta hoy', () => {
    expect(resolveRange('2026-12-01', undefined, NOW)).toEqual({ from: '2026-12-01', to: '2026-12-18' })
  })

  it('desde posterior a hasta → invalid_input «Rango de fechas inválido»', () => {
    try {
      resolveRange('2026-12-10', '2026-12-01', NOW)
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(AppError)
      expect((e as AppError).code).toBe('invalid_input')
      expect((e as AppError).message).toBe('Rango de fechas inválido')
    }
  })

  it('93 días se aceptan; 94 no', () => {
    expect(resolveRange('2026-09-17', '2026-12-18', NOW)).toEqual({ from: '2026-09-17', to: '2026-12-18' })
    expect(() => resolveRange('2026-09-16', '2026-12-18', NOW)).toThrow('Rango de fechas inválido')
  })
})

describe('recorte de respuestas (H7.3)', () => {
  it('una respuesta corta va entera como JSON', () => {
    expect(JSON.parse(capText({ total: 3 }))).toEqual({ total: 3 })
  })

  it('una respuesta larga se recorta a 50.000 caracteres con la marca truncated', () => {
    expect(MCP_MAX_TEXT).toBe(50000)
    const big = { rows: Array.from({ length: 5000 }, (_, i) => ({ i, name: `Sucursal número ${i}` })) }
    const text = capText(big)
    expect(text.length).toBeLessThanOrEqual(MCP_MAX_TEXT)
    expect(JSON.parse(text).truncated).toBe(true)
  })
})

describe('llave (RF-03, H6.1)', () => {
  it('lee la llave del encabezado Authorization: Bearer', () => {
    expect(bearerToken('Bearer cap_abc123')).toBe('cap_abc123')
    expect(bearerToken('bearer   cap_abc123  ')).toBe('cap_abc123')
  })

  it('sin encabezado o con otro esquema no hay llave', () => {
    expect(bearerToken(null)).toBeNull()
    expect(bearerToken('Basic abc')).toBeNull()
    expect(bearerToken('Bearer ')).toBeNull()
  })

  it('el resumen es sha256 en hexadecimal (nunca se guarda la llave)', async () => {
    expect(await digestToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
