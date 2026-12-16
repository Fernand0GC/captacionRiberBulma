import { describe, expect, it } from 'vitest'
import {
  RULE_GROUPS,
  SYSTEM_RULES,
  diffRules,
  filterRules,
  versionState,
  type RuleItem,
} from '@/features/rulebook/logic'
import { RESULT_GRACE_MINUTES } from '@/features/organization/logic'

// Spec 078: reglamento de Captación. Lógica pura: grupos, diferencias borrador/vigente, filtros, estado de versión
// y catálogo de reglas del sistema.

const rule = (rule_key: string, over: Partial<RuleItem> = {}): RuleItem => ({
  rule_key,
  group_key: 'followup',
  title: 'Comentario obligatorio',
  body: 'Toda llamada efectiva lleva comentario.',
  position: 1,
  ...over,
})

describe('RULE_GROUPS (D7)', () => {
  it('tiene los 7 grupos en orden, con nombre en español', () => {
    expect(RULE_GROUPS.map((g) => g.key)).toEqual([
      'capture', 'followup', 'planning', 'results', 'goals', 'team', 'general',
    ])
    expect(RULE_GROUPS.find((g) => g.key === 'followup')?.name).toBe('Seguimiento de clientes')
    expect(RULE_GROUPS.find((g) => g.key === 'capture')?.name).toBe('Captación y registro')
  })
})

describe('diffRules (RF-021)', () => {
  const published = [rule('a'), rule('b', { title: 'Otra regla', group_key: 'planning' }), rule('c')]

  it('marca nueva, cambiada y sin cambios por rule_key', () => {
    const draft = [rule('a'), rule('b', { title: 'Otra regla editada', group_key: 'planning' }), rule('c'), rule('d')]
    const d = diffRules(published, draft)
    expect(d.status).toEqual({ a: 'unchanged', b: 'changed', c: 'unchanged', d: 'new' })
    expect(d.removed).toEqual([])
  })

  it('cambiar solo el grupo o la explicación también es «cambiada»; el orden no cuenta', () => {
    const draft = [rule('a', { group_key: 'general' }), rule('b', { title: 'Otra regla', group_key: 'planning', position: 9 }),
      rule('c', { body: 'Nueva explicación.' })]
    expect(diffRules(published, draft).status).toEqual({ a: 'changed', b: 'unchanged', c: 'changed' })
  })

  it('lista las quitadas con su contenido publicado', () => {
    const d = diffRules(published, [rule('a')])
    expect(d.removed.map((r) => r.rule_key)).toEqual(['b', 'c'])
    expect(d.removed[0].title).toBe('Otra regla')
  })

  it('sin versión publicada todo es nuevo', () => {
    expect(diffRules([], [rule('a')]).status).toEqual({ a: 'new' })
  })
})

describe('filterRules (RF-022)', () => {
  const rules = [
    { ...rule('a', { title: 'Llamada efectiva', body: 'Con comentario.' }), source: 'management' as const },
    { ...rule('b', { title: 'Visitas', body: 'Se registran el mismo día.', group_key: 'planning' }), source: 'management' as const },
    { ...rule('s', { title: 'Strikes', body: '3 llamadas sin respuesta.' }), source: 'system' as const },
  ]

  it('busca sin tildes ni mayúsculas en título, explicación y grupo', () => {
    expect(filterRules(rules, { q: 'LLAMADA' }).map((r) => r.rule_key)).toEqual(['a', 's'])
    expect(filterRules(rules, { q: 'mismo dia' }).map((r) => r.rule_key)).toEqual(['b'])
    expect(filterRules(rules, { q: 'planificacion' }).map((r) => r.rule_key)).toEqual(['b'])
  })

  it('filtra por grupo y por origen', () => {
    expect(filterRules(rules, { group: 'followup' }).map((r) => r.rule_key)).toEqual(['a', 's'])
    expect(filterRules(rules, { source: 'system' }).map((r) => r.rule_key)).toEqual(['s'])
    expect(filterRules(rules, { source: 'management', group: 'followup', q: 'comentario' }).map((r) => r.rule_key))
      .toEqual(['a'])
  })

  it('sin filtros devuelve todo', () => {
    expect(filterRules(rules, {})).toHaveLength(3)
  })
})

describe('versionState (RF-023)', () => {
  const today = '2026-12-16'
  const versions = [
    { id: 'v3', status: 'published' as const, effective_from: '2026-12-20' },
    { id: 'v2', status: 'published' as const, effective_from: '2026-12-16' },
    { id: 'v1', status: 'published' as const, effective_from: '2026-12-01' },
    { id: 'v4', status: 'draft' as const, effective_from: null },
  ]

  it('vigente = la última con fecha ≤ hoy; futura = programada; las demás anteriores', () => {
    expect(versions.map((v) => versionState(v, versions, today))).toEqual(['scheduled', 'current', 'previous', 'draft'])
  })

  it('al llegar la fecha, la programada pasa a vigente', () => {
    expect(versionState(versions[0], versions, '2026-12-20')).toBe('current')
    expect(versionState(versions[1], versions, '2026-12-20')).toBe('previous')
  })
})

describe('SYSTEM_RULES (RF-024, D8)', () => {
  it('cada regla del sistema tiene grupo válido, título, explicación y spec de origen', () => {
    const groups = new Set(RULE_GROUPS.map((g) => g.key))
    expect(SYSTEM_RULES.length).toBeGreaterThanOrEqual(9)
    for (const r of SYSTEM_RULES) {
      expect(groups.has(r.group_key)).toBe(true)
      expect(r.title.length).toBeGreaterThan(2)
      expect(r.body.length).toBeGreaterThan(4)
      expect(r.origin).toMatch(/\S/)
    }
  })

  it('el margen de fuera de horario sale de la misma constante que usa Planificación', () => {
    const late = SYSTEM_RULES.find((r) => r.rule_key === 'system.result_outside_schedule')
    expect(late?.body).toContain(`${RESULT_GRACE_MINUTES} min`)
  })

  it('incluye strikes, 5 días, una tarea por horario, corte de turno y tope de referidores', () => {
    const keys = SYSTEM_RULES.map((r) => r.rule_key)
    expect(keys).toEqual(expect.arrayContaining([
      'system.strikes_lost', 'system.one_strike_per_day', 'system.one_client_one_person',
      'system.reassign_uncontacted', 'system.one_task_per_slot', 'system.result_outside_schedule',
      'system.shift_cutoff', 'system.planning_managers', 'system.referrers_per_day',
    ]))
  })
})
