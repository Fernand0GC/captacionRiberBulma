import { describe, expect, it } from 'vitest'
import { qualityAlerts, type QualityRow } from '@/features/dashboard/qualityAlerts'

// Spec 042, RF-11: alertas de calidad de datos en el Panel (últimos 7 días terminados).
const row = (over: Partial<QualityRow> = {}): QualityRow => ({
  branch_id: 5,
  branch_name: 'VERDOLAGO',
  manual_sales: 0,
  marked_sales: 0,
  tasks_with_goal: 0,
  tasks_with_result: 0,
  without_task: [],
  ...over,
})

describe('qualityAlerts (spec 042)', () => {
  it('sin nada raro: lista vacía', () => {
    expect(qualityAlerts([row({ manual_sales: 10, marked_sales: 8, tasks_with_goal: 10, tasks_with_result: 9 })])).toMatchObject([])
  })

  it('H6.1 ventas sin marcar (menos de la mitad)', () => {
    expect(qualityAlerts([row({ manual_sales: 60, marked_sales: 4 })])).toMatchObject([
      {
        kind: 'unmarked_sales',
        severity: 'high',
        text: 'VERDOLAGO cargó 60 ventas a mano y solo 4 están marcadas en clientes (últimos 7 días).',
      },
    ])
  })

  it('ventas: pocas cargadas a mano (menos de 5) no alertan; la mitad justa tampoco', () => {
    expect(qualityAlerts([row({ manual_sales: 4, marked_sales: 0 })])).toMatchObject([])
    expect(qualityAlerts([row({ manual_sales: 10, marked_sales: 5 })])).toMatchObject([])
  })

  it('H6.2 tareas sin resultado (más del 30 %)', () => {
    expect(qualityAlerts([row({ branch_name: 'TRINIDAD', tasks_with_goal: 50, tasks_with_result: 7 })])).toMatchObject([
      { kind: 'missing_results', severity: 'medium', text: 'TRINIDAD: 86 % de las tareas con meta sin resultado (últimos 7 días).' },
    ])
    expect(qualityAlerts([row({ tasks_with_goal: 4, tasks_with_result: 0 })])).toMatchObject([])
    expect(qualityAlerts([row({ tasks_with_goal: 10, tasks_with_result: 7 })])).toMatchObject([])
  })

  it('H6.3 personas que registran sin tarea (5 o más)', () => {
    const r = row({
      branch_name: 'COBIJA',
      without_task: [
        { profile_id: 'x', name: 'Nataly Guachalla', captures: 15 },
        { profile_id: 'y', name: 'Melany', captures: 4 },
      ],
    })
    expect(qualityAlerts([r])).toMatchObject([
      {
        kind: 'no_task',
        severity: 'medium',
        text: 'Nataly Guachalla (COBIJA) registró 15 clientes sin estar en ninguna tarea. Agrégala en la Planificación.',
      },
    ])
  })

  it('primero las graves, después por sucursal', () => {
    const out = qualityAlerts([
      row({ branch_name: 'TRINIDAD', tasks_with_goal: 10, tasks_with_result: 0 }),
      row({ branch_name: 'VERDOLAGO', manual_sales: 20, marked_sales: 1 }),
      row({ branch_name: 'COBIJA', tasks_with_goal: 10, tasks_with_result: 0 }),
    ])
    expect(out.map((a) => `${a.severity}:${a.text.split(/[ :]/)[0]}`)).toMatchObject(['high:VERDOLAGO', 'medium:COBIJA', 'medium:TRINIDAD'])
  })
})
