export type QualityRow = {
  branch_id: number
  branch_name: string
  manual_sales: number
  marked_sales: number
  tasks_with_goal: number
  tasks_with_result: number
  without_task: { profile_id: string; name: string; captures: number }[]
}

type QualityAlert = {
  kind: 'unmarked_sales' | 'missing_results' | 'no_task'
  severity: 'high' | 'medium'
  text: string
  branch: string
  subject: string
}

export function qualityAlerts(rows: QualityRow[]): QualityAlert[] {
  const alerts: QualityAlert[] = []
  for (const r of [...rows].sort((a, b) => a.branch_name.localeCompare(b.branch_name, 'es'))) {
    if (r.manual_sales >= 5 && r.marked_sales < r.manual_sales * 0.5) {
      alerts.push({ kind: 'unmarked_sales', branch: r.branch_name, subject: '', severity: 'high', text: `${r.branch_name} cargó ${r.manual_sales} ventas a mano y solo ${r.marked_sales} están marcadas en clientes (últimos 7 días).` })
    }
    const pending = r.tasks_with_goal - r.tasks_with_result
    if (r.tasks_with_goal >= 5 && pending > r.tasks_with_goal * 0.3) {
      alerts.push({ kind: 'missing_results', branch: r.branch_name, subject: '', severity: 'medium', text: `${r.branch_name}: ${Math.round(pending / r.tasks_with_goal * 100)} % de las tareas con meta sin resultado (últimos 7 días).` })
    }
    for (const p of r.without_task) {
      if (p.captures >= 5) alerts.push({ kind: 'no_task', branch: r.branch_name, subject: p.name, severity: 'medium', text: `${p.name} (${r.branch_name}) registró ${p.captures} clientes sin estar en ninguna tarea. Agrégala en la Planificación.` })
    }
  }
  return alerts.sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high'))
}
