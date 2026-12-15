// QA de navegador · spec 074 v2. Uso: node qa-navegador-v2.mjs (app en BASE; base local con la migración v2 y
// datos-qa-v2.sql). Cuentas: enc.verdolago, aux.verdolago (clave Captacion.2026).
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const BASE = process.env.BASE ?? 'http://localhost:5181'
const OUT = process.env.OUT ?? '/private/tmp/claude-502/s/677899932226/scratchpad/qa074v2'
const AUX_CLIENT = '00000000-0000-4000-8074-000000000005' // de aux.verdolago (QA v1)
const SIETE = '00000000-0000-4000-8074-000000000111'
const TRES = '00000000-0000-4000-8074-000000000113'
const VAC = '00000000-0000-4000-8074-0000000000b1'
const results = []
const ok = (cond, name) => { results.push([!!cond, name]); console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`) }
const visible = async (loc) => loc.first().isVisible().catch(() => false)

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

const run = async () => {
  const { mkdirSync } = await import('node:fs'); mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: !process.env.VISIBLE })
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))

  // ── H3 · La encargada ve la ficha de un cliente de la auxiliar, sin «Registrar contacto» ──
  await login(page, 'enc.verdolago')
  await page.goto(`${BASE}/cliente/${AUX_CLIENT}`)
  await page.getByText('Responsable', { exact: true }).first().waitFor({ timeout: 15000 })
  ok(await visible(page.getByText('Si no está, traspasa sus clientes desde Actividad.')), 'H3.2 «Lo sigue … Si no está, traspasa sus clientes desde Actividad.»')
  ok(!(await visible(page.getByRole('button', { name: 'Registrar contacto' }))), 'H3.2 la encargada no ve «Registrar contacto»')
  await page.screenshot({ path: `${OUT}/h3-ficha-ajena.png` })

  // ── H4 · Ficha de un cliente de 3 días: selector bloqueado con el texto de ayuda ──
  await page.goto(`${BASE}/cliente/${TRES}`)
  await page.getByLabel('Responsable').waitFor({ timeout: 15000 })
  ok(await page.getByLabel('Responsable').isDisabled(), 'H4.8 selector de responsable deshabilitado (3 días)')
  ok(await visible(page.getByText('todavía están dentro de los 5 días')), 'H4.3 texto «dentro de los 5 días»')
  await page.screenshot({ path: `${OUT}/h4-ficha-3-dias.png` })
  // 7 días: el selector está habilitado
  await page.goto(`${BASE}/cliente/${SIETE}`)
  await page.getByLabel('Responsable').waitFor({ timeout: 15000 })
  ok(!(await page.getByLabel('Responsable').isDisabled()), 'H4.1 selector habilitado (7 días sin contactar)')

  // ── H7 · Seguimientos: «Sin contactar +5 días» ──
  await page.goto(`${BASE}/gestion?ver=seguimiento&periodo=mes`)
  const toggle = page.getByRole('button', { name: /Sin contactar \+5 días/ })
  await toggle.waitFor({ timeout: 15000 })
  await page.waitForTimeout(1200)
  const label = (await toggle.textContent()) ?? ''
  const n = Number(label.match(/·\s*(\d+)/)?.[1] ?? -1)
  ok(n >= 2, `H7.1 interruptor con cantidad (${label.trim()})`)
  const vencidos = page.getByRole('button', { name: 'Solo vencidos' })
  const bv = await vencidos.boundingBox(); const bt = await toggle.boundingBox()
  ok(bv && bt && bt.x >= bv.x, 'H7.1 el interruptor va junto a «Solo vencidos»')
  await page.screenshot({ path: `${OUT}/h7-apagado.png` })
  await toggle.click()
  await page.waitForTimeout(1500)
  ok(page.url().includes('sin_contactar_5d'), 'H7.2 el interruptor queda en la URL')
  ok(await visible(page.getByText('QA074 Nueve Dias Sin Contacto')), 'H7.2 aparece el de 9 días')
  ok(await visible(page.getByText('QA074 Siete Dias Sin Contacto')), 'H7.2 aparece el de 7 días')
  ok(!(await visible(page.getByText('QA074 Tres Dias Sin Contacto'))), 'H7.3 no aparece el de 3 días')
  ok(await visible(page.getByText(/Sin contactar · 9 días/)), 'H7.2 marca «Sin contactar · 9 días»')
  await page.screenshot({ path: `${OUT}/h7-encendido.png`, fullPage: true })

  // ── H6 · Traspasar clientes desde Actividad ──
  await page.goto(`${BASE}/gestion?ver=actividad&periodo=mes&persona=${VAC}&metrica=assigned`)
  const tbtn = page.getByRole('button', { name: 'Traspasar clientes' })
  await tbtn.first().waitFor({ timeout: 15000 }).catch(() => {})
  ok(await visible(tbtn), 'H6.1 botón «Traspasar clientes» en «Clientes asignados»')
  await page.screenshot({ path: `${OUT}/h6-modal-asignados.png` })
  if (await visible(tbtn)) {
    await tbtn.first().click()
    const dlg = page.getByRole('dialog', { name: /Traspasar clientes de/ })
    await dlg.waitFor({ timeout: 10000 })
    ok(await visible(dlg.getByText('Traspasar clientes de Aux Vacaciones QA')), 'H6.1 título con el nombre')
    ok(await visible(dlg.getByText('6 clientes en proceso')), 'H6.1 «6 clientes en proceso»')
    ok(await visible(dlg.getByText('0 de 6')), 'H6.1 total «0 de 6»')
    const go = dlg.getByRole('button', { name: /Traspasar \d+ clientes/ })
    ok(await go.isDisabled(), 'H6.2 botón deshabilitado sin motivo ni personas')
    await dlg.getByRole('radio', { name: 'Vacaciones' }).click()
    await dlg.getByText(/Auxiliar Verdolago · Ya tiene/).click()
    await dlg.getByText(/Supervisor Verdolago · Ya tiene/).click()
    await page.waitForTimeout(300)
    ok(await visible(dlg.getByText('6 de 6')), 'H6.2 propuesta completa «6 de 6»')
    await page.screenshot({ path: `${OUT}/h6-dialogo.png` })
    // Cambiar a mano: la suma deja de dar y el botón se deshabilita
    const r1 = dlg.getByLabel('Recibe Auxiliar Verdolago')
    const v1 = Number(await r1.inputValue())
    await r1.fill(String(v1 + 1))
    ok(await go.isDisabled(), 'H6.2 si la suma no da el total, botón deshabilitado')
    ok(await visible(dlg.locator('.text-rb-red', { hasText: '7 de 6' })), 'H6.2 total en rojo')
    await r1.fill(String(v1))
    // Destildar uno
    await dlg.getByText('Ver los 6 clientes').click()
    await dlg.getByText('QA074 Traspaso Seis').click()
    await page.waitForTimeout(300)
    ok(await visible(dlg.getByText('5 de 5')), 'H6.3 al destildar, el total pasa a 5 y se recalcula')
    // 360 px: sin desborde
    await page.setViewportSize({ width: 360, height: 760 })
    await page.waitForTimeout(300)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    ok(!overflow, 'H6 a 360 px el diálogo no desborda')
    await page.screenshot({ path: `${OUT}/h6-360.png` })
    await page.setViewportSize({ width: 1280, height: 900 })
    await go.click()
    await page.getByText('✓ 5 clientes traspasados').waitFor({ timeout: 10000 }).catch(() => {})
    ok(await visible(page.getByText('✓ 5 clientes traspasados')), 'H6.4 aviso «✓ 5 clientes traspasados»')
  }

  // ── H6 · Historial de la ficha traspasada ──
  await page.goto(`${BASE}/cliente/00000000-0000-4000-8074-000000000101`)
  await page.getByText('Responsable', { exact: true }).first().waitFor({ timeout: 15000 })
  ok(await visible(page.getByText(/Traspasado de Aux Vacaciones QA a .* · Vacaciones/)), 'RF-7407 historial «Traspasado de … a … · Vacaciones»')
  await page.screenshot({ path: `${OUT}/h6-historial.png`, fullPage: true })

  // ── H6.7 · Aviso en Gestión por personas dadas de baja ──
  // La encargada de Verdolago no lo ve: la única persona dada de baja con clientes es de Guayaramerín.
  await page.goto(`${BASE}/gestion`)
  await page.waitForTimeout(2000)
  ok(!(await visible(page.getByText(/dadas? de baja todavía tienen? clientes en proceso/))), 'H6.7 la encargada no ve el aviso de otra sucursal')
  await login(page, 'gerente')
  await page.goto(`${BASE}/gestion`)
  await page.waitForTimeout(2500)
  ok(await visible(page.getByText('1 persona dada de baja todavía tiene clientes en proceso')), 'H6.7 la gerencia ve el aviso (Guayaramerín, copia de producción)')
  await page.screenshot({ path: `${OUT}/h6-aviso-gestion.png` })

  // ── H3.5 · La auxiliar responsable sí registra ──
  await login(page, 'aux.verdolago')
  await page.goto(`${BASE}/cliente/${SIETE}`)
  ok(await page.getByRole('button', { name: 'Registrar contacto' }).first().waitFor({ timeout: 15000 }).then(() => true, () => false),
    'H3.5 la responsable ve «Registrar contacto»')

  ok(errors.length === 0, `sin errores de página (${errors.join(' | ')})`)
  await browser.close()
  const failed = results.filter(([c]) => !c).length
  console.log(`\n${results.length - failed}/${results.length} ok`)
  process.exit(failed ? 1 : 0)
}
run().catch((e) => { console.error(e); process.exit(2) })
