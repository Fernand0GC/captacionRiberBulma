type Medium = { id: number; name: string }
type MediumSales = Medium & { units: number }

export type SalesByChannel = {
  since: string
  from: string
  to: string
  total: number
  with_channel: number
  unknown: number
  rows: MediumSales[]
}

export type StrategyDay = {
  day: string
  strategies: {
    id: number
    name: string
    channels: {
      id: number
      name: string
      tasks: number
      done: number
      captures: number | null
      media: Medium[]
      sales: number | null
    }[]
  }[]
  support: { channels: number; tasks: number }
  unmapped: MediumSales[]
  sales_total: number
  with_channel: number
}

export function salesByChannelBars(data: SalesByChannel) {
  const bars = data.rows.map((row) => ({ label: row.name, value: row.units }))
  if (data.unknown > 0) bars.push({ label: 'Sin identificar', value: data.unknown })
  return bars
}

export function coverageText(data: SalesByChannel) {
  return `Con medio: ${data.with_channel} de ${data.total}`
}

export function tasksText(done: number, total: number) {
  return total ? `${done} de ${total}` : '0'
}

export function supportText(channels: number) {
  return `Tareas de apoyo · ${channels} ${channels === 1 ? 'canal' : 'canales'}`
}

export function unmappedText(rows: MediumSales[]) {
  return rows.length ? `Medios sin estrategia: ${rows.map((row) => `${row.name} ${row.units}`).join(' · ')}` : null
}

export function mediaText(media: Medium[]) {
  return media.map((medium) => medium.name).join(', ') || '—'
}

export function strategyDayOptions(today: string) {
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)
  return [
    { day: today, label: 'Hoy' },
    { day: yesterday, label: `Ayer · ${yesterday.slice(8, 10)}/${yesterday.slice(5, 7)}` },
  ]
}
