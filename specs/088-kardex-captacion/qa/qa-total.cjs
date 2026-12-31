// QA de navegador · spec 088, D17 (fila «Total»). Uso: node qa-total.cjs (app en 5187 con la config de la 087). VISIBLE=1 para verlo.
// Solo base local, con datos-demo-kardex.sql: lo recarga al empezar y al terminar.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')
const { execFileSync } = require('node:child_process')
const { mkdirSync, readFileSync } = require('node:fs')
const B = process.env.BASE ?? 'http://localhost:5187', OUT = process.env.OUT ?? '/tmp/qa088total'
const cargar = () => execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: readFileSync(__dirname + '/datos-demo-kardex.sql') })
const res = [], ok = (c, n) => { res.push(!!c); console.log(`${c ? 'ok  ' : 'FALLA'} ${n}`) }
const T = 'TECNO SPARK 40 4-128'
;(async () => {
  mkdirSync(OUT, { recursive: true }); cargar()
  const visible = process.env.VISIBLE === '1', errores = []
  const browser = await chromium.launch({ headless: !visible, slowMo: visible ? 500 : 0 })
  const entrar = async (user, width, height) => {
    const p = await (await browser.newContext({ viewport: { width, height } })).newPage(); p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errores.push(user + ': ' + e))
    await p.goto(B + '/login'); await p.getByLabel('Usuario').fill(user); await p.getByLabel('Contraseña').fill('Captacion.2026')
    await p.getByRole('button', { name: /ingresar|entrar/i }).click(); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { waitUntil: 'commit' })
    return p
  }
  const s = (p) => p.locator('#section-phone')
  const total = async (p) => (await s(p).locator('tfoot tr').locator('td').allInnerTexts()).map((t) => parseInt(t))
  const suma = (p) => s(p).locator('tbody').evaluateAll((bs) => bs.map((b) => [...b.rows[0].cells].slice(1).map((c) => parseInt(c.innerText))).reduce((a, r) => a.map((n, i) => n + r[i]), [0, 0, 0, 0, 0, 0, 0]))
  const igual = (a, b) => a.length === 7 && String(a) === String(b)
  const campo = (p, l) => p.locator('fieldset').getByLabel(l, { exact: true })
  const nota = (p) => p.getByText(/^El total incluye/)
  try {
    const [p, j] = await Promise.all([entrar('enc.trinidad', 360, 780), entrar('gerente', 1366, 860)])
    await p.goto(B + '/kardex'); await s(p).locator('tfoot').waitFor()
    const antes = await total(p)
    ok(igual(antes, await suma(p)) && antes[0] > 0, `el total es la suma de las filas (${antes})`)
    ok(antes[4] === antes[0] + antes[1] - antes[2] - antes[3] - antes[5] - antes[6], 'inicial + ingresos − vendidos − otras − garantía − prestados = final')
    ok(await s(p).getByRole('rowheader', { name: 'Total' }).isVisible() && !(await nota(p).count()), 'dice «Total», sin nota si se ve todo')
    ok(await s(p).evaluate((e) => { const b = [...e.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Agregar equipo'); return e.querySelector('tfoot').getBoundingClientRect().bottom <= b.getBoundingClientRect().top }), 'está encima de «Agregar equipo»')
    await p.getByRole('button', { name: T, exact: true }).click()
    await campo(p, 'De proveedor').fill('3'); await campo(p, 'Vendidos').fill('2'); await campo(p, 'Garantía').fill('1')
    ok(igual(await total(p), [antes[0], antes[1] + 3, antes[2] + 2, antes[3], antes[4], antes[5] + 1, antes[6]]), 'cambia al escribir, sin guardar')
    await p.getByText(/^Guardado \d\d:\d\d/).waitFor()
    await s(p).locator('tfoot').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/1-360.png' })
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '360 px sin desborde')
    ok(await s(p).evaluate((e) => { const x = (r) => [...r.cells].map((c) => Math.round(c.getBoundingClientRect().left)); return String(x(e.querySelector('tbody tr'))) === String(x(e.querySelector('tfoot tr'))) }), 'cada total queda bajo su columna')
    await campo(p, 'Vendidos').fill('900'); ok((await total(p))[4] < 0 && await s(p).locator('tfoot td').nth(4).evaluate((e) => /text-rb-red/.test(e.className + e.innerHTML)), 'final negativo en rojo')
    await campo(p, 'Vendidos').fill('2'); await p.waitForTimeout(300); await p.getByText(/^Guardado \d\d:\d\d/).waitFor()

    await j.goto(B + '/kardex?sucursal=7'); await s(j).locator('tfoot').waitFor(); const lleno = await total(j), filas = await s(j).locator('tbody').count()
    await j.getByLabel('Buscar en el kárdex').fill('honor'); await nota(j).first().waitFor()
    ok((await s(j).locator('tbody').count()) < filas && igual(await total(j), lleno), 'buscar no cambia el total')
    ok(await s(j).getByText(`El total incluye los ${filas} equipos de la sección, también los que no se ven.`).isVisible(), 'y la nota lo explica'); await j.screenshot({ path: OUT + '/2-buscar.png' })
    await j.getByLabel('Buscar en el kárdex').fill('zzzz'); await s(j).getByText('Sin equipos para mostrar.').waitFor(); ok(igual(await total(j), lleno), 'sin coincidencias, el total sigue')
    await j.getByRole('button', { name: 'Limpiar filtros' }).click(); await j.getByLabel('Solo con movimiento').check(); await nota(j).first().waitFor()
    ok(igual(await total(j), lleno), '«Solo con movimiento» tampoco lo cambia'); await j.getByRole('button', { name: 'Limpiar filtros' }).click()
    let vacia = null
    for (let b = 1; b <= 11 && !vacia; b++) {
      await j.goto(B + '/kardex?sucursal=' + b); await s(j).waitFor()
      const v = j.locator('section[id^=section-]').filter({ has: j.locator('strong').filter({ hasText: /· 0$/ }) }).first()
      if (await v.count()) vacia = v
    }
    if (vacia) { const b = vacia.locator('button[aria-expanded]').first(); if ((await b.getAttribute('aria-expanded')) === 'false') await b.click() }
    ok(vacia && await vacia.getByText('Sin equipos para mostrar.').isVisible() && !(await vacia.locator('tfoot').count()), 'sección sin equipos: sin total')

    await p.getByRole('button', { name: 'Cerrar kárdex' }).click(); await p.getByRole('dialog').getByRole('button', { name: 'Confirmar cierre' }).click(); await p.getByRole('main').getByText(/^Cerrado ·/).waitFor()
    ok(igual(await total(p), lleno), 'en el kárdex cerrado también se ve'); ok(!errores.length, 'sin errores ' + errores.join(' | '))
  } catch (e) { ok(false, String(e).split('\n').slice(0, 4).join(' ')) } finally {
    cargar(); await browser.close(); console.log(`${res.filter(Boolean).length}/${res.length}`); process.exit(res.every(Boolean) ? 0 : 1)
  }
})()
