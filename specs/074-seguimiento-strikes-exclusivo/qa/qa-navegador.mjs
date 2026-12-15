// QA de navegador · spec 074. Uso: node qa-navegador.mjs  (app en BASE; base local con migraciones 074)
// Cliente de prueba (sin gestiones, con historial de asignación): «QA 074 Recorrido» (…8074-…005), asignado a aux.verdolago.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const BASE = process.env.BASE ?? 'http://localhost:5181'
const OUT = process.env.OUT ?? '/private/tmp/claude-502/s/677899932226/scratchpad/qa074'
const CLIENT = process.env.CLIENT ?? '00000000-0000-4000-8074-000000000005'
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
const openClient = async (page) => {
  await page.goto(`${BASE}/cliente/${CLIENT}`)
  await page.getByRole('button', { name: 'Registrar contacto' }).first().waitFor({ timeout: 15000 })
}
const dialog = (page) => page.getByRole('dialog')
const radio = (page, name) => dialog(page).getByRole('radio', { name, exact: false })

const run = async () => {
  const { mkdirSync } = await import('node:fs'); mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: !process.env.VISIBLE })
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))

  // ── A · La auxiliar responsable ──
  await login(page, 'aux.verdolago')
  await openClient(page)
  await page.getByRole('button', { name: 'Registrar contacto' }).first().click()
  await radio(page, 'Mensaje').click()
  ok(await radio(page, 'Esperando respuesta').isVisible(), 'H1.2 con Mensaje aparece «Esperando respuesta»')
  ok(await dialog(page).getByText('no cuenta como intento').isVisible(), 'H1.2 subtítulo «no cuenta como intento»')
  ok(!(await radio(page, 'No contestó').isVisible().catch(() => false)), 'H1.2 con Mensaje no aparece «No contestó»')
  await page.screenshot({ path: `${OUT}/a1-mensaje.png` })
  await radio(page, 'Llamada WhatsApp').click()
  ok(await radio(page, 'No contestó').isVisible(), 'H1.2 con Llamada WhatsApp aparece «No contestó»')
  ok(await dialog(page).getByText('quedan 3 de 3').isVisible(), 'H2.5 aviso «quedan 3 de 3»')
  ok(!(await radio(page, 'Esperando respuesta').isVisible().catch(() => false)), 'H1.2 con llamada no aparece «Esperando respuesta»')
  await radio(page, 'En tienda').click()
  ok(!(await radio(page, 'No contestó').isVisible().catch(() => false)) && !(await radio(page, 'Esperando respuesta').isVisible().catch(() => false)),
    'H1.2 en tienda no aparece ninguno de los dos')
  ok(!(await dialog(page).getByText('¿Por qué lo atiendes tú?').isVisible().catch(() => false)), 'H3.4 la responsable no ve el motivo')
  await radio(page, 'Llamada WhatsApp').click()
  await radio(page, 'No contestó').click()
  await dialog(page).getByRole('button', { name: 'Guardar' }).click()
  await dialog(page).waitFor({ state: 'detached', timeout: 10000 })
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Registrar contacto' }).first().click()
  await radio(page, 'Llamada WhatsApp').click()
  ok(await dialog(page).getByText('hoy ya contó · no suma').isVisible(), 'H2.5 tras un strike hoy: «hoy ya contó · no suma»')
  await page.screenshot({ path: `${OUT}/a2-hoy-ya-conto.png` })
  await dialog(page).getByRole('button', { name: 'Cancelar' }).click()

  // ── B · La encargada cubre y reasigna ──
  await login(page, 'enc.verdolago')
  await openClient(page)
  await page.getByRole('button', { name: 'Registrar contacto' }).first().click()
  ok(await dialog(page).getByText('¿Por qué lo atiendes tú?').isVisible(), 'H3.1 la encargada ve «¿Por qué lo atiendes tú?»')
  ok(await dialog(page).getByText('Le corresponde a Auxiliar Verdolago').isVisible(), 'H3.1 «Le corresponde a Auxiliar Verdolago»')
  await radio(page, 'Mensaje').click()
  await radio(page, 'Esperando respuesta').click()
  ok(await dialog(page).getByRole('button', { name: 'Guardar' }).isDisabled(), 'H3.1 sin motivo, Guardar deshabilitado')
  await radio(page, 'Vacaciones').click()
  ok(await dialog(page).getByRole('button', { name: 'Guardar' }).isEnabled(), 'H3.1 con motivo, Guardar habilitado')
  await page.screenshot({ path: `${OUT}/b1-cubre.png` })
  await dialog(page).getByRole('button', { name: 'Guardar' }).click()
  await dialog(page).waitFor({ state: 'detached', timeout: 10000 })
  await page.waitForTimeout(1000)
  ok(await page.getByText('cubre a Auxiliar Verdolago (Vacaciones)').first().isVisible(), 'H3.3 historial «cubre a Auxiliar Verdolago (Vacaciones)»')
  ok(await page.getByText('Esperando respuesta').first().isVisible(), 'RF-7407 historial muestra «Esperando respuesta»')

  const owner = page.locator('select').filter({ has: page.locator('option', { hasText: 'Supervisor Verdolago' }) }).first()
  await owner.selectOption({ label: await owner.locator('option', { hasText: 'Supervisor Verdolago' }).first().innerText() })
  ok(await dialog(page).getByText('¿Por qué cambias el responsable?').first().isVisible(), 'H4.1 la ficha pide «¿Por qué cambias el responsable?»')
  const reassign = dialog(page).getByRole('button', { name: 'Reasignar' })
  ok(await reassign.isDisabled(), 'H4.1 sin motivo, Reasignar deshabilitado')
  await radio(page, 'Otro').click()
  ok(await reassign.isDisabled(), 'H4.1 «Otro» sin observación, deshabilitado')
  await dialog(page).getByLabel('Observación').fill('equilibrar carga QA')
  ok(await reassign.isEnabled(), 'H4.1 «Otro» con observación, habilitado')
  await page.screenshot({ path: `${OUT}/b2-reasignar.png` })
  await reassign.click()
  await dialog(page).waitFor({ state: 'detached', timeout: 10000 })
  await page.waitForTimeout(1000)
  ok(await page.getByText(/Otro · equilibrar carga QA/).first().isVisible(), 'H4.1 historial «Otro · equilibrar carga QA»')
  await page.screenshot({ path: `${OUT}/b3-historial.png`, fullPage: true })

  // ── C · Celular 360 px ──
  await page.setViewportSize({ width: 360, height: 740 })
  await openClient(page)
  await page.getByRole('button', { name: 'Registrar contacto' }).first().click()
  await page.waitForTimeout(400)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth)
  ok(overflow <= 360, `360 px: el diálogo no desborda (scrollWidth ${overflow})`)
  await page.screenshot({ path: `${OUT}/c1-360.png` })

  ok(errors.length === 0, `sin errores de página (${errors.join(' | ')})`)
  await browser.close()
  const pass = results.filter(([c]) => c).length
  console.log(`\nQA 074: ${pass}/${results.length}`)
  process.exit(pass === results.length ? 0 : 1)
}
run().catch((e) => { console.error(e); process.exit(1) })
