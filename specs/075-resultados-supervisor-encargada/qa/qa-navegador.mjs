// QA de navegador · spec 075. Uso: node qa-navegador.mjs (app en BASE; base local con la migración 075 y datos-qa.sql).
// Cuentas: sup.verdolago, enc.verdolago, aux.verdolago (clave Captacion.2026).
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
const require = createRequire(import.meta.url)
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const BASE = process.env.BASE ?? 'http://localhost:5175'
const OUT = process.env.OUT ?? '/private/tmp/claude-502/s/244672216535/scratchpad/qa075'
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At`, { input: q }).toString().trim()
const ID = (n) => `00000000-0000-4000-8075-00000000000${n}`
const day = (o) => sql(`select ((now() at time zone 'America/La_Paz')::date + ${o})::text;`)
const results = []
const ok = (cond, name) => { results.push([!!cond, name]); console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`) }

const login = async (page, user) => {
  await page.context().clearCookies()
  await page.goto(`${BASE}/login`)
  await page.evaluate(() => localStorage.clear())
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Usuario').fill(user)
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: /ingresar|entrar/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
}
const plan = async (page, offset) => {
  await page.goto(`${BASE}/planificacion?dia=${day(offset)}`)
  await page.getByText('QA075', { exact: false }).first().waitFor({ timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(800)
}
const row = (page, place) => page.locator('tr:visible', { hasText: place }).first()
const resultBtn = (page, place) => row(page, place).getByRole('button', { name: /^(Registrar resultado|Resultado)$/ })
const has = async (loc) => (await loc.count()) > 0 && (await loc.first().isVisible().catch(() => false))

const run = async () => {
  const { mkdirSync } = await import('node:fs'); mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: !process.env.VISIBLE, slowMo: process.env.VISIBLE ? 400 : 0 })
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))

  // 1 · Supervisor: resultado de la volantera de hoy
  await login(page, 'sup.verdolago')
  await plan(page, 0)
  ok(await has(resultBtn(page, 'QA075 VOL HOY')), '1 el supervisor ve «Resultado» en la volantera de hoy')
  await resultBtn(page, 'QA075 VOL HOY').click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Captados').fill('30')
  await dlg.locator('textarea').fill('Se llevaron folleto y afiches')
  await dlg.getByRole('button', { name: 'Guardar' }).click()
  await page.getByText('✓ Resultado guardado').waitFor({ timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(1200)
  ok(sql(`select result||'|'||result_notes||'|'||result_by from public.org_assignments where id='${ID(1)}';`)
    === '30|Se llevaron folleto y afiches|00000000-0000-4000-8000-000000000005', '1 la base guarda 30, el comentario y al supervisor')
  ok(await has(row(page, 'QA075 VOL HOY').getByText('Se llevaron folleto y afiches')), '1 la fila muestra el comentario sin recargar')
  ok(await has(row(page, 'QA075 VOL HOY').getByText(/30 de 15/)), '1 la fila muestra «30 de 15»')
  await page.screenshot({ path: `${OUT}/1-supervisor-hoy.png` })

  // 6 · Sigue sin planificar
  ok(!(await has(row(page, 'QA075 VOL HOY').getByRole('button', { name: 'Editar' }))), '6 sin «Editar»')
  ok(!(await has(row(page, 'QA075 VOL HOY').getByRole('button', { name: /Quitar asignación/ }))), '6 sin «✕»')
  ok(!(await has(page.getByTestId('task-add'))), '6 sin «+ Subcanal»')
  // 5 · Lo corregido por jefatura: sin botón
  ok(!(await has(resultBtn(page, 'QA075 JEFE CORRIGIO'))), '5 sin «Resultado» en lo que corrigió jefatura')

  // 2 · Ayer
  await plan(page, -1)
  ok(await has(resultBtn(page, 'QA075 VOL AYER')), '2 el supervisor ve «Resultado» en la tarea de ayer')
  // 7 · Error: mientras el diálogo está abierto la tarea pasa a anteayer; la base rechaza y no guarda
  await resultBtn(page, 'QA075 VOL AYER').click()
  await dlg.getByLabel('Captados').fill('12')
  sql(`update public.org_assignments set work_date = work_date - 1 where id='${ID(2)}';`)
  await dlg.getByRole('button', { name: 'Guardar' }).click()
  await page.waitForTimeout(1500)
  ok(await has(dlg.getByText('No tienes permiso para esta acción.')), '7 el diálogo muestra «No tienes permiso para esta acción.»')
  ok(await has(dlg), '7 el diálogo queda abierto')
  ok(sql(`select coalesce(result::text,'null') from public.org_assignments where id='${ID(2)}';`) === 'null', '7 no se guardó nada')
  await page.screenshot({ path: `${OUT}/7-error.png` })
  sql(`update public.org_assignments set work_date = work_date + 1 where id='${ID(2)}';`)
  await dlg.getByRole('button', { name: 'Cancelar' }).click()
  await plan(page, -1)
  await resultBtn(page, 'QA075 VOL AYER').click()
  await dlg.getByLabel('Captados').fill('12')
  await dlg.getByRole('button', { name: 'Guardar' }).click()
  await page.waitForTimeout(1500)
  ok(sql(`select result from public.org_assignments where id='${ID(2)}';`) === '12', '2 guarda el resultado de ayer')
  await page.screenshot({ path: `${OUT}/2-supervisor-ayer.png` })

  // 5 · Anteayer: sin botón
  await plan(page, -2)
  ok(await has(row(page, 'QA075 VOL ANTEAYER')), '5 la fila de anteayer se ve')
  ok(!(await has(resultBtn(page, 'QA075 VOL ANTEAYER'))), '5 sin «Resultado» anteayer')

  // 3 · La encargada corrige lo que cargó la auxiliar
  await login(page, 'enc.verdolago')
  await plan(page, 0)
  ok(await has(resultBtn(page, 'QA075 AUX HOY')), '3 la encargada ve «Resultado» en la tarea de la auxiliar')
  await resultBtn(page, 'QA075 AUX HOY').click()
  await dlg.getByLabel('Captados').fill('7')
  await dlg.getByRole('button', { name: 'Guardar' }).click()
  await page.waitForTimeout(1500)
  ok(sql(`select result||'|'||result_by from public.org_assignments where id='${ID(3)}';`)
    === '7|00000000-0000-4000-8000-000000000003', '3 queda 7 a nombre de la encargada')

  // 4 y 8 · La auxiliar: sin botón en lo corregido ni en lo ajeno
  await login(page, 'aux.verdolago')
  await page.goto(`${BASE}/planificacion?dia=${day(0)}`)
  await page.waitForTimeout(2500)
  ok(!(await has(resultBtn(page, 'QA075 AUX HOY'))), '4 la auxiliar ya no ve «Resultado» en lo que corrigió la encargada')
  ok(!(await has(resultBtn(page, 'QA075 VOL HOY'))), '8 la auxiliar no ve «Resultado» en lo ajeno')
  await page.screenshot({ path: `${OUT}/4-auxiliar.png` })

  ok(errors.length === 0, `sin errores de página (${errors.join(' | ')})`)
  await browser.close()
  const fails = results.filter(([c]) => !c).length
  console.log(`\n${results.length - fails}/${results.length} ok`)
  process.exit(fails ? 1 : 0)
}
run().catch((e) => { console.error(e); process.exit(1) })
