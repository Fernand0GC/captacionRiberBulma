// QA navegador 062 sobre ab5c843 · app local :5181 · caso sembrado: Verdolago hoy, compartidas 2 con meta + 8 N/C.
import { createRequire } from 'node:module'
const require = createRequire('/Users/daniel/Documents/RB-union/worktrees/captacion-062/package.json')
const { chromium } = require('@playwright/test')

const BASE = 'http://localhost:5181'
const OUT = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'OK ' : 'FALLA'} · ${name}${detail ? ' · ' + detail : ''}`) }

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
async function session(user, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(BASE + '/')
  await page.getByLabel('Usuario').fill(user)
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(1500)
  return { ctx, page, errors }
}
async function text(page, path) {
  await page.goto(BASE + path)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1200)
  return page.innerText('body')
}
function sharesCard(t) {
  const i = t.indexOf('Compartidas')
  return i < 0 ? '' : t.slice(i, i + 220).replace(/\s+/g, ' ')
}

for (const width of [360, 1280]) {
  const { ctx, page, errors } = await session('enc.verdolago', width)
  await text(page, '/metas')
  await page.getByRole('button', { name: 'Diarias', exact: true }).or(page.getByRole('tab', { name: 'Diarias' })).first().click()
  await page.waitForLoadState('networkidle'); await page.waitForTimeout(1000)
  const metas = await page.innerText('body')
  const card = sharesCard(metas)
  check(`[${width}] Metas: compartidas 2 / 10`, /2 \/ 10/.test(card), card.slice(0, 120))
  check(`[${width}] Metas: 20 %`, /20\s?%/.test(card))
  check(`[${width}] Metas: no dice «cumplida» en compartidas`, !/cumplida/.test(card))
  check(`[${width}] Metas: total realizado 10`, metas.includes('Total de compartidas realizadas · 10'))
  check(`[${width}] Metas: faltan 8`, /faltan 8/.test(card))
  await page.screenshot({ path: `${OUT}/metas-${width}.png`, fullPage: true })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  check(`[${width}] Metas: sin desborde horizontal`, !overflow)

  const panel = await text(page, '/panel')
  check(`[${width}] Panel: total realizado 10`, panel.includes('Total de compartidas realizadas · 10'))
  check(`[${width}] Panel: compartidas 2 / 10`, /2 \/ 10/.test(sharesCard(panel)))
  await page.screenshot({ path: `${OUT}/panel-${width}.png`, fullPage: true })

  const plan = await text(page, '/planificacion')
  check(`[${width}] Planificación carga y muestra N/C`, /no corresponde/i.test(plan))
  await page.screenshot({ path: `${OUT}/planificacion-${width}.png`, fullPage: true })

  const cal = await text(page, '/calendario')
  check(`[${width}] Calendario carga`, cal.length > 50 && !/Algo salió mal|Error inesperado/.test(cal))

  check(`[${width}] Sin errores de página ni de consola`, errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

// Gerente: el formulario de nueva asignación sigue ofreciendo «No corresponde» (smoke del diálogo).
{
  const { ctx, page, errors } = await session('gerente', 1280)
  await text(page, '/planificacion')
  const btn = page.getByRole('button', { name: /＋ (Mañana|Tarde)/ }).first()
  const has = await btn.count()
  check('Gerente: Planificación tiene botón para nueva asignación', has > 0)
  check('Gerente: sin errores de página ni de consola', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

await browser.close()
const failed = results.filter((r) => !r.ok).length
console.log(`\nRESULTADO: ${results.length - failed}/${results.length}`)
process.exit(failed ? 1 : 0)
