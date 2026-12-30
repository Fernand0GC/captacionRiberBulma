import { addSheet, newWorkbook, saveWorkbook, dmy } from '@/features/monitoring/xlsx'
import { lines, products, sheetRows, totals, transitImageLines, SHEET_COLUMNS, type Transit } from './logic'

const widths = [6, 13, 17, 22, 18, 11, 11, 14, 14, 16, 15, 20, 16, 28]
export async function exportTransit(data: Transit, format: 'excel' | 'image') {
  const { sheet, day, branches, shipments } = data
  if (!sheet || !data.can_edit) return
  const sum = totals(shipments, day)
  const tables = lines.map((line) => ({
    sheet: products[line],
    title: `${products[line]} en camino · ${dmy(day)}`,
    rows: sheetRows(shipments, branches, sheet, line, day),
    footer: ['', '', '', 'TOTAL', '', sum[line]],
    note: sheet[`note_${line}`],
  }))
  if (format === 'excel') {
    const wb = await newWorkbook()
    for (const table of tables) {
      addSheet<(string | number)[]>(wb, {
        ...table,
        columns: SHEET_COLUMNS.map((header, i) => ({ header, width: widths[i]!, value: (r) => r[i] ?? '' })),
      })
      const ws = wb.getWorksheet(table.sheet)!
      ws.eachRow((row, n) => {
        if (n > 3) row.alignment = { wrapText: true, vertical: 'middle' }
      })
      if (table.note) {
        const n = ws.rowCount + 2
        ws.mergeCells(n, 1, n, 14)
        ws.getCell(n, 1).value = table.note
        ws.getCell(n, 1).alignment = { wrapText: true }
        ws.getRow(n).height = 60
      }
    }
    await saveWorkbook(wb, `transito-${day}.xlsx`)
    return
  }

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo dibujar la imagen.')
  const width = widths.reduce((a, b) => a + b, 0) * 9
  const draw: (() => void)[] = []
  let height = 0
  function row(values: (string | number)[], background: string, bold = false) {
    if (!ctx) return
    const font = `${bold ? 'bold ' : ''}16px sans-serif`
    ctx.font = font
    const cells = values.map((v, i) => {
      const w = values.length === 1 ? width : widths[i]! * 9
      return { w, text: transitImageLines(String(v), w - 14, (t) => ctx.measureText(t).width) }
    })
    const h = Math.max(...cells.map((c) => c.text.length)) * 21 + 16
    const top = height
    draw.push(() => {
      ctx.font = font
      ctx.fillStyle = background
      ctx.fillRect(0, top, width, h)
      ctx.fillStyle = background === '#161616' ? '#ffe598' : '#161616'
      ctx.strokeStyle = '#d5d5d5'
      let x = 0
      for (const c of cells) {
        ctx.strokeRect(x, top, c.w, h)
        c.text.forEach((t, i) => ctx.fillText(t, x + 7, top + 23 + i * 21))
        x += c.w
      }
    })
    height += h
  }
  for (const t of tables) {
    row([t.title], '#f6d578', true)
    row(SHEET_COLUMNS, '#161616', true)
    t.rows.forEach((r, i) => row(r, i % 2 ? '#fffaf0' : 'white'))
    row(t.footer, '#f6eddb', true)
    if (t.note) row([t.note], 'white')
  }
  const scale = Math.min(1, 16000 / height, Math.sqrt(16000000 / (width * height)))
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  ctx.scale(scale, scale)
  draw.forEach((paint) => paint())
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('No se pudo crear la imagen.')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `transito-${day}.png`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
