// QA de navegador · spec 078 (Reglamento). Uso: node qa-navegador.mjs (app en BASE; base local con la migración 078).
// Cuentas: maya (Gerente) y jefe.ventas (no debe ver Reglas); clave Captacion.2026. Parte de reglamento vacío y
// deja la base limpia al final (solo borra filas de rulebook_*, que crea este script).
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
const require = createRequire(import.meta.url)
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const BASE = process.env.BASE ?? 'http://localhost:5178'
const OUT = process.env.OUT ?? '/private/tmp/claude-502/s/605214168726/scratchpad/qa078'
const sql = (q) => execSync('docker exec -i supabase_db_riber-captacion psql -U postgres -At', { input: q }).toString().trim()
const clean = () => sql('delete from public.rulebook_rules; delete from public.rulebook_versions;')
const results = []
const ok = (cond, name) => { results.push([!!cond, name]); console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`) }
const ddmm = (offset) => sql(`select to_char((now() at time zone 'America/La_Paz')::date + ${offset}, 'DD/MM/YYYY');`)
const iso = (offset) => sql(`select ((now() at time zone 'America/La_Paz')::date + ${offset})::text;`)

const login = async (page, user) => {
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Usuario').fill(user)
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: /ingresar|entrar/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
}

const addRule = async (page, group, title, body) => {
  await page.getByRole('button', { name: 'Agregar regla' }).click()
  const d = page.getByRole('dialog')
  await d.getByLabel('Grupo').selectOption({ label: group })
  await d.getByLabel('Título').fill(title)
  await d.getByLabel('Explicación').fill(body)
  await d.getByRole('button', { name: /guardar/i }).click()
  await d.waitFor({ state: 'hidden', timeout: 10000 })
}

const run = async () => {
  mkdirSync(OUT, { recursive: true })
  clean()
  const browser = await chromium.launch({ headless: !process.env.VISIBLE })
  const errors = []

  // C9 · jefe de ventas no ve «Reglas»
  {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
    await login(page, 'jefe.ventas')
    await page.waitForTimeout(1000)
    ok((await page.getByRole('link', { name: 'Reglas', exact: true }).count()) === 0, 'C9 el jefe de ventas no ve «Reglas» en el menú')
    await page.goto(`${BASE}/reglas`)
    await page.waitForTimeout(1500)
    ok((await page.getByText('Reglamento de Captación').count()) === 0, 'C9 por URL tampoco ve la página')
    await page.close()
  }

  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, 'maya')
  await page.getByRole('link', { name: 'Reglas', exact: true }).first().waitFor({ timeout: 10000 })
  ok(await page.getByRole('link', { name: 'Reglas', exact: true }).first().isVisible(), 'C1 Maya ve «Reglas» en el menú')
  await page.getByRole('link', { name: 'Reglas', exact: true }).first().click()
  await page.getByText('Reglamento de Captación').first().waitFor({ timeout: 15000 })

  // C2 · vacío
  await page.getByText('Lo que el sistema ya aplica').waitFor({ timeout: 15000 })
  ok(await page.getByText('Todavía no hay reglas de la gerencia').isVisible(), 'C2 sin versión: mensaje vacío')
  ok(await page.getByText('Lo que el sistema ya aplica').isVisible(), 'C2 se ven las reglas del sistema')
  ok(await page.getByText(/30 min/).first().isVisible(), 'C2 margen de fuera de horario (30 min)')
  ok(await page.getByText(/13:00/).first().isVisible(), 'C2 corte de turno 13:00 desde settings')
  await page.screenshot({ path: `${OUT}/1-vacio.png`, fullPage: true })

  // C6 · escribir reglas
  await page.getByRole('button', { name: 'Escribir reglas' }).or(page.getByRole('link', { name: 'Escribir reglas' })).first().click()
  await page.waitForURL(/\/reglas\/editar/, { timeout: 15000 })
  await addRule(page, 'Seguimiento de clientes', 'QA078 Comentario obligatorio', 'Toda llamada efectiva lleva comentario.')
  await addRule(page, 'Planificación y tareas', 'QA078 Se quita', 'Esta regla se quita en el borrador 2.')
  ok(await page.getByText('QA078 Comentario obligatorio').isVisible(), 'C6 la regla aparece en el borrador')
  ok((await page.getByText('Nueva', { exact: true }).count()) >= 2, 'C6 marcadas «Nueva»')
  ok(await page.getByText(/Editado por MAYA SALINAS/i).first().isVisible(), 'C6 «Editado por» Maya')

  // C8 · error visible: título corto
  await page.getByRole('button', { name: 'Agregar regla' }).click()
  const d = page.getByRole('dialog')
  await d.getByLabel('Grupo').selectOption({ label: 'General' })
  await d.getByLabel('Título').fill('ab')
  await d.getByLabel('Explicación').fill('Texto suficientemente largo.')
  await d.getByRole('button', { name: /guardar/i }).click()
  await page.waitForTimeout(1500)
  ok(await d.getByText(/entre 3 y 120 caracteres/).isVisible(), 'C8 el diálogo muestra el error y no se cierra')
  await d.getByRole('button', { name: /cancelar|cerrar/i }).first().click()

  // C7 · publicar hoy
  await page.getByRole('button', { name: /Publicar versión 1/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /publicar/i }).last().click()
  await page.waitForURL((u) => u.pathname === '/reglas', { timeout: 15000 })
  await page.getByText('Versión 1 vigente').waitFor({ timeout: 10000 })
  ok(true, 'C1 «Versión 1 vigente»')
  ok(await page.getByText(`Desde ${ddmm(0)}`).first().isVisible(), `C1 «Desde ${ddmm(0)}»`)
  ok(await page.getByText('QA078 Comentario obligatorio').isVisible(), 'C1 la regla publicada se ve')
  await page.screenshot({ path: `${OUT}/2-vigente.png`, fullPage: true })

  // C4 · filtros
  await page.getByPlaceholder(/Buscar/).or(page.getByLabel('Buscar una regla')).first().fill('llamada efectiva')
  await page.waitForTimeout(500)
  ok(await page.getByText('QA078 Comentario obligatorio').isVisible(), 'C4 el buscador encuentra la regla')
  ok(!(await page.getByText('QA078 Se quita').isVisible()), 'C4 el buscador oculta la otra')
  await page.getByRole('button', { name: /Quitar filtros/ }).click()
  await page.getByLabel('Origen').selectOption('system')
  await page.waitForTimeout(400)
  ok(!(await page.getByText('QA078 Comentario obligatorio').isVisible()), 'C4 filtro «Sistema» oculta las de la gerencia')
  await page.getByRole('button', { name: /Quitar filtros/ }).click()
  await page.getByPlaceholder(/Buscar/).or(page.getByLabel('Buscar una regla')).first().fill('zzzz')
  ok(await page.getByText('Ninguna regla coincide').isVisible(), 'C4 estado vacío del filtro')
  await page.getByRole('button', { name: /Quitar filtros/ }).click()

  // C6/C7 · borrador 2: cambiar, quitar, programar
  await page.getByRole('button', { name: 'Editar reglas' }).or(page.getByRole('link', { name: 'Editar reglas' })).first().click()
  await page.waitForURL(/\/reglas\/editar/, { timeout: 15000 })
  const card = (t) => page.locator('li, article, [data-rule]', { hasText: t }).last()
  await card('QA078 Comentario obligatorio').getByRole('button', { name: 'Editar' }).click()
  await page.getByRole('dialog').getByLabel('Explicación').fill('Toda llamada efectiva lleva comentario de una línea.')
  await page.getByRole('dialog').getByRole('button', { name: /guardar/i }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  ok(await card('QA078 Comentario obligatorio').getByText('Cambiada').isVisible(), 'C6 marca «Cambiada»')
  await card('QA078 Se quita').getByRole('button', { name: 'Quitar' }).click()
  const confirm = page.getByRole('dialog')
  if (await confirm.count()) await confirm.getByRole('button', { name: /quitar/i }).last().click()
  await page.waitForTimeout(800)
  ok(await page.getByText('Quitadas en este borrador').isVisible(), 'C6 sección «Quitadas en este borrador»')
  await page.screenshot({ path: `${OUT}/3-borrador.png`, fullPage: true })
  await page.getByLabel('Rige desde').fill(iso(3))
  await page.getByRole('button', { name: /Publicar versión 2/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /publicar/i }).last().click()
  await page.waitForURL((u) => u.pathname === '/reglas', { timeout: 15000 })
  await page.waitForTimeout(800)
  ok(await page.getByText('Versión 1 vigente').isVisible(), 'C3 hoy sigue vigente la versión 1')
  ok(await page.getByText(`Versión 2 programada desde ${ddmm(3)}`).isVisible(), 'C3 aviso de versión 2 programada')

  // C5 · versiones
  await page.getByRole('button', { name: /Versiones/ }).or(page.getByRole('link', { name: /Versiones/ })).first().click()
  await page.waitForTimeout(600)
  ok(await page.getByText(/· Programada$/).first().isVisible(), 'C5 etiqueta «Programada»')
  ok(await page.getByText(/Publicada por MAYA SALINAS/i).first().isVisible(), 'C5 «Publicada por» Maya')
  await page.screenshot({ path: `${OUT}/4-versiones.png`, fullPage: true })
  const v1 = sql('select id from public.rulebook_versions where number = 1;')
  await page.goto(`${BASE}/reglas?version=${v1}`)
  await page.getByText('Volver a la vigente').waitFor({ timeout: 10000 })
  ok(await page.getByText('QA078 Se quita').isVisible(), 'C5 la versión 1 se ve con su regla (solo lectura)')
  ok((await page.getByRole('button', { name: 'Editar' }).count()) === 0, 'C5 la versión anterior no se edita')

  // Descartar borrador
  await page.goto(`${BASE}/reglas/editar`)
  await page.getByRole('button', { name: 'Descartar borrador' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /descartar/i }).last().click()
  await page.waitForURL((u) => u.pathname === '/reglas', { timeout: 15000 })
  ok(sql("select count(*) from public.rulebook_versions where status = 'draft';") === '0', 'C7 descartar borra el borrador')

  // C10 · 360 px
  const m = await browser.newPage({ viewport: { width: 360, height: 780 } })
  await login(m, 'maya')
  await m.goto(`${BASE}/reglas`)
  await m.getByText('Reglamento de Captación').first().waitFor({ timeout: 15000 })
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  ok(overflow <= 0, `C10 360 px sin desborde (sobra ${overflow}px)`)
  await m.screenshot({ path: `${OUT}/5-celular.png`, fullPage: true })

  ok(errors.length === 0, `sin errores de página (${errors.join(' | ')})`)
  await browser.close()
  clean()
  const fails = results.filter(([c]) => !c).length
  console.log(`\n${results.length - fails}/${results.length} ok`)
  process.exit(fails ? 1 : 0)
}
run().catch((e) => { console.error(e); try { clean() } catch {} process.exit(1) })
