import type { MonthlyRow } from './api'
import { monthlyTotals } from './logic'
import { SALES_LINE_LABEL } from './sales'

// Excel de la pestaña Mensuales: lo mismo que se ve en pantalla (mes, sucursal y línea elegidos) con la fila Total.
// Se importa solo al exportar (exceljs pesa; constitución II).

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** "2026-12" → "diciembre 2026". */
export const monthName = (month: string) =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .replace(' de ', ' ')

type Column = { header: string; width: number; numFmt?: string; value: (r: MonthlyRow) => string | number | null }

const COLUMNS: Column[] = [
  { header: 'Sucursal', width: 18, value: (r) => r.branch_name },
  { header: 'Línea', width: 20, value: (r) => SALES_LINE_LABEL[r.line] },
  { header: 'Meta', width: 9, numFmt: '#,##0', value: (r) => r.goal },
  { header: 'Vendidas', width: 10, numFmt: '#,##0', value: (r) => r.sales },
  { header: 'Crédito', width: 9, numFmt: '#,##0', value: (r) => r.sales_credit },
  { header: 'Contado', width: 9, numFmt: '#,##0', value: (r) => r.sales_cash },
  { header: 'Saldo', width: 9, numFmt: '#,##0', value: (r) => (r.goal !== null ? r.remaining : null) },
  { header: 'Avance', width: 9, numFmt: '0%', value: (r) => (r.goal ? r.sales / r.goal : null) },
  { header: 'Obj. por día', width: 11, numFmt: '#,##0', value: (r) => r.daily_target },
  { header: 'Del sistema', width: 11, numFmt: '#,##0', value: (r) => r.system_sales },
]

/** Genera y descarga el Excel. Devuelve cuántas filas exportó (0 = no generó archivo). */
export async function exportMonthly(
  rows: MonthlyRow[],
  month: string,
  branchName: string,
  lineName: string,
): Promise<number> {
  if (rows.length === 0) return 0
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Riber Captación'
  const ws = wb.addWorksheet('VENTAS MENSUALES', { views: [{ state: 'frozen', ySplit: 3 }] })

  ws.getCell('A1').value = `Ventas mensuales · ${monthName(month)} · ${branchName} · ${lineName}`
  ws.getCell('A1').font = { bold: true, size: 14 }

  const header = ws.getRow(3)
  COLUMNS.forEach((c, i) => {
    const cell = header.getCell(i + 1)
    cell.value = c.header
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2A44' } }
    ws.getColumn(i + 1).width = c.width
    // El formato va por celda y no por columna, para no tocar el título de la fila 1.
  })
  rows.forEach((r, n) => {
    const row = ws.getRow(4 + n)
    COLUMNS.forEach((c, i) => {
      const cell = row.getCell(i + 1)
      cell.value = c.value(r)
      if (c.numFmt) cell.numFmt = c.numFmt
    })
  })

  // Fila Total: mismas reglas que en pantalla (monthlyTotals).
  const t = monthlyTotals(rows)
  const totalValues: (string | number | null)[] = [
    'Total',
    null,
    t.goal,
    t.sales,
    t.salesCredit,
    t.salesCash,
    t.remaining,
    t.pct !== null ? t.pct / 100 : null,
    t.dailyTarget,
    t.systemSales,
  ]
  const totalRow = ws.getRow(4 + rows.length)
  totalValues.forEach((v, i) => {
    const cell = totalRow.getCell(i + 1)
    cell.value = v
    cell.font = { bold: true }
    cell.border = { top: { style: 'thin' } }
    const fmt = COLUMNS[i]?.numFmt
    if (fmt) cell.numFmt = fmt
  })

  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = `ventas-mensuales_${month}_${slug(branchName)}_${slug(lineName)}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
  return rows.length
}
