import { addSheet, dmy, newWorkbook, saveWorkbook, type Column } from '@/features/monitoring/xlsx'
import { fetchStrategyPending } from './api'
import { buildReport, shiftLabel, strategySheetRows, type StrategyReport } from './strategyReport'

export async function exportStrategies(data: StrategyReport, branch?: number): Promise<void> {
  const pending = await fetchStrategyPending({ from: data.from, to: data.to, branch })
  const wb = await newWorkbook()
  const title = `${dmy(data.from)} a ${dmy(data.to)}`
  const rows = strategySheetRows(data)
  type Row = (typeof rows)[number]
  const fields: [keyof Row, string][] = [
    ['strategy', 'Estrategia'], ['channel', 'Canal'], ['tasks', 'Tareas'], ['done', 'Hechas'], ['tasksPct', '% tareas'],
    ['goal', 'Meta'], ['capturesOnGoal', 'Captados con meta'], ['goalPct', '% meta'], ['captures', 'Captados'],
    ['sales', 'Ventas'], ['conversion', 'Conversión'], ['morningTasks', 'Mañana: tareas'], ['morningDone', 'Mañana: hechas'],
    ['morningCaptures', 'Mañana: captados'], ['morningSales', 'Mañana: ventas'], ['afternoonTasks', 'Tarde: tareas'],
    ['afternoonDone', 'Tarde: hechas'], ['afternoonCaptures', 'Tarde: captados'], ['afternoonSales', 'Tarde: ventas'],
    ['media', 'Medio que suma'],
  ]
  const columns: Column<Row>[] = fields.map(([key, header]) => ({ header, width: key === 'channel' || key === 'media' ? 38 : 20, value: (r) => r[key] }))
  // One synthetic strategy reuses the same visible-channel and shift rules for the grand total.
  const grand = strategySheetRows({ ...data, strategies: [{ id: 0, name: '', channels: data.strategies.flatMap((s) => s.channels) }] }).at(-1)
  addSheet(wb, { sheet: 'Estrategias', title: `Estrategias · ${title}`, columns, rows,
    footer: grand ? fields.map(([key]) => key === 'channel' ? 'TOTAL' : grand[key]) : ['','TOTAL'] })
  const byBranch = buildReport(data, 'branch').strategies.flatMap((s) => s.channels.flatMap((c) =>
    c.children.map((r) => ({ ...r, strategy: s.name, channel: c.label }))))
  addSheet(wb, { sheet: 'Por sucursal', title: `Por sucursal · ${title}`, rows: byBranch, columns: [
    { header: 'Sucursal', width: 24, value: (r) => r.label },
    { header: 'Estrategia', width: 20, value: (r) => r.strategy },
    { header: 'Canal', width: 38, value: (r) => r.channel },
    { header: 'Tareas', width: 12, value: (r) => r.tasks },
    { header: 'Hechas', width: 12, value: (r) => r.done },
    { header: 'Meta', width: 12, value: (r) => r.goal },
    { header: 'Captados', width: 12, value: (r) => r.captures },
    { header: 'Ventas', width: 16, value: (r) => r.sales === null ? null : r.salesState.status === 'not_loaded' ? 'sin cargar' : r.sales },
    { header: 'Conversión', width: 12, value: (r) => r.conversion },
  ] })
  addSheet(wb, { sheet: 'Tareas no hechas', title: `Tareas no hechas · ${title}`, rows: pending.rows, columns: [
    { header: 'Fecha', width: 14, value: (r) => dmy(r.work_date) },
    { header: 'Sucursal', width: 24, value: (r) => r.branch },
    { header: 'Turno', width: 14, value: (r) => shiftLabel(r.shift) },
    { header: 'Horario', width: 18, value: (r) => r.start_time && r.end_time ? `${r.start_time}–${r.end_time}` : '—' },
    { header: 'Persona', width: 28, value: (r) => r.person },
    { header: 'Subcanal', width: 28, value: (r) => r.subchannel },
    { header: 'Meta', width: 12, value: (r) => r.goal },
    { header: 'Estrategia', width: 20, value: (r) => r.strategy },
    { header: 'Canal', width: 38, value: (r) => r.channel },
  ], footer: pending.total > 500 ? [`Se muestran 500 de ${pending.total}`] : undefined })
  addSheet(wb, { sheet: 'Medios sin estrategia', title: `Medios sin estrategia · ${title}`, rows: data.unmapped, columns: [
    { header: 'Medio', width: 28, value: (r) => r.name },
    { header: 'Sucursal', width: 24, value: (r) => data.branches.find((b) => b.id === r.branch_id)?.name ?? '' },
    { header: 'Turno', width: 14, value: (r) => shiftLabel(r.shift) },
    { header: 'Unidades', width: 12, value: (r) => r.units },
  ] })
  await saveWorkbook(wb, `estrategias-${data.from}_${data.to}.xlsx`)
}
