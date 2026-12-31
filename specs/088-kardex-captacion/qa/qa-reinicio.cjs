// QA de navegador · spec 088, D18 a D20. Uso: BASE=http://localhost:5188 node qa-reinicio.cjs. VISIBLE=1 para verlo.
// Solo base local, con datos-demo-kardex.sql: lo recarga al empezar y al terminar.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')
const { execFileSync } = require('node:child_process')
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const B = process.env.BASE ?? 'http://localhost:5188'
const OUT = process.env.OUT ?? '/tmp/qa088r'
const psql = (args, input) => execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-At', '-q', '-v', 'ON_ERROR_STOP=1', ...args], { input }).toString().trim()
const sql = (q) => psql(['-c', q])
const cargar = () => psql([], readFileSync(__dirname + '/datos-demo-kardex.sql'))
const res = []
const ok = (c, n) => { res.push(!!c); console.log(`${c ? 'ok  ' : 'FALLA'} ${n}`) }
const HOY = sql("select (now() at time zone 'America/La_Paz')::date")
const AYER = sql("select (now() at time zone 'America/La_Paz')::date - 1")
const suma = (c) => Number(sql(`select coalesce(sum((i->>'${c}')::int),0) from kardex_entries, jsonb_array_elements(items) i where branch_id=7 and day='${HOY}'`))
const T = 'TECNO SPARK 40 4-128'
;(async () => {
  mkdirSync(OUT, { recursive: true }); cargar()
  const visible = process.env.VISIBLE === '1'
  const browser = await chromium.launch({ headless: !visible, slowMo: visible ? 500 : 0 })
  const errors = []
  const entrar = async (user, width = 1366, height = 860) => {
    const ctx = await browser.newContext({ viewport: { width, height } })
    await ctx.addInitScript(() => { window.impresiones = 0; window.print = () => { window.impresiones++ } })
    const p = await ctx.newPage(); p.setDefaultTimeout(7000)
    p.on('pageerror', (e) => errors.push(user + ': ' + e))
    await p.goto(B + '/login')
    await p.getByLabel('Usuario').fill(user); await p.getByLabel('Contraseña').fill('Captacion.2026')
    await p.getByRole('button', { name: /ingresar|entrar/i }).click()
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000, waitUntil: 'commit' })
    return p
  }
  const bloque = async (n, f) => { try { await f() } catch (e) { ok(false, `${n} · ${e.message.split('\n').slice(0, 4).join(' ')}`) } }
  const abrir = async (p, q = '') => { await p.goto(B + '/kardex' + q); await p.getByText('Celulares nuevos ·').waitFor() }
  const boton = (p, n) => p.getByRole('button', { name: n, exact: true })
  const campo = (p, l) => p.locator('fieldset').getByLabel(l, { exact: true })
  const guardar = async (p) => { await p.waitForTimeout(1900); await p.getByText(/^Guardado \d\d:\d\d/).waitFor() }
  try {
    const p = await entrar('enc.trinidad', 360, 780)
    await bloque('Reinicio', async () => {
      await abrir(p)
      ok(!(await boton(p, 'Empezar de nuevo').count()), 'H6.4: sin nada cargado no aparece')
      await boton(p, 'Imprimir').click()
      ok(await p.evaluate(() => window.impresiones) === 1 && sql(`select count(*) from kardex_entries where branch_id=7 and day='${HOY}'`) === '0', 'H7: imprime sin crear el kárdex')
      await boton(p, T).click(); await campo(p, 'Vendidos').fill('1'); await campo(p, 'Garantía').fill('1')
      await boton(p, 'HONOR X7 8-256').click(); await campo(p, 'Vendidos').fill('1')
      await p.locator('section').first().getByRole('button', { name: 'Agregar equipo' }).click()
      await p.getByRole('dialog').getByLabel(/Buscar o escribir/).fill('MOTOROLA G15 4-256'); await p.getByRole('dialog').getByRole('button', { name: 'Agregar equipo' }).click()
      await campo(p, 'De proveedor').fill('3')
      await p.getByLabel('Observación del día').fill('Nota que queda'); await guardar(p)
      const d = p.getByRole('dialog')
      await boton(p, 'Empezar de nuevo').click()
      const t = await d.innerText()
      ok(/Vendidos: 2/.test(t) && /Ingresos: 3/.test(t) && /Otras salidas: 0/.test(t) && /Garantía y prestados vuelven a como estaban/.test(t), 'H6.1: dice qué borra'); await p.screenshot({ path: OUT + '/1-dialogo-360.png' })
      await d.getByRole('button', { name: 'Cancelar' }).click(); await guardar(p)
      ok(suma('sold') === 2, 'cancelar no cambia nada')
      await boton(p, 'Empezar de nuevo').click(); await d.getByRole('button', { name: 'Borrar y empezar de nuevo' }).click(); await guardar(p)
      ok(suma('sold') + suma('supplier') === 0 && suma('warranty') === 1, 'H6.2: todo en cero y la garantía del último cierre')
      ok(sql(`select note from kardex_entries where branch_id=7 and day='${HOY}'`) === 'Nota que queda', 'la observación sigue')
      ok(!(await p.getByText('MOTOROLA G15').count()), 'quita el equipo agregado')
      ok(sql(`select kardex_entries.items is not null and not _kardex_balance_changed(items,_kardex_previous(7::smallint,day)) from kardex_entries where branch_id=7 and day='${HOY}'`) === 't', 'iniciales = último cierre, según la base')
      ok(!(await boton(p, 'Empezar de nuevo').count()), 'y ya no ofrece borrar'); await p.screenshot({ path: OUT + '/2-deshacer-360.png' })
      await boton(p, 'Deshacer').click(); await guardar(p)
      ok(suma('sold') === 2 && suma('supplier') === 3 && suma('warranty') === 2, 'H6.3: deshacer devuelve todo')
      await boton(p, 'Empezar de nuevo').click(); await d.getByRole('button', { name: 'Borrar y empezar de nuevo' }).click()
      await p.getByLabel('Observación del día').fill('Otra nota'); ok(await boton(p, 'Deshacer').count() === 1, 'escribir la observación no quita Deshacer')
      await boton(p, T).click(); await campo(p, 'Vendidos').fill('1')
      ok(!(await boton(p, 'Deshacer').count()), 'cambiar un equipo sí'); await guardar(p)
      ok(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 0, '360 px sin desborde')
    })
    await bloque('Doble descuento', async () => {
      sql(`update kardex_daily set items=(select jsonb_agg(case when i->>'name'='${T}' then i||'{"final":9}' else i end) from jsonb_array_elements(items) i) where branch_id=7 and day='${AYER}'`)
      await abrir(p); await boton(p, 'Actualizar iniciales').click()
      const d = p.getByRole('dialog'); await d.getByText('Ya hay movimientos cargados').waitFor(); ok(true, 'H6.6: avisa'); await p.screenshot({ path: OUT + '/3-aviso-360.png' })
      await d.getByRole('button', { name: 'Actualizar igual' }).click(); await guardar(p)
      ok(sql(`select (i->>'initial')||(i->>'sold') from kardex_entries, jsonb_array_elements(items) i where branch_id=7 and day='${HOY}' and i->>'name'='${T}'`) === '91', 'actualizar igual respeta lo vendido')
    })
    const j = await entrar('gerente')
    await bloque('Impresión', async () => {
      await abrir(j, '?sucursal=7'); await j.getByLabel('Buscar en el kárdex').fill('honor')
      ok(!(await j.locator('.kardex-print').isVisible()), 'la hoja no se ve en pantalla')
      await j.emulateMedia({ media: 'print' })
      const h = j.locator('.kardex-print'); const t = await h.innerText()
      ok(/TRINIDAD/.test(t) && /BORRADOR/.test(t), 'H7: sucursal y BORRADOR')
      ok(/TECNO SPARK 40 4-128/.test(t) && /LG LAVADORA 13 KG/.test(t) && /BLACK\+DECKER/.test(t), 'todos los equipos, sin importar filtros ni secciones')
      ok(!(await j.locator('aside').first().isVisible()) && !(await j.getByRole('button').count()), 'sin menú ni botones')
      for (const f of ['Letter', 'A4']) writeFileSync(`${OUT}/hoja-${f}.pdf`, await j.pdf({ format: f }))
      await j.emulateMedia({ media: 'screen' })
      sql(`update kardex_entries set status='closed', closed_by=updated_by, closed_at=now() where branch_id=7 and day='${HOY}'`)
      await abrir(j, '?sucursal=7'); ok(!(await boton(j, 'Empezar de nuevo').count()) && await boton(j, 'Imprimir').count() === 1, 'cerrado: imprime, no borra')
      await j.emulateMedia({ media: 'print' }); ok(/Cerrado ·/.test(await h.innerText()) && !/BORRADOR/.test(await h.innerText()), 'la hoja dice Cerrado')
      await j.goto(B + '/reporte-noche?vista=kardex'); await j.getByRole('table', { name: 'Kárdex por sucursal' }).waitFor(); ok(true, 'otras pantallas se imprimen como antes')
    })
    ok(!errors.length, 'sin errores ' + errors.slice(0, 3).join(' | '))
  } finally { await browser.close(); cargar() }
  console.log(`${res.filter(Boolean).length}/${res.length}`); process.exit(res.every(Boolean) ? 0 : 1)
})()
