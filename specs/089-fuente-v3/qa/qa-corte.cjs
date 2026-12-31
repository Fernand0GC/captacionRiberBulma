// QA de navegador · spec 089, paso 1. Uso: node qa-corte.cjs (app en 5187 con la config de la 087). VISIBLE=1 para verlo.
// Solo base local, con datos-demo-noche.sql de hoy. Cambia el último día y lo deja como estaba.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')
const { execFileSync } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const B = process.env.BASE ?? 'http://localhost:5187', OUT = process.env.OUT ?? '/tmp/qa089'
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', q]).toString().trim()
const HOY = sql("select (now() at time zone 'America/La_Paz')::date"), AYER = sql("select (now() at time zone 'America/La_Paz')::date - 1")
const lat = (d) => d.split('-').reverse().join('/')
const res = [], ok = (c, n) => { res.push(!!c); console.log(`${c ? 'ok  ' : 'FALLA'} ${n}`) }
const poner = (d) => sql(`update night_source set cutover_day='${d}'`)
;(async () => {
  mkdirSync(OUT, { recursive: true })
  if (sql(`select count(*) from riber_reads where day='${HOY}' and read_at is not null`) !== '11') throw new Error('Falta cargar datos-demo-noche.sql de hoy')
  const antes = sql('select cutover_day from night_source'); poner('2027-01-14')
  const visible = process.env.VISIBLE === '1', errores = []
  const browser = await chromium.launch({ headless: !visible, slowMo: visible ? 500 : 0 })
  const entrar = async (user, width = 1366, height = 860) => {
    const p = await (await browser.newContext({ viewport: { width, height } })).newPage(); p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errores.push(user + ': ' + e))
    await p.goto(B + '/login'); await p.getByLabel('Usuario').fill(user); await p.getByLabel('Contraseña').fill('Captacion.2026')
    await p.getByRole('button', { name: /ingresar|entrar/i }).click(); await p.waitForURL((u) => !u.pathname.startsWith('/login'))
    return p
  }
  const ir = async (p) => { await p.goto(B + '/reporte-noche'); await p.getByRole('table', { name: 'Ventas del día' }).waitFor() }
  const m = (p) => p.getByRole('main'), aviso = (p) => m(p).getByText('Falta conectar el sistema nuevo. Los datos llegan hasta el ' + lat(AYER) + '.')
  const cambiar = async (p, dia) => {
    await m(p).getByRole('button', { name: 'Cambiar' }).click()
    const d = p.getByRole('dialog'); await d.getByLabel('Último día con datos del sistema actual').fill(dia); return d
  }
  try {
    const [g, j, c] = await Promise.all([entrar('gerente'), entrar('jefe.ventas'), entrar('admin', 360, 780)])
    await Promise.all([ir(g), ir(j), ir(c)])
    ok(await m(g).getByText('Último día del sistema actual: 14/01/2027').isVisible(), 'gerencia ve el último día')
    ok(!(await m(j).getByRole('button', { name: 'Cambiar' }).count()), 'la jefa no puede cambiarlo')
    ok(!(await m(g).getByText(/Falta conectar/).count()), 'antes del corte no avisa')
    const vendidos = () => m(g).getByRole('table', { name: 'Ventas del día' }).innerText(); const completa = await vendidos()
    let d = await cambiar(g, AYER); await g.screenshot({ path: OUT + '/1-dialogo.png' })
    ok(await d.getByText('Desde el día siguiente el reporte avisa y no muestra ventas ni existencias.').isVisible(), 'explica qué pasa')
    await d.getByRole('button', { name: 'Cancelar' }).click(); ok(sql('select cutover_day from night_source') === '2027-01-14', 'cancelar no guarda')
    d = await cambiar(g, AYER); await d.getByRole('button', { name: 'Guardar' }).click(); await aviso(g).waitFor()
    ok(true, 'guarda y avisa sin recargar'); ok(sql('select cutover_day from night_source') === AYER, 'queda en la base')
    ok(/sin dato/i.test(await vendidos()) && (await vendidos()) !== completa, 'dice «sin dato», no cero'); await g.screenshot({ path: OUT + '/2-aviso.png', fullPage: true })
    await ir(j); ok(await aviso(j).isVisible(), 'la jefa también ve el aviso')
    await ir(c); ok(await aviso(c).isVisible() && await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '360 px sin desborde')
    ok((await m(c).getByRole('button', { name: 'Cambiar' }).boundingBox()).height >= 44, 'botón de 44 px'); await c.screenshot({ path: OUT + '/3-360.png' })
    d = await cambiar(g, '2027-01-14'); await d.getByRole('button', { name: 'Guardar' }).click(); await aviso(g).waitFor({ state: 'detached' })
    await g.waitForFunction((t) => document.querySelector('main').innerText.length > 0 && t, true)
    await g.getByRole('table', { name: 'Ventas del día' }).waitFor(); ok((await vendidos()) === completa, 'corregir la fecha devuelve las cifras')
    ok(!errores.length, 'sin errores ' + errores.join(' | '))
  } catch (e) { ok(false, String(e).split('\n').slice(0, 4).join(' ')) } finally {
    sql(`update night_source set cutover_day='${antes}'`); await browser.close()
    console.log(`${res.filter(Boolean).length}/${res.length}`); process.exit(res.every(Boolean) ? 0 : 1)
  }
})()
