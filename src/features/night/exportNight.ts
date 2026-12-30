import { downloadSheet, dmy } from '@/features/monitoring/xlsx'
import { formatWhen } from '@/features/transit/logic'
import { reportSheet, type Report } from './logic'

export async function exportNight(report: Report) {
  const { headers, rows, total } = reportSheet(report)
  function format(row: (string | number)[]) {
    return row.map((v, i) => {
      if (typeof v !== 'string' || v === 'Sin dato') return v
      if (i === headers.length - 2) return formatWhen(v).slice(-5)
      if (i === headers.length - 1) return dmy(v)
      return v
    })
  }
  await downloadSheet({
    sheet: 'Reporte',
    title: 'Reporte de la noche · ' + dmy(report.day),
    columns: headers.map((header, i) => ({
      header,
      width: Math.max(22, Math.ceil(header.length / 1.6)),
      value: (row: (string | number)[]) => row[i] ?? 'Sin dato',
    })),
    rows: rows.map(format),
    footer: total ? format(total) : undefined,
    fileName: 'reporte-noche-' + report.day + '.xlsx',
  })
}
