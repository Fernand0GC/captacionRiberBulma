import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))
import { reviewInbox, reviewSign, reviewSummary, REVIEW_CHANGED } from '@/features/organization/reviewApi'
import { alertLink } from '@/features/alerts/summary'

beforeEach(() => rpc.mockReset())

describe('contrato de revisión en la app', () => {
  it('pide 1200 ids en tres tandas paralelas de 500, 500 y 200 y junta sus resultados', async () => {
    const ids = Array.from({ length: 1200 }, (_, i) => `a${i}`)
    const summaries = ids.map((id) => ({
      id, version: 0, observations: 0, signers: 0,
      my_version: null, can_sign: true, can_reply: false,
    }))
    rpc.mockResolvedValueOnce({ data: summaries.slice(0, 500), error: null })
      .mockResolvedValueOnce({ data: summaries.slice(500, 1000), error: null })
      .mockResolvedValueOnce({ data: summaries.slice(1000), error: null })

    const result = reviewSummary(ids)

    expect(rpc).toHaveBeenCalledTimes(3)
    expect(rpc).toHaveBeenNthCalledWith(1, 'org_review_summary', { p_ids: ids.slice(0, 500) })
    expect(rpc).toHaveBeenNthCalledWith(2, 'org_review_summary', { p_ids: ids.slice(500, 1000) })
    expect(rpc).toHaveBeenNthCalledWith(3, 'org_review_summary', { p_ids: ids.slice(1000) })
    await expect(result).resolves.toEqual(summaries)
  })

  it('rechaza un resumen incompleto antes de habilitar acciones con permisos desconocidos', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'a1', version: 0 }], error: null })
    await expect(reviewSummary(['a1'])).rejects.toThrow('No se pudo leer la revisión')
  })

  it('rechaza avisos que no contienen el texto requerido', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'r1', kind: 'observation', text: null }], error: null })
    await expect(reviewInbox()).rejects.toThrow('No se pudo leer la revisión')
  })

  it.each([
    ['review_changed', null, REVIEW_CHANGED],
    ['invalid_input', 'text', 'Escribe hasta 300 caracteres.'],
    ['forbidden', null, 'No tienes permiso para esta acción.'],
    ['not_found', null, 'No se encontró el registro.'],
  ])('traduce %s sin perder el mensaje de recuperación', async (message, details, expected) => {
    rpc.mockResolvedValue({ data: null, error: { message, details } })
    await expect(reviewSign('a1', 2, 'request')).rejects.toThrow(expected)
  })

  it('conserva el día y la asignación al navegar desde un aviso', () => {
    expect(alertLink('/planificacion?dia=2026-12-06&revision=a1')).toEqual({
      to: '/planificacion', search: { dia: '2026-12-06', revision: 'a1' },
    })
  })
})
