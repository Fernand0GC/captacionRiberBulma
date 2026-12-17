// QA de navegador · spec 079 (permiso «Reglas»). Uso: node qa-navegador.mjs (app en BASE; base local con la 079).
// Cuentas seed: gerente (Gerente) y jefe.ventas (Jefe de ventas, sucursales 5 y 7); clave Captacion.2026.
// Deja la base como estaba: quita el permiso de jefe.ventas y borra solo el borrador que crea.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
const require = createRequire(import.meta.url)
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const BASE = process.env.BASE ?? 'http://localhost:5179'
const OUT = process.env.OUT ?? '/private/tmp/claude-502/s/694136278938/scratchpad/qa079'
const JEFE = '00000000-0000-4000-8000-000000000009'
const sql = (q) => execSync('docker exec -i supabase_db_riber-captacion psql -U postgres -At', { input: q }).toString().trim()
const results = []
const ok = (cond, name) => { results.push([!!cond, name]); console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`) }
const noRulebook = () => sql(`delete from public.profile_permissions where profile_id = '${JEFE}' and permission = 'rulebook';`)
const draftsBefore = sql(`select coalesce(string_agg(id::text, ','), '') from public.rulebook_versions where status = 'draft';`)

const login = async (page, user) => {
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Usuario').fill(user)
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: /ingresar|entrar/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
}
const rulesLink = (page) => page.getByRole('link', { name: 'Reglas', exact: true })
const jefeSwitch = (page) => page.getByRole('switch', { name: 'Reglas: Jefe de Ventas Prueba' })

const run = async () => {
  mkdirSync(OUT, { recursive: true })
  noRulebook()
  const browser = await chromium.launch({ headless: !process.env.VISIBLE })
  const errors = []
  const open = async (user, width = 1366) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(String(e)))
    await login(page, user)
    return { ctx, page }
  }

  // C3 / C4 · jefe sin la casilla
  {
    const { ctx, page } = await open('jefe.ventas')
    await page.waitForTimeout(1500)
    ok((await rulesLink(page).count()) === 0, 'C3 jefe sin casilla: no ve «Reglas» en el menú')
    await page.goto(`${BASE}/reglas`)
    await page.waitForTimeout(1500)
    ok((await page.getByText('Reglamento de Captación').count()) === 0, 'C3 jefe sin casilla: /reglas no entra')
    await page.goto(`${BASE}/permisos`)
    await page.getByRole('switch').first().waitFor({ timeout: 15000 })
    ok((await page.getByRole('switch', { name: /^Reglas:/ }).count()) === 0, 'C4 el jefe no ve casillas «Reglas»')
    ok((await page.locator('main').getByText('Jefe de Ventas Prueba', { exact: true }).count()) === 0, 'C4 el jefe no se ve a sí mismo ni a otros jefes')
    ok((await page.getByRole('switch', { name: /^Planificar:/ }).count()) > 0, 'C4 sus otras casillas siguen')
    await page.screenshot({ path: `${OUT}/1-jefe-permisos.png`, fullPage: true })
    await ctx.close()
  }

  // C1 · la gerente ve al jefe y le da «Reglas»
  {
    const { ctx, page } = await open('gerente')
    await page.goto(`${BASE}/permisos`)
    await jefeSwitch(page).waitFor({ timeout: 15000 })
    const row = page.locator('li', { has: page.getByText('Jefe de Ventas Prueba', { exact: true }) })
    const sub = await row.locator('p').nth(1).innerText()
    ok(/Jefe de ventas/.test(sub) && sub.includes(',') && /jefe\.ventas/.test(sub), `C1 fila del jefe con rol y sucursales («${sub}»)`)
    ok((await jefeSwitch(page).getAttribute('aria-checked')) === 'false', 'C1 la casilla arranca desmarcada')
    ok((await row.getByRole('switch').count()) === 1, 'C1 el jefe solo tiene la casilla «Reglas»')
    ok(await page.getByText(/Ver, escribir y publicar el reglamento/).isVisible(), 'C1 la ayuda explica «Reglas»')

    // C8 · si el servidor rechaza, la casilla vuelve y avisa (sin conexión, TanStack deja el cambio en espera)
    const reject = (route) => route.fulfill({ status: 400, contentType: 'application/json',
      body: JSON.stringify({ code: 'P0001', message: 'forbidden', details: null, hint: null }) })
    await page.route('**/rest/v1/rpc/permission_set', reject)
    await jefeSwitch(page).click()
    await page.waitForTimeout(1500)
    const toastText = (await page.locator('[aria-live="polite"]').innerText()).trim()
    ok((await jefeSwitch(page).getAttribute('aria-checked')) === 'false', 'C8 si falla, la casilla vuelve a como estaba')
    ok(toastText.length > 0, `C8 aparece un aviso («${toastText}»)`)
    ok(sql(`select count(*) from public.profile_permissions where profile_id = '${JEFE}' and permission = 'rulebook';`) === '0',
      'C8 no se guardó nada')
    await page.unroute('**/rest/v1/rpc/permission_set', reject)
    await page.waitForTimeout(3000)

    await jefeSwitch(page).click()
    await page.waitForTimeout(2000)
    ok((await jefeSwitch(page).getAttribute('aria-checked')) === 'true', 'C1 la gerente la marca')
    ok(sql(`select count(*) from public.profile_permissions where profile_id = '${JEFE}' and permission = 'rulebook';`) === '1',
      'C1 queda guardado en la base')
    await page.screenshot({ path: `${OUT}/2-gerente-permisos.png`, fullPage: true })
    await ctx.close()
  }

  // C2 · el jefe con la casilla trabaja como Gerencia
  {
    const { ctx, page } = await open('jefe.ventas')
    await rulesLink(page).first().waitFor({ timeout: 15000 })
    ok(await rulesLink(page).first().isVisible(), 'C2 el jefe con casilla ve «Reglas»')
    await rulesLink(page).first().click()
    await page.getByText('Reglamento de Captación').first().waitFor({ timeout: 15000 })
    ok(true, 'C2 entra a /reglas')
    await page.getByRole('button', { name: 'Escribir reglas' }).or(page.getByRole('link', { name: 'Escribir reglas' })).first().click()
    await page.waitForURL(/\/reglas\/editar/, { timeout: 15000 })
    await page.getByRole('button', { name: 'Agregar regla' }).click()
    const d = page.getByRole('dialog')
    await d.getByLabel('Grupo').selectOption({ index: 1 })
    await d.getByLabel('Título').fill('QA079 Regla del jefe')
    await d.getByLabel('Explicación').fill('Escrita por el jefe de ventas con el permiso.')
    await d.getByRole('button', { name: /guardar/i }).click()
    await d.waitFor({ state: 'hidden', timeout: 10000 })
    ok(await page.getByText('QA079 Regla del jefe').isVisible(), 'C2 el jefe escribe en el borrador')
    ok(await page.getByText(/Editado por Jefe de Ventas Prueba/i).first().isVisible(), 'C2 queda a su nombre')
    ok(await page.getByRole('button', { name: /publicar/i }).first().isVisible(), 'C2 tiene el botón para publicar')
    await page.screenshot({ path: `${OUT}/3-jefe-reglas.png`, fullPage: true })
    await ctx.close()
  }

  // C6 · la gerente se lo quita; celular 360 px
  {
    const { ctx, page } = await open('gerente', 360)
    await page.goto(`${BASE}/permisos`)
    await jefeSwitch(page).waitFor({ timeout: 15000 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    ok(!overflow, 'Celular 360 px: Permisos no desborda')
    await page.screenshot({ path: `${OUT}/4-celular.png`, fullPage: true })
    await jefeSwitch(page).click()
    await page.waitForTimeout(2000)
    ok((await jefeSwitch(page).getAttribute('aria-checked')) === 'false', 'C6 la gerente se la quita')
    await ctx.close()
  }
  {
    const { ctx, page } = await open('jefe.ventas')
    await page.waitForTimeout(1500)
    ok((await rulesLink(page).count()) === 0, 'C6 al volver a entrar, el jefe ya no ve «Reglas»')
    await ctx.close()
  }

  // C9 · la gerente sigue entrando por rol
  {
    const { ctx, page } = await open('gerente')
    await rulesLink(page).first().waitFor({ timeout: 15000 })
    ok(await rulesLink(page).first().isVisible(), 'C9 la gerente sigue viendo «Reglas»')
    await ctx.close()
  }

  ok(errors.length === 0, `sin errores de página (${errors.join(' | ')})`)
  await browser.close()
}

try {
  await run()
} finally {
  noRulebook()
  const keep = draftsBefore ? `and id not in (${draftsBefore.split(',').map((x) => `'${x}'`).join(',')})` : ''
  sql(`delete from public.rulebook_rules where version_id in (select id from public.rulebook_versions where status = 'draft' ${keep});
       delete from public.rulebook_versions where status = 'draft' ${keep};`)
  const failed = results.filter(([c]) => !c).length
  console.log(`\n${results.length - failed}/${results.length} ok`)
  process.exitCode = failed ? 1 : 0
}
