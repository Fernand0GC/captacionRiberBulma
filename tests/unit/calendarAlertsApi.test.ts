import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Profile } from '@/features/auth/types'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))
import { loadAppAlertData, loadAppAlerts } from '@/features/alerts/api'

const profile: Profile = {
  id: 'assistant', username: 'aux', full_name: 'Auxiliar', role: 'field_assistant',
  branch_id: 5, active: true, contract_type: 'permanent', deactivated_at: null,
}
const now = new Date('2026-12-03T02:30:00Z')

beforeEach(() => {
  rpc.mockReset()
  rpc.mockImplementation(async (name: string) => ({
    data: name === 'org_calendar' ? { today: '2026-12-02', rows: [] }
      : name === 'data_quality_alerts' ? [] : null,
    error: null,
  }))
})

describe('carga de alertas del calendario por rol', () => {
  it('el auxiliar solo consulta calendario y usa la fecha de La Paz', async () => {
    expect(await loadAppAlerts(profile, now)).toEqual([])
    expect(rpc.mock.calls).toEqual([
      ['org_calendar', { p_from: '2026-12-02', p_to: '2026-12-02', p_branch: null }],
    ])
  })

  it('consulta cada sucursal del jefe sin perder calidad y rendimiento', async () => {
    await loadAppAlerts({ ...profile, role: 'sales_lead', branch_ids: [5, 7] }, now)
    expect(rpc).toHaveBeenCalledTimes(6)
    for (const branch of [5, 7]) {
      for (const name of ['org_calendar', 'data_quality_alerts', 'channel_performance']) {
        expect(rpc).toHaveBeenCalledWith(name, expect.objectContaining({ p_branch: branch }))
      }
    }
  })

  it('si falla el calendario, quedan las alertas de calidad de las jefaturas', async () => {
    rpc.mockImplementation(async (name: string) => ({
      data: name === 'data_quality_alerts' ? [{
        branch_id: 5, branch_name: 'Verdolago', manual_sales: 10, marked_sales: 0,
        tasks_with_goal: 0, tasks_with_result: 0, without_task: [],
      }] : null,
      error: name === 'org_calendar' ? { message: 'function not found' } : null,
    }))

    const data = await loadAppAlertData({ ...profile, role: 'branch_manager' }, now)

    expect(data.rows).toEqual([])
    expect(data.alerts).toEqual([expect.objectContaining({
      kind: 'unmarked_sales', severity: 'high', branch: 'Verdolago', url: '/panel',
    })])
    expect(rpc).toHaveBeenCalledTimes(3)
  })

  it('el auxiliar sigue recibiendo el error del calendario', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'forbidden' } })

    await expect(loadAppAlerts(profile, now)).rejects.toMatchObject({ code: 'forbidden' })
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('consulta las tres fuentes sin esperar la respuesta del calendario', async () => {
    let finishCalendar!: (value: { data: { rows: [] }; error: null }) => void
    rpc.mockImplementationOnce(() => new Promise((resolve) => { finishCalendar = resolve }))

    const loading = loadAppAlertData({ ...profile, role: 'branch_manager' }, now)
    const callsBeforeCalendar = rpc.mock.calls.map(([name]) => name)
    finishCalendar({ data: { rows: [] }, error: null })
    await loading

    expect(callsBeforeCalendar).toEqual(['org_calendar', 'data_quality_alerts', 'channel_performance'])
  })
})
