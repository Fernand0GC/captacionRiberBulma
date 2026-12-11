import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { GoalProgress } from '@/features/goals/GoalProgress'
import type { DayGoals } from '@/features/goals/api'

// Solo se aísla el cliente de red. Se renderiza el componente real, sin simular
// su cálculo, sus etiquetas ni sus reglas de cumplimiento.
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

// Contrato de goals_for_day comprobado en goal_progress_062_test.sql:
// las compartidas N/C siguen en el total realizado, pero no cumplen una meta.
function dayGoals(onGoal: number, withoutGoal = 0): DayGoals {
  return {
    day: '2026-12-11',
    adjusted: false,
    note: null,
    captures_from_plan: true,
    goals: { captures: null, contacts: null, potential: null, sales: null, shares: 10 },
    actuals: { captures: 0, contacts: 0, potential: 0, sales: 0, shares: onGoal + withoutGoal },
    by_channel: [{
      channel: 'RRSS-Mensajería', goal: 0, result: 0,
      share_goal: 10, share_result: onGoal + withoutGoal,
      goal_na: 0, share_goal_na: withoutGoal > 0 ? 1 : 0,
      result_on_goal: 0, share_result_on_goal: onGoal,
    }],
  }
}

describe('Spec 062 · regresión R1: cumplimiento de compartidas en la tarjeta', () => {
  it('sin N/C, 2 compartidas de una meta de 10 muestran 20 % y no cumplida', () => {
    const html = renderToStaticMarkup(createElement(GoalProgress, { data: dayGoals(2) }))
    expect(html).toMatch(/>20%</)
    expect(html).not.toContain('✓ cumplida')
  })

  it('2 de 10 más 8 compartidas N/C mantienen 20 % y no cumplen la meta (D3)', () => {
    const html = renderToStaticMarkup(createElement(GoalProgress, { data: dayGoals(2, 8) }))
    expect.soft(html).toMatch(/>20%</)
    expect.soft(html).not.toContain('✓ cumplida')
    expect.soft(html).toMatch(/>2 <span[^>]*>\/ 10</)
    expect.soft(html).toContain('Total de compartidas realizadas · 10')
    expect.soft(html).toContain('faltan 8')
    expect.soft(html).toContain('width:20%')
    expect.soft(html).toContain('aria-valuenow="2"')
  })

  it('10 compartidas asociadas a la meta sí la cumplen', () => {
    const html = renderToStaticMarkup(createElement(GoalProgress, { data: dayGoals(10) }))
    expect(html).toContain('✓ cumplida')
  })

  it('cero compartidas computables en el Panel conserva el total realizado', () => {
    const data = dayGoals(0, 10)
    const html = renderToStaticMarkup(createElement(GoalProgress, { data, compact: true }))
    expect(html).toMatch(/>0%</)
    expect(html).toContain('Total de compartidas realizadas · 10')
    expect(html).toContain('faltan 10')
  })

  it('suma el avance de todos los canales sin modificar la respuesta compartida', () => {
    const data = dayGoals(2, 8)
    data.by_channel.push({
      channel: 'Tienda', goal: 0, result: 0,
      share_goal: 10, share_result: 3, share_result_on_goal: 3,
    })
    data.goals.shares = 20
    data.actuals.shares = 13
    const original = structuredClone(data)
    const html = renderToStaticMarkup(createElement(GoalProgress, { data }))
    expect(html).toMatch(/>25%</)
    expect(html).toContain('Total de compartidas realizadas · 13')
    expect(data).toEqual(original)
  })

  it('sin el campo de la 062 conserva el cálculo anterior desde el total de la RPC', () => {
    const data = dayGoals(4)
    data.by_channel = [{ channel: 'Tienda', goal: 0, result: 0, share_goal: 10, share_result: 3 }]
    const html = renderToStaticMarkup(createElement(GoalProgress, { data }))
    expect(html).toMatch(/>40%</)
    expect(html).toContain('faltan 6')
  })

  it('sin compartidas realizadas muestra cero de diez', () => {
    const html = renderToStaticMarkup(createElement(GoalProgress, { data: dayGoals(0) }))
    expect(html).toMatch(/>0%</)
    expect(html).toContain('faltan 10')
    expect(html).not.toContain('Total de compartidas realizadas')
  })
})
