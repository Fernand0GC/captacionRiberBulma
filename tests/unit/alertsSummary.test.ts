import { describe, expect, it } from 'vitest'
import { collectAlerts, pushSummary, unseenCount, type AppAlert } from '@/features/alerts/summary'
import type { QualityRow } from '@/features/dashboard/qualityAlerts'
import type { PerfRow } from '@/features/performance/logic'

// Spec 044, RF-07: alertas de la campanita, de la barra del portal y del resumen de las 8:00.
const q = (over: Partial<QualityRow> = {}): QualityRow => ({
  branch_id: 5,
  branch_name: 'VERDOLAGO',
  manual_sales: 0,
  marked_sales: 0,
  tasks_with_goal: 0,
  tasks_with_result: 0,
  without_task: [],
  ...over,
})
const p = (over: Partial<PerfRow> = {}): PerfRow => ({
  branch_id: 5,
  branch_name: 'VERDOLAGO',
  strategy: 'Calle',
  channel_id: 1,
  channel: 'Volantes',
  subchannel_id: null,
  subchannel: null,
  tasks: 10,
  person_shifts: 4,
  goal: null,
  result: null,
  captures: 40,
  sales: 6,
  maturing: 5,
  median_days_to_sale: 4,
  last_used: '2026-12-11',
  uses_recent: 5,
  uses_previous: 5,
  ...over,
})
const today = '2026-12-20'
const quality = [q({ manual_sales: 60, marked_sales: 4, without_task: [{ profile_id: 'x', name: 'Nataly', captures: 15 }] })]
const perf = (mature: boolean) => ({ rows: [p()], mature_from: '2026-12-15', mature })

describe('collectAlerts', () => {
  it('calidad siempre; rendimiento solo con datos maduros', () => {
    expect(collectAlerts(quality, perf(false), today).map((a) => a.kind)).toEqual(['unmarked_sales', 'no_task'])
    expect(collectAlerts(quality, perf(true), today).map((a) => a.kind)).toEqual(['unmarked_sales', 'abandoned_winner', 'no_task'])
  })
  it('url, sucursal y clave estable (no cambia con los números del texto)', () => {
    const a = collectAlerts(quality, perf(true), today)
    expect(a.find((x) => x.kind === 'abandoned_winner')).toMatchObject({ url: '/rendimiento', branch: 'VERDOLAGO', key: 'abandoned_winner:VERDOLAGO:Volantes' })
    expect(a.find((x) => x.kind === 'no_task')).toMatchObject({ url: '/panel', key: 'no_task:VERDOLAGO:Nataly' })
    const later = collectAlerts(quality, { ...perf(true), rows: [p({ last_used: '2026-12-01', sales: 9 })] }, today)
    expect(later.find((x) => x.kind === 'abandoned_winner')?.key).toBe('abandoned_winner:VERDOLAGO:Volantes')
  })
  it('sin rendimiento (supervisor sin calidad o error): no se cae', () => {
    expect(collectAlerts([], null, today)).toEqual([])
  })
})

describe('unseenCount', () => {
  const alerts: AppAlert[] = [
    { key: 'a', kind: 'unmarked_sales', severity: 'high', text: 'x', url: '/panel', branch: 'VERDOLAGO' },
    { key: 'b', kind: 'no_task', severity: 'medium', text: 'y', url: '/panel', branch: 'VERDOLAGO' },
    { key: 'c', kind: 'pace', severity: 'info', text: 'z', url: '/rendimiento', branch: 'VERDOLAGO' },
  ]
  it('cuenta rojas y naranjas no vistas; las azules no suman', () => {
    expect(unseenCount(alerts, [])).toBe(2)
    expect(unseenCount(alerts, ['a'])).toBe(1)
    expect(unseenCount(alerts, ['a', 'b'])).toBe(0)
  })
})

describe('pushSummary (H4.1)', () => {
  const al = (severity: 'high' | 'medium' | 'info', branch = 'VERDOLAGO'): AppAlert => ({ key: Math.random().toString(), kind: 'k', severity, text: 't', url: '/panel', branch })
  it('una sucursal: rojas y naranjas en singular y plural', () => {
    expect(pushSummary([al('high'), al('medium'), al('medium')])).toEqual({ title: 'Captación', body: 'VERDOLAGO: 1 alerta roja y 2 naranjas. Clic para ver.', url: '/panel' })
    expect(pushSummary([al('high'), al('high'), al('medium')])?.body).toBe('VERDOLAGO: 2 alertas rojas y 1 naranja. Clic para ver.')
    expect(pushSummary([al('high')])?.body).toBe('VERDOLAGO: 1 alerta roja. Clic para ver.')
  })
  it('solo naranjas', () => {
    expect(pushSummary([al('medium'), al('medium')])?.body).toBe('VERDOLAGO: 2 alertas naranjas. Clic para ver.')
    expect(pushSummary([al('medium')])?.body).toBe('VERDOLAGO: 1 alerta naranja. Clic para ver.')
  })
  it('varias sucursales', () => {
    expect(pushSummary([al('high', 'VERDOLAGO'), al('high', 'TRINIDAD'), al('medium', 'TRINIDAD')])?.body).toBe(
      'Tus sucursales: 2 alertas rojas y 1 naranja. Clic para ver.',
    )
  })
  it('solo azules o nada: no se envía', () => {
    expect(pushSummary([al('info')])).toBeNull()
    expect(pushSummary([])).toBeNull()
  })
})

// Spec 044, corrección C3 (QA de punta a punta): Google puede responder 404 a una suscripción recién creada; solo se
// borra con 410 (dada de baja) o con 404 si la suscripción tiene más de 24 horas.
import { shouldRemoveSubscription } from '@/features/alerts/summary'
describe('shouldRemoveSubscription', () => {
  const now = new Date('2026-12-02T12:00:00Z')
  it('410 siempre se borra', () => {
    expect(shouldRemoveSubscription(410, '2026-12-02T11:59:00Z', now)).toBe(true)
  })
  it('404 solo si tiene más de 24 horas', () => {
    expect(shouldRemoveSubscription(404, '2026-12-02T11:00:00Z', now)).toBe(false)
    expect(shouldRemoveSubscription(404, '2026-11-30T12:00:00Z', now)).toBe(true)
  })
  it('otros códigos no se borran', () => {
    expect(shouldRemoveSubscription(500, '2026-11-01T00:00:00Z', now)).toBe(false)
    expect(shouldRemoveSubscription(201, '2026-11-01T00:00:00Z', now)).toBe(false)
  })
  it('404 conserva hasta las 24 horas exactas y borra después', () => {
    expect(shouldRemoveSubscription(404, '2026-12-01T12:00:00Z', now)).toBe(false)
    expect(shouldRemoveSubscription(404, '2026-12-01T11:59:59.999Z', now)).toBe(true)
  })
  it('404 conserva fechas inválidas o futuras', () => {
    expect(shouldRemoveSubscription(404, 'invalid', now)).toBe(false)
    expect(shouldRemoveSubscription(404, '2026-12-03T12:00:00Z', now)).toBe(false)
  })
})

// Spec 046, RF-06 / H4: el resumen de las 8:00 suma las actividades de calle de hoy. Sin `calle` (o con 0) es igual
// que en la 044: las pruebas de arriba no cambian.
describe('pushSummary con actividades de calle (spec 046, H4)', () => {
  const al = (severity: 'high' | 'medium' | 'info', branch = 'VERDOLAGO'): AppAlert => ({ key: Math.random().toString(), kind: 'k', severity, text: 't', url: '/panel', branch })
  it('alertas y calle: va al Panel', () => {
    expect(pushSummary([al('high'), al('high')], { count: 5, branch: 'VERDOLAGO' })).toEqual({
      title: 'Captación',
      body: 'VERDOLAGO: 2 alertas rojas. Hoy, 5 actividades de calle. Clic para ver.',
      url: '/panel',
    })
  })
  it('solo calle: va al Calendario, en singular y plural', () => {
    expect(pushSummary([], { count: 5, branch: 'VERDOLAGO' })).toEqual({
      title: 'Captación',
      body: 'VERDOLAGO: hoy, 5 actividades de calle. Clic para ver.',
      url: '/calendario',
    })
    expect(pushSummary([al('info')], { count: 1, branch: 'Tus sucursales' })?.body).toBe(
      'Tus sucursales: hoy, 1 actividad de calle. Clic para ver.',
    )
  })
  it('sin alertas y sin calle: no se envía', () => {
    expect(pushSummary([], { count: 0, branch: 'VERDOLAGO' })).toBeNull()
  })
  it('la alerta de calendario admite la ruta /calendario', () => {
    const a: AppAlert = { key: 'calendar:a:soon', kind: 'calendar_soon', severity: 'medium', text: 't', url: '/calendario', branch: 'VERDOLAGO' }
    expect(pushSummary([a])?.url).toBe('/panel')
  })
})
