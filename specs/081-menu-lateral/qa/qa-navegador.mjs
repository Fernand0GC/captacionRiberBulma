// QA de navegador · spec 081 (menú lateral con desplazamiento y grupos). Uso: node qa-navegador.mjs (app en BASE).
// Cuentas seed, clave Captacion.2026. Solo lee: no cambia datos.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
const require = createRequire(import.meta.url)
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const BASE = process.env.BASE ?? 'http://localhost:5181'
const OUT = process.env.OUT ?? '/private/tmp/claude-502/s/694136278938/scratchpad/qa081'
const results = []
const ok = (cond, name) => { results.push([!!cond, name]); console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`) }
const GROUPS = ['Día a día', 'Planificación', 'Clientes y equipo', 'Administración']

const login = async (page, user) => {
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Usuario').fill(user)
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: /ingresar|entrar/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
}

// Caja de un elemento dentro de la ventana visible (no tapado por estar fuera de pantalla).
const inView = async (loc, height) => {
  const b = await loc.boundingBox()
  return !!b && b.y >= 0 && b.y + b.height <= height + 0.5
}

const run = async () => {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: !process.env.VISIBLE })
  const errors = []
  const open = async (user, width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height } })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(String(e)))
    await login(page, user)
    await page.waitForTimeout(1200)
    return { ctx, page }
  }

  // C1 · Gerente y Sistemas en laptops: la rueda llega hasta la última opción; arriba y abajo fijos.
  for (const [user, last] of [['gerente', 'Reglas'], ['admin', 'Catálogo']]) {
    for (const [w, h] of [[1366, 768], [1440, 800]]) {
      const { ctx, page } = await open(user, w, h)
      const aside = page.locator('aside')
      const nav = aside.getByRole('navigation', { name: 'Secciones' })
      const link = nav.getByRole('link', { name: last, exact: true })
      const salir = aside.getByRole('button', { name: /salir/i })
      const logo = aside.getByAltText('Riber Bulma')
      await page.goto(`${BASE}/panel`)
      await page.waitForTimeout(1000)
      ok(await inView(salir, h), `C1 ${user} ${w}×${h}: «Salir» visible al entrar`)
      const box = await nav.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(80) }
      await page.waitForTimeout(300)
      ok(await inView(link, h), `C1 ${user} ${w}×${h}: con la rueda se llega a «${last}»`)
      ok(await inView(salir, h), `C1 ${user} ${w}×${h}: «Salir» sigue visible tras desplazar`)
      ok(await inView(logo, h), `C1 ${user} ${w}×${h}: el logo sigue arriba tras desplazar`)
      ok((await page.evaluate(() => window.scrollY)) === 0, `C1 ${user} ${w}×${h}: seguir girando la rueda al final del menú no mueve la página`)
      if (w === 1366) await page.screenshot({ path: `${OUT}/c1-${user}-abajo.png` })
      await ctx.close()
    }
  }

  // C2 · Títulos de grupo
  {
    const { ctx, page } = await open('gerente', 1440, 900)
    const nav = page.locator('aside').getByRole('navigation', { name: 'Secciones' })
    const names = await nav.getByRole('group').evaluateAll((gs) => gs.map((g) => g.getAttribute('aria-label')))
    ok(JSON.stringify(names) === JSON.stringify(GROUPS), `C2 gerente ve los 4 grupos en orden (${names.join(' · ')})`)
    for (const t of GROUPS) ok((await nav.getByRole('group', { name: t }).locator('p', { hasText: new RegExp(`^${t}$`, 'i') }).count()) === 1, `C2 el grupo «${t}» muestra su título`)
    ok((await nav.getByRole('group', { name: 'Día a día' }).getByRole('link', { name: /Mis contactos/ }).count()) === 1, 'C2 «Mis contactos» queda en «Día a día»')
    await page.screenshot({ path: `${OUT}/c2-gerente.png` })
    await ctx.close()
  }
  {
    const { ctx, page } = await open('enc.verdolago', 1440, 900)
    const nav = page.locator('aside').getByRole('navigation', { name: 'Secciones' })
    ok((await nav.getByRole('group', { name: 'Día a día' }).count()) === 1, 'C2 encargada ve «Día a día»')
    ok((await nav.getByRole('group', { name: 'Administración' }).count()) === 0, 'C2 encargada sin permisos: sin título «Administración»')
    await ctx.close()
  }

  // C3 · Menú de campo sin títulos
  for (const user of ['aux.verdolago', 'cobros.verdolago']) {
    const { ctx, page } = await open(user, 1440, 900)
    const nav = page.locator('aside').getByRole('navigation', { name: 'Secciones' })
    let titles = 0
    for (const t of GROUPS) titles += await nav.getByRole('group', { name: t }).count()
    ok(titles === 0, `C3 ${user}: sin títulos de grupo`)
    ok((await nav.getByRole('link').count()) > 0, `C3 ${user}: conserva sus opciones`)
    await ctx.close()
  }

  // C4 · Entrar directo a una página de abajo deja su opción visible y marcada
  {
    const { ctx, page } = await open('admin', 1366, 768)
    await page.goto(`${BASE}/reglas`)
    await page.waitForTimeout(1500)
    const active = page.locator('aside').locator('a[aria-current="page"]')
    ok((await active.innerText()).includes('Reglas'), 'C4 /reglas: «Reglas» marcada')
    ok(await inView(active, 768), 'C4 /reglas: «Reglas» visible sin desplazar a mano')
    ok((await page.evaluate(() => window.scrollY)) === 0, 'C4 /reglas: la página principal no se movió')
    await page.screenshot({ path: `${OUT}/c4-admin-reglas.png` })
    await ctx.close()
  }

  // C6 · Celular 360 px: ☰ con grupos, se desplaza, sin desborde
  {
    const { ctx, page } = await open('admin', 360, 740)
    await page.getByRole('button', { name: 'Abrir menú' }).click()
    const dialog = page.getByRole('dialog', { name: 'Menú' })
    await dialog.waitFor()
    for (const t of GROUPS) ok((await dialog.getByRole('group', { name: t }).count()) === 1, `C6 celular: grupo «${t}»`)
    const cat = dialog.getByRole('link', { name: 'Catálogo', exact: true })
    await cat.scrollIntoViewIfNeeded()
    ok(await inView(cat, 740), 'C6 celular: se llega a «Catálogo»')
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    ok(!over, 'C6 celular: la página no desborda a lo ancho')
    const panelOver = await dialog.evaluate((d) => [...d.querySelectorAll('div')].some((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible'))
    ok(!panelOver, 'C6 celular: el panel ☰ no tiene desplazamiento horizontal')
    await page.screenshot({ path: `${OUT}/c6-celular.png` })
    await cat.click()
    await page.waitForURL(/admin\/catalogo/)
    ok((await dialog.count()) === 0, 'C6 celular: tocar una opción cierra el menú')
    await ctx.close()
  }

  ok(errors.length === 0, `sin errores de página${errors.length ? `: ${errors.join(' | ')}` : ''}`)
  await browser.close()
  const fails = results.filter(([c]) => !c).length
  console.log(`\n${results.length - fails}/${results.length} ok · capturas en ${OUT}`)
  process.exit(fails ? 1 : 0)
}

run().catch((e) => { console.error(e); process.exit(1) })
