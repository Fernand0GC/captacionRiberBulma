// QA de navegador · spec 088, D21. Uso: BASE=http://localhost:5189 node qa-garantia.cjs. VISIBLE=1 para verlo.
// Solo base local, con datos-demo-kardex.sql: lo recarga al empezar y al terminar.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')
const { execFileSync } = require('node:child_process')
const { mkdirSync, readFileSync } = require('node:fs')
const B = process.env.BASE ?? 'http://localhost:5189', OUT = process.env.OUT ?? '/tmp/qa088g'
const psql = (args, input) => execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-At', '-q', '-v', 'ON_ERROR_STOP=1', ...args], { input }).toString().trim()
const sql = (q) => psql(['-c', q]), cargar = () => psql([], readFileSync(__dirname + '/datos-demo-kardex.sql'))
const res = [], ok = (c, n) => { res.push(!!c); console.log(`${c ? 'ok  ' : 'FALLA'} ${n}`) }
const HOY = sql("select (now() at time zone 'America/La_Paz')::date"), AYER = sql("select (now() at time zone 'America/La_Paz')::date - 1")
const G = 'HONOR X6 4-128', T = 'TECNO SPARK 40 4-128' // G: 1 en garantía según el cierre de ayer
;(async () => {
  mkdirSync(OUT, { recursive: true }); cargar()
  const visible = process.env.VISIBLE === '1', errores = []
  const browser = await chromium.launch({ headless: !visible, slowMo: visible ? 500 : 0 })
  const entrar = async (user, width, height) => {
    const p = await (await browser.newContext({ viewport: { width, height } })).newPage(); p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errores.push(user + ': ' + e))
    await p.goto(B + '/login'); await p.getByLabel('Usuario').fill(user); await p.getByLabel('Contraseña').fill('Captacion.2026')
    await p.getByRole('button', { name: /ingresar|entrar/i }).click(); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000, waitUntil: 'commit' })
    return p
  }
  const bloque = async (n, f) => { try { await f() } catch (e) { ok(false, `${n} · ${e.message.split('\n').slice(0, 4).join(' ')}`) } }
  const abrir = async (p, q = '') => { await p.goto(B + '/kardex' + q); await p.locator('#section-phone tfoot').waitFor() }
  const boton = (p, n) => p.getByRole('button', { name: n, exact: true })
  const campo = (p, l) => p.locator('fieldset').getByLabel(l, { exact: true })
  const fila = (p, n) => p.locator('#section-phone tbody').filter({ has: boton(p, n) }).locator('tr').first()
  const nums = async (p, n) => (await fila(p, n).locator('td').allInnerTexts()).slice(1).map((t) => parseInt(t)) // inicial, ingresos, vendidos, otras, final, garantía, prestados
  const igual = (a, b) => String(a) === String(b)
  const guardar = async (p) => { await p.waitForTimeout(1900); await p.getByText(/^Guardado \d\d:\d\d/).waitFor() }
  const ancho = (p) => p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.overflow-x-auto')].map((e) => e.scrollWidth - e.clientWidth)))
  const cerrar = async (p) => { await boton(p, 'Cerrar kárdex').click(); const c = p.getByRole('dialog').getByRole('button', { name: 'Confirmar cierre' }); await c.waitFor({ timeout: 3000 }).then(() => c.click(), () => {}); await p.getByRole('main').getByText(/^Cerrado ·/).waitFor() }
  try {
    const p = await entrar('enc.trinidad', 360, 780)
    await bloque('Arrastre', async () => {
      await abrir(p); const [ini, , , otras, fin, g, pr] = await nums(p, G)
      ok(otras === 0 && g === 1 && pr === 0 && fin === ini - 1, `H8.3: abre con la garantía de ayer (${await nums(p, G)})`)
      ok(!/ayer/.test(await fila(p, G).innerText()), 'igual que ayer: sin «ayer»')
      ok(sql(`select count(*) from kardex_entries where branch_id=7 and day='${HOY}'`) === '0', 'mirar no crea el kárdex')
      await p.getByLabel('Solo con movimiento').check(); await p.waitForTimeout(200); ok(!(await fila(p, G).count()), 'seguir en garantía no es movimiento'); await boton(p, 'Limpiar filtros').click()
      ok((await ancho(p)) <= 0, `H8.6: 360 px sin desplazarse (${await ancho(p)})`); await p.screenshot({ path: OUT + '/1-360.png' })
    })
    await bloque('Vuelve', async () => {
      const antes = await nums(p, G); await boton(p, G).click()
      ok(await p.locator('fieldset').getByText('Siguen en la sucursal').isVisible() && await p.locator('fieldset').getByText(/Ayer: 1/).isVisible(), 'bloque propio con «Ayer: 1»'); await p.screenshot({ path: OUT + '/2-abierto-360.png' })
      await campo(p, 'Garantía').fill('0'); const n = await nums(p, G)
      ok(n[4] === antes[4] + 1 && n[5] === 0 && n[3] === 0, `H8.4: el final sube 1 (${n})`); ok(/ayer 1/.test(await fila(p, G).innerText()), 'y la tabla dice «ayer 1»')
      ok((await ancho(p)) <= 0, 'editando, sin desborde')
      await boton(p, G).click(); await p.getByLabel('Solo con movimiento').check(); await p.waitForTimeout(200); ok(await fila(p, G).count() === 1, 'volver sí es movimiento'); await boton(p, 'Limpiar filtros').click()
    })
    await bloque('Nuevo prestado', async () => {
      const a = await nums(p, T); await boton(p, T).click(); await campo(p, 'Prestados').fill('1'); const n = await nums(p, T)
      ok(igual(n, [a[0], a[1], a[2], 0, a[4] - 1, 0, 1]), `H8.1: no va en otras salidas (${n})`)
      await campo(p, 'Enviados').fill('1'); ok((await nums(p, T))[3] === 1, 'enviados sí va'); await campo(p, 'Enviados').fill('')
      await campo(p, 'Prestados').fill('99'); ok((await nums(p, T))[4] < 0 && /text-rb-red/.test(await fila(p, T).locator('td').nth(5).getAttribute('class')), 'H8.5: negativo en rojo')
      await boton(p, 'Cerrar kárdex').click(); await p.getByRole('alert').getByText(/SPARK 40 4-128.*negativo/).waitFor(); ok(true, 'y no deja cerrar')
      await campo(p, 'Prestados').fill('1'); await guardar(p); await cerrar(p)
      await fila(p, T).click(); ok(await campo(p, 'Prestados').isDisabled(), 'cerrado: solo lectura')
    })
    const j = await entrar('gerente', 1366, 860)
    await bloque('Día siguiente', async () => {
      // Lo cerrado hoy pasa a ser «ayer», y se vuelve a abrir hoy.
      sql(`delete from kardex_daily where branch_id=7 and day='${AYER}'; delete from kardex_entry_events where branch_id=7; update kardex_entries set day='${AYER}' where branch_id=7 and day='${HOY}'`)
      await abrir(j, '?sucursal=7'); const g = await nums(j, G), t = await nums(j, T)
      ok(g[5] === 0 && g[4] === g[0] && t[6] === 1 && t[4] === t[0] - 1, `H8.3: el prestado sigue, la garantía que volvió no (${g} · ${t})`)
      await j.locator('#section-phone thead').getByRole('button', { name: /Prestados/ }).click(); await j.screenshot({ path: OUT + '/3-filtro.png' })
      await j.getByRole('button', { name: '1', exact: true }).or(j.getByRole('option', { name: '1', exact: true })).or(j.getByLabel('1', { exact: true })).first().click(); await j.waitForTimeout(300)
      ok(await j.locator('#section-phone tbody').count() === 1 && await fila(j, T).count() === 1, 'H8.6: filtra por prestados'); await j.keyboard.press('Escape'); await boton(j, 'Limpiar filtros').click()
      await j.screenshot({ path: OUT + '/4-escritorio.png' }); ok((await ancho(j)) <= 0, 'escritorio sin desborde')
      await j.emulateMedia({ media: 'print' }); const h = (await j.locator('.kardex-print thead').first().innerText()).replace(/\s+/g, ' ')
      ok(/Enviados Ajuste Final Garantía Prestados/i.test(h), 'hoja impresa: aparte, después del final'); await j.pdf({ path: OUT + '/hoja.pdf', format: 'Letter' }); await j.emulateMedia({ media: 'screen' })
      await cerrar(j); ok(sql(`select sum((i->>'loaned')::int) from kardex_entries, jsonb_array_elements(items) i where branch_id=7 and day='${HOY}'`) === '1', 'se cierra sin tocar nada y sigue prestado')
    })
    ok(!errores.length, 'sin errores ' + errores.slice(0, 3).join(' | '))
  } catch (e) { ok(false, String(e).slice(0, 300)) } finally { await browser.close(); cargar() }
  console.log(`${res.filter(Boolean).length}/${res.length}`); process.exit(res.every(Boolean) ? 0 : 1)
})()
