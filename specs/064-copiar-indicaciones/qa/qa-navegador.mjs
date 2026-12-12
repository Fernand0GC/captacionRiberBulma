// QA navegador 064 · app local :5181 · gerente copia Verdolago de hoy+50 a hoy+51 (seed.sql).
import { createRequire } from 'node:module'
const require = createRequire('/Users/daniel/Documents/RB-union/worktrees/captacion-064/package.json')
const { chromium } = require('@playwright/test')

const BASE = 'http://localhost:5181'
const OUT = process.argv[2] ?? '.'
const results = []
const ok = (name, pass, detail = '') => {
  results.push({ name, pass })
  console.log(`${pass ? 'OK ' : 'FALLA'} · ${name}${detail ? ' · ' + detail : ''}`)
}
const day = (n) => {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/La_Paz' }))
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
for (const width of [1280, 360]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(BASE + '/')
  await page.getByLabel('Usuario').fill('gerente')
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
  await page.goto(`${BASE}/planificacion?dia=${day(51)}`)
  await page.waitForLoadState('networkidle')
  const select = page.getByLabel('Cargar en')
  if (await select.count()) await select.selectOption({ label: 'Cargar en VERDOLAGO' })
  let confirmText = ''
  page.once('dialog', async (d) => { confirmText = d.message(); await d.accept() })
  await page.getByRole('button', { name: 'Copiar del día anterior' }).click()
  await page.waitForTimeout(2500)
  const body = await page.innerText('body')
  if (width === 1280) {
    ok('Confirmación avisa que se copian con indicaciones', confirmText.includes('Se copian con sus indicaciones.'), confirmText.replace(/\n/g, ' | '))
    ok('Aviso: 1 copiada · 2 ya estaban · 1 con indicaciones completadas',
      body.includes('✓ 1 copiadas del día anterior · 2 ya estaban · 1 con indicaciones completadas'))
    ok('Tarea nueva con sus Indicaciones', body.includes('QA064 sacar los productos afuera'))
    ok('Comentario del resultado no se copia', !body.includes('QA064 comentario que no se copia'))
    ok('Tarea vacía del destino completada', body.includes('QA064 indicacion para completar'))
    ok('Indicaciones propias del destino intactas', body.includes('QA064 propia del destino') && !body.includes('QA064 no pisar'))
  } else {
    ok('[360] Repetir: ya estaban todas, nada que completar', body.includes('Ya estaban todas: no se copió nada (3)'))
    ok('[360] Sin desborde horizontal', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)))
  }
  ok(`[${width}] Sin errores de consola`, errors.length === 0, errors.slice(0, 2).join(' | '))
  await page.screenshot({ path: `${OUT}/planificacion-${width}.png`, fullPage: true })
  await ctx.close()
}
await browser.close()
const fails = results.filter((r) => !r.pass).length
console.log(`\n${results.length - fails}/${results.length} OK`)
process.exit(fails ? 1 : 0)
