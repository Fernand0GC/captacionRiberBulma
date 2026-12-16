// QA de navegador · tarea 076. Uso: node qa-navegador.mjs (app en BASE; base local con datos-qa.sql).
// Cuenta: jefe.ventas (clave Captacion.2026). Las tareas QA076 están en el día de AYER, sucursal 5.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync, existsSync } from 'node:fs'
const require = createRequire(import.meta.url)
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')
const ExcelJS = require('/Users/daniel/Documents/RB-union/worktrees/captacion-076/node_modules/exceljs')

const BASE = process.env.BASE ?? 'http://localhost:5176'
const OUT = process.env.OUT ?? '/private/tmp/claude-502/s/442278048363/scratchpad/qa076'
const sql = (q) => execSync('docker exec -i supabase_db_riber-captacion psql -U postgres -At', { input: q }).toString().trim()
const yesterday = sql("select ((now() at time zone 'America/La_Paz')::date - 1)::text;")
const results = []
const ok = (cond, name) => { results.push([!!cond, name]); console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`) }

const run = async () => {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: !process.env.VISIBLE })
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, acceptDownloads: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Usuario').fill('jefe.ventas')
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: /ingresar|entrar/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
  await page.goto(`${BASE}/planificacion?dia=${yesterday}`)
  await page.getByText('QA076 A TIEMPO').first().waitFor({ timeout: 20000 })
  await page.waitForTimeout(800)

  const line = (place) => page.locator('tr:visible', { hasText: place }).first().getByTestId('result-time')
  const check = async (place, text, late, crit) => {
    const l = line(place)
    const t = (await l.count()) ? (await l.innerText()).trim() : null
    const d = (await l.count()) ? await l.getAttribute('data-late') : null
    const color = (await l.count()) ? await l.evaluate((e) => getComputedStyle(e).color) : null
    ok(t === text && d === String(late), `${crit} ${place}: «${t}» late=${d} color=${color}`)
    return color
  }
  const gray = await check('QA076 A TIEMPO', 'Registrado 15:50', false, 'C1')
  const amber = await check('QA076 NOCHE', 'Registrado 22:00 · fuera de horario', true, 'C2')
  ok(gray !== amber, `C2 el color cambia (gris ${gray} vs ámbar ${amber})`)
  const today = yesterday === '' ? '' : sql("select to_char((now() at time zone 'America/La_Paz')::date,'DD/MM');")
  await check('QA076 OTRO DIA', `Registrado ${today} 09:15 · fuera de horario`, true, 'C3')
  await check('QA076 ANTES', 'Registrado 18:40 · fuera de horario', true, 'C4')
  await check('QA076 SIN HORARIO', 'Registrado 23:00', false, 'C5')
  await check('QA076 SUPERVISOR', 'Registrado por Supervisor Verdolago · 22:00 · fuera de horario', true, 'C6')
  ok((await line('QA076 PENDIENTE').count()) === 0, 'C8 la tarea pendiente no muestra hora')
  await page.locator('tr:visible', { hasText: 'QA076 A TIEMPO' }).first().scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${OUT}/1-planificacion.png`, fullPage: false })

  // C9 · Excel
  const btn = page.getByRole('button', { name: /excel|exportar/i }).first()
  if (await btn.count()) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), btn.click()])
    const file = `${OUT}/export.xlsx`
    await dl.saveAs(file)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.readFile(file)
    const ws = wb.worksheets[0]
    const head = ws.getRow(6).values.map(String)
    const hi = head.indexOf('Hora del resultado'), fi = head.indexOf('Fuera de horario'), ri = head.indexOf('Registrado por')
    ok(hi === ri + 1 && fi === hi + 1, `C9 columnas después de «Registrado por» (${ri}, ${hi}, ${fi})`)
    const rows = []
    ws.eachRow((r, n) => { if (n > 6 && r.values.join('|').includes('QA076')) rows.push([r.values.find((v) => String(v).startsWith('QA076')), r.getCell(hi).value, r.getCell(fi).value]) })
    console.log(rows)
    const find = (p) => rows.find((r) => r[0] === p) ?? []
    const y = yesterday.split('-').reverse().join('/')
    ok(find('QA076 NOCHE')[1] === `${y} 22:00` && find('QA076 NOCHE')[2] === 'Sí', 'C9 Excel: noche con fecha, hora y «Sí»')
    ok(find('QA076 A TIEMPO')[2] === 'No', 'C9 Excel: a tiempo «No»')
    ok(find('QA076 PENDIENTE')[1] == null && find('QA076 PENDIENTE')[2] == null, 'C9 Excel: pendiente vacío')
  } else ok(false, 'C9 no encontré el botón de Excel')

  // Celular
  await page.setViewportSize({ width: 360, height: 800 })
  await page.waitForTimeout(800)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  ok(!overflow, 'Celular 360 px sin desborde')
  const mob = page.locator('[data-testid="result-time"]:visible', { hasText: '22:00 · fuera de horario' })
  ok((await mob.count()) > 0, 'Celular: la vista de lista también muestra la hora')
  await page.screenshot({ path: `${OUT}/2-celular.png`, fullPage: false })
  ok(errors.length === 0, `sin errores de página ${errors.join(' | ')}`)
  await browser.close()
  const fails = results.filter((r) => !r[0]).length
  console.log(`\n${results.length - fails}/${results.length} ok`)
  process.exit(fails ? 1 : 0)
}
run().catch((e) => { console.error(e); process.exit(1) })
