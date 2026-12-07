import { describe, expect, it } from 'vitest'
import {
  matchesReview,
  mySeenState,
  pendingForGroup,
  reviewAlerts,
  threadView,
  type InboxEntry,
  type ReviewEntry,
  type ReviewSummary,
} from '@/features/organization/review'

// Spec 049, RF-10: lógica pura de visto, observaciones y respuestas en la Planificación.
const summary = (over: Partial<ReviewSummary> = {}): ReviewSummary => ({
  id: 'a1',
  version: 2,
  observations: 0,
  signers: 0,
  my_version: null,
  can_sign: true,
  can_reply: false,
  ...over,
})

let seq = 0
const entry = (over: Partial<ReviewEntry> = {}): ReviewEntry => ({
  id: `r${++seq}`,
  kind: 'seen',
  author_id: 'enc',
  author_name: 'Encargado',
  created_at: '2026-12-07T13:00:00Z',
  version: 2,
  text: null,
  reply_to: null,
  ...over,
})

describe('mySeenState', () => {
  it('sin visto propio', () => {
    expect(mySeenState(summary())).toBe('none')
  })
  it('visto de la versión actual', () => {
    expect(mySeenState(summary({ my_version: 2 }))).toBe('current')
  })
  it('visto de una versión anterior (D5)', () => {
    expect(mySeenState(summary({ my_version: 1 }))).toBe('stale')
  })
})

describe('pendingForGroup (H2)', () => {
  it('devuelve las firmables sin visto vigente, en el orden de las filas', () => {
    const map = new Map<string, ReviewSummary>([
      ['a1', summary({ id: 'a1', my_version: 2 })],
      ['a2', summary({ id: 'a2', version: 0 })],
      ['a3', summary({ id: 'a3', version: 5, my_version: 4 })],
      ['a4', summary({ id: 'a4', can_sign: false })],
    ])
    expect(pendingForGroup([{ id: 'a3' }, { id: 'a1' }, { id: 'a2' }, { id: 'a4' }, { id: 'a9' }], map)).toEqual([
      { id: 'a3', version: 5 },
      { id: 'a2', version: 0 },
    ])
  })
  it('vacío cuando todo está visto', () => {
    const map = new Map([['a1', summary({ my_version: 2 })]])
    expect(pendingForGroup([{ id: 'a1' }], map)).toEqual([])
  })
})

describe('threadView (H5.2)', () => {
  it('un visto por persona, el más nuevo; la observación cuenta como visto (D4)', () => {
    const view = threadView(
      [
        entry({ author_id: 'enc', created_at: '2026-12-07T12:00:00Z', version: 1 }),
        entry({ author_id: 'sup', author_name: 'Supervisor', created_at: '2026-12-07T12:30:00Z', version: 1 }),
        entry({ author_id: 'enc', kind: 'observation', text: 'Falta foto', created_at: '2026-12-07T13:00:00Z', version: 2 }),
      ],
      2,
    )
    expect(view.seen).toEqual([
      { author_id: 'enc', author_name: 'Encargado', at: '2026-12-07T13:00:00Z', stale: false },
      { author_id: 'sup', author_name: 'Supervisor', at: '2026-12-07T12:30:00Z', stale: true },
    ])
  })
  it('observaciones por hora con sus respuestas debajo; la respuesta no es visto (D6)', () => {
    const obs1 = entry({ id: 'o1', kind: 'observation', text: 'Uno', created_at: '2026-12-07T13:00:00Z', version: 1 })
    const obs2 = entry({ id: 'o2', kind: 'observation', text: 'Dos', created_at: '2026-12-07T14:00:00Z' })
    const rep = entry({
      id: 'x1', kind: 'reply', author_id: 'aux', author_name: 'Auxiliar', text: 'Listo', reply_to: 'o1',
      created_at: '2026-12-07T15:00:00Z',
    })
    const view = threadView([obs2, rep, obs1], 2)
    expect(view.observations.map((o) => [o.id, o.stale, o.replies.map((r) => r.id)])).toEqual([
      ['o1', true, ['x1']],
      ['o2', false, []],
    ])
    expect(view.seen.map((s) => s.author_id)).toEqual(['enc'])
  })
})

describe('matchesReview (H6)', () => {
  it('con observaciones', () => {
    expect(matchesReview(summary({ observations: 1 }), 'observed')).toBe(true)
    expect(matchesReview(summary(), 'observed')).toBe(false)
  })
  it('sin mi visto: solo las que puede firmar', () => {
    expect(matchesReview(summary(), 'unseen')).toBe(true)
    expect(matchesReview(summary({ can_sign: false }), 'unseen')).toBe(false)
    expect(matchesReview(summary({ my_version: 1 }), 'unseen')).toBe(false)
  })
  it('con cambios desde mi visto', () => {
    expect(matchesReview(summary({ my_version: 1 }), 'changed')).toBe(true)
    expect(matchesReview(summary({ my_version: 2 }), 'changed')).toBe(false)
    expect(matchesReview(summary(), 'changed')).toBe(false)
  })
  it('sin resumen no coincide', () => {
    expect(matchesReview(undefined, 'observed')).toBe(false)
  })
})

describe('reviewAlerts (RF-13)', () => {
  const inbox = (over: Partial<InboxEntry> = {}): InboxEntry => ({
    id: 'r1',
    kind: 'observation',
    assignment_id: 'a1',
    work_date: '2026-12-06',
    branch: 'VERDOLAGO',
    activity: 'BARRIO CHINO',
    author_name: 'Encargado Verdolago',
    text: 'Faltó subir la foto del stand',
    created_at: '2026-12-07T13:00:00Z',
    ...over,
  })
  it('observación para la persona de la asignación', () => {
    expect(reviewAlerts([inbox()])).toEqual([
      {
        key: 'review:r1',
        kind: 'review',
        severity: 'medium',
        text: 'Encargado Verdolago observó: Faltó subir la foto del stand',
        url: '/planificacion?dia=2026-12-06&revision=a1',
        branch: 'VERDOLAGO',
      },
    ])
  })
  it('respuesta para quien observó, con el texto cortado a 80', () => {
    const [alert] = reviewAlerts([inbox({ id: 'r2', kind: 'reply', author_name: 'Aux', text: 'x'.repeat(100) })])
    expect(alert?.text).toBe(`Aux respondió: ${'x'.repeat(80)}…`)
    expect(alert?.key).toBe('review:r2')
  })
})
