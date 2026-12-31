// QA de navegador · spec 087 pasos 2 a 4. Uso: node qa-noche.cjs (app en 5187 con vite.qa.config.ts). VISIBLE=1 para verlo.
// Solo base local, con datos-demo-noche.sql cargado antes. Cambia «En cobros» de Trinidad y lo restaura.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')
const { execFileSync } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const ExcelJS = require('../../../node_modules/exceljs')
const B = process.env.BASE ?? 'http://localhost:5187'
const OUT = process.env.OUT ?? '/tmp/qa087n'
const res = []
const ok = (c, n) => { res.push(!!c); console.log(`${c ? 'ok  ' : 'FALLA'} ${n}`) }
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1', '-c', q]).toString().trim()
const HOY = sql("select (now() at time zone 'America/La_Paz')::date")
const MES = HOY.slice(0, 7)
const N = (q) => Number(sql(q))

;(async () => {
  mkdirSync(OUT, { recursive: true })
  if (N(`select count(*) from riber_reads where day='${HOY}'`) !== 11) throw new Error('Falta cargar datos-demo-noche.sql')
  const visible = process.env.VISIBLE === '1'
  const browser = await chromium.launch({ headless: !visible, slowMo: visible ? 500 : 0 })
  const errors = []
  const held = sql(`select phones||','||appliances from held_units where branch_id=7 and day='${HOY}'`).split(',')
  const restaurar = () => sql(`update held_units set phones=${held[0]}, appliances=${held[1]} where branch_id=7 and day='${HOY}'`)
  const tope = visible ? null : setTimeout(() => { console.error('FALLA tope de 100 s'); restaurar(); process.exit(1) }, 100000)
  const entrar = async (user, width = 1366, height = 860) => {
    const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true })
    const p = await ctx.newPage(); p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(user + ': ' + e))
    p.on('console', (m) => { if (m.type() === 'error' && !/40\d|favicon/.test(m.text())) errors.push(user + ': ' + m.text().slice(0, 200)) })
    await p.goto(B + '/login')
    await p.getByLabel('Usuario').fill(user); await p.getByLabel('Contraseña').fill('Captacion.2026')
    await p.getByRole('button', { name: /ingresar|entrar/i }).click()
    await p.waitForURL((u) => !u.pathname.startsWith('/login'))
    await p.locator('aside a, nav a').first().waitFor({ state: 'attached' }); if (width > 900) await p.locator('nav[aria-label="Secciones"] a').first().waitFor()
    return { ctx, p }
  }
  const foto = (p, n) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true })
  const ancho = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  const bloque = async (nombre, f) => { try { await f() } catch (e) { ok(false, `${nombre} · ${e.message.split('\n').slice(0, 4).join(' ')}`) } }
  const tabla = (p, t) => p.getByRole('table', { name: t })
  const fila = async (p, t, s) => tabla(p, t).locator('tbody tr').filter({ has: p.locator('th', { hasText: s }) }).locator('td').allInnerTexts()
  const total = (p, t) => tabla(p, t).locator('tfoot td').allInnerTexts()
  const tarjeta = async (p, t) => (await p.locator('div.rounded-2xl').filter({ has: p.locator('strong.block'), hasText: t }).first().locator('strong').innerText())
  const vendidos = (dia, clase, pago, suc) => N(`select coalesce(sum(units),0) from riber_sales_daily where day='${dia}' and class='${clase}' and payment='${pago}'${suc ? ` and branch_id=${suc}` : ''}`)
  const clases = ['phone', 'phone_used', 'major', 'minor', 'appliance_used']
  try {
    const { p: g } = await entrar('gerente')
    const ir = async (q = '') => { await g.goto(B + '/reporte-noche' + q); await g.getByText(/Leído a las|Todavía no hay|No se guardó/).first().waitFor() }
    await bloque('Reporte', async () => {
      ok((await g.locator('aside a, nav a').allInnerTexts()).some((t) => /Reporte de la noche/.test(t)), 'gerente: está en el menú')
      await ir(); await tabla(g, 'Ventas del día').waitFor()
      ok(Number(await tarjeta(g, 'Vendidos · Celulares')) === N(`select sum(units) from riber_sales_daily where day='${HOY}' and class in ('phone','phone_used')`), 'tarjeta de celulares = base')
      const t = await total(g, 'Ventas del día')
      const esperado = clases.flatMap((c) => [vendidos(HOY, c, 'credit'), vendidos(HOY, c, 'cash')])
      ok(JSON.stringify(t.slice(0, 10).map(Number)) === JSON.stringify(esperado), `total de ventas por clase y pago = base ${t.slice(0, 10)}`)
      const tri = (await fila(g, 'Ventas del día', 'TRINIDAD')).slice(0, 10).map(Number)
      ok(JSON.stringify(tri) === JSON.stringify(clases.flatMap((c) => [vendidos(HOY, c, 'credit', 7), vendidos(HOY, c, 'cash', 7)])), 'fila de Trinidad = base')
      ok((await tabla(g, 'Ventas del día').locator('tbody tr').count()) === 11, 'once sucursales')
      ok(/Sin dato · último \d\d\/\d\d/.test((await fila(g, 'Existencias, en tránsito, en cobros y garantía', 'REYES')).join('|')), 'En cobros sin dato dice la última fecha')
      const st = (await total(g, 'Existencias, en tránsito, en cobros y garantía')).slice(0, 5).map(Number)
      ok(JSON.stringify(st) === JSON.stringify(clases.map((c) => N(`select sum(units) from riber_stock_daily where day='${HOY}' and class='${c}'`))), 'existencias totales = base')
      const meta = await total(g, /Meta a crédito · Celulares/)
      ok(Number(meta[0]) === N(`select sum(units) from monthly_goals where month='${MES}-01' and line='phones' and branch_id in (select branch_id from riber_branches)`), `meta del mes = base ${meta[0]}`)
      ok(Number(meta[1]) === N(`select sum(units) from riber_sales_daily s where to_char(day,'YYYY-MM')='${MES}' and day<='${HOY}' and class in ('phone','phone_used') and payment='credit' and exists (select 1 from monthly_goals g where g.month='${MES}-01' and g.line='phones' and g.branch_id=s.branch_id)`), 'lleva = crédito de sucursales con meta')
      ok(await g.getByText(/^Sin meta: /).count() >= 1, 'nombra sucursales sin meta')
      ok(await g.getByText(/Semana \d · en curso/).count() >= 1, 'marca la semana en curso')
      ok((await ancho(g)) <= 0, 'escritorio sin desborde')
      await foto(g, '1-reporte')
    })
    await bloque('Filtros', async () => {
      const antes = (await total(g, 'Ventas del día')).join()
      await g.getByLabel('Buscar en Ventas del día').fill('trinidad'); await g.waitForTimeout(300)
      ok((await tabla(g, 'Ventas del día').locator('tbody tr').count()) === 1 && (await total(g, 'Ventas del día')).join() === antes, 'buscar deja una fila y no cambia el total')
      ok(/ventas_q=trinidad/.test(g.url()), 'el filtro queda en la URL')
      await g.getByRole('button', { name: 'Limpiar filtros' }).first().click()
      await tabla(g, 'Ventas del día').getByRole('button').nth(1).click()
      await g.getByRole('button', { name: /Descendente/ }).first().click(); await g.keyboard.press('Escape'); await g.waitForTimeout(300)
      const col = (await tabla(g, 'Ventas del día').locator('tbody tr td:nth-of-type(1)').allInnerTexts()).map(Number)
      ok(col.every((v, i) => !i || col[i - 1] >= v), `ordena de mayor a menor ${col}`)
      await g.getByRole('combobox', { name: 'Sucursal' }).selectOption({ label: 'TRINIDAD' }); await g.waitForTimeout(500)
      ok((await tabla(g, 'Ventas del día').locator('tbody tr').count()) === 1 && /Total de 1 sucursal /.test(await g.locator('main').innerText()), 'al elegir sucursal el total es el suyo')
    })
    await bloque('Excel', async () => {
      await ir()
      const [d] = await Promise.all([g.waitForEvent('download'), g.getByRole('button', { name: 'Descargar Excel' }).click()])
      const ruta = `${OUT}/${d.suggestedFilename()}`; await d.saveAs(ruta)
      ok(d.suggestedFilename() === `reporte-noche-${HOY}.xlsx`, 'nombre del Excel')
      const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(ruta); const ws = wb.worksheets[0]
      const filas = []; ws.eachRow((r) => filas.push(r.values.slice(1)))
      const tri = filas.find((r) => r[0] === 'TRINIDAD'); const tot = filas.find((r) => r[0] === 'Total')
      ok(tri && tri[1] === vendidos(HOY, 'phone', 'credit', 7) && tot && tot[1] === vendidos(HOY, 'phone', 'credit'), 'Excel: Trinidad y total = base')
      ok(ws.views[0]?.state === 'frozen', 'Excel: encabezado fijo')
      ok(!filas.flat().some((v) => /^\d{4}-\d\d-\d\d/.test(String(v)) || v === null || v === undefined), 'Excel: sin fechas en inglés ni celdas vacías')
      ok(/^\d\d:\d\d$/.test(String(tri.at(-2))), `Excel: hora de lectura en 24 h ${tri.at(-2)}`)
    })
    await bloque('Comparativas', async () => {
      await ir('?vista=comparativas'); await tabla(g, /Ventas del 1 al/).waitFor()
      const t = (await total(g, /Ventas del 1 al/)); const d = HOY.slice(-2)
      const s = (m, pago) => N(`select coalesce(sum(units),0) from riber_sales_daily where to_char(day,'YYYY-MM')='${m}' and to_char(day,'DD')<='${d}' and class in ('phone','phone_used') and payment='${pago}'`)
      const [ac, aj, an] = [MES, '2026-07', '2026-11'].map((m) => [s(m, 'credit'), s(m, 'cash')])
      const num = t.map((x) => Number(x)); console.log('   ', t.join(' | '))
      ok(num[0] === ac[0] && num[1] === ac[1] && num[3] === aj[0] && num[7] === an[0], 'mes, julio y noviembre al mismo día = base')
      const v = ((ac[0] + ac[1] - aj[0] - aj[1]) / (aj[0] + aj[1])) * 100
      ok(t[6].replace(',', '.').includes(Math.abs(v).toFixed(1).replace(/\.0$/, '')), `variación con julio ${t[6]} ≈ ${v.toFixed(1)}`)
      ok((await g.locator('svg[role=group] polyline').count()) === 3, 'gráfico con tres líneas')
      await g.locator('svg[role=group] rect').nth(9).hover()
      ok(/Día 10 · /.test(await g.locator('main').innerText()), 'al pasar por un día muestra sus valores')
      await g.getByRole('button', { name: 'Solo ese día' }).click(); ok(/modo=dia/.test(g.url()), 'cambia a «Solo ese día»')
      await g.getByText('Ver tabla del gráfico').click()
      const f10 = await tabla(g, 'Solo ese día').locator('tbody tr').nth(9).locator('td').allInnerTexts()
      ok(Number(f10[2]) === N(`select coalesce(sum(units),0) from riber_sales_daily where day='${MES}-10' and class in ('phone','phone_used')`), 'tabla del gráfico, día 10 = base')
      await g.getByText('Ver tabla del gráfico').click()
      const top = await tabla(g, /Más vendidos/).locator('tbody tr').first().innerText()
      const real = sql(`select name||' '||sum(units) from riber_top_monthly where month='${MES}-01' and class in ('phone','phone_used') group by name order by sum(units) desc, name limit 1`)
      ok(top.replace(/\s+/g, ' ').trim() === real, `más vendido ${real}`)
      await foto(g, '2-comparativas')
    })
    await bloque('Kárdex', async () => {
      await ir('?vista=kardex'); await tabla(g, 'Kárdex por sucursal').waitFor()
      const txt = await tabla(g, 'Kárdex por sucursal').innerText()
      for (const e of ['Cerrado · Encargada de prueba', 'En borrador', 'Falta', 'Pide reabrir', 'No se pudo leer']) ok(txt.includes(e), `estado «${e}»`)
      await foto(g, '3-kardex')
      await tabla(g, 'Kárdex por sucursal').getByRole('button', { name: 'Ver detalle' }).first().click()
      await tabla(g, /Detalle · /).waitFor()
      ok(/TECNO SPARK 30/.test(await tabla(g, /Detalle · /).innerText()), 'el detalle muestra equipos')
      ok(await tabla(g, 'Garantías').count() === 1 && await tabla(g, 'Prestados').count() === 1, 'garantías y prestados aparte')
      ok((await ancho(g)) <= 0, 'kárdex sin desborde'); await foto(g, '4-kardex-detalle')
    })
    await bloque('Día sin lectura', async () => {
      await ir('?dia=2026-08-15'); ok(await g.getByText('No se guardó el reporte de ese día.').count() === 1, 'un día sin lectura lo dice')
      ok(!(await g.getByRole('button', { name: 'Descargar Excel' }).count()), 'sin lectura no hay Excel')
    })
    await bloque('Roles', async () => {
      await Promise.all(['jefe.ventas', 'enc.trinidad', 'sup.verdolago', 'aux.verdolago', 'compras', 'cobros.verdolago'].map(async (u) => {
        const { p, ctx } = await entrar(u)
        const menu = (await p.locator('aside a, nav a').allInnerTexts()).some((t) => /Reporte de la noche/.test(t))
        await p.goto(B + '/reporte-noche')
        if (u === 'jefe.ventas') {
          await tabla(p, 'Ventas del día').waitFor()
          const s = await tabla(p, 'Ventas del día').locator('tbody th').allInnerTexts()
          ok(menu && s.length === N(`select count(*) from riber_branches where branch_id in (select branch_id from profile_branches where profile_id=(select id from profiles where username='jefe.ventas'))`) , `jefa: solo sus sucursales ${s}`)
        } else { await p.waitForTimeout(900); ok(!menu && !(await p.getByRole('heading', { name: 'Reporte de la noche' }).count()), `${u}: sin menú ni pantalla`) }
        await ctx.close()
      }))
    })
    await bloque('En cobros', async () => {
      const { p, ctx } = await entrar('enc.trinidad')
      await p.goto(B + '/metas?tab=ventas'); if (!(await p.getByRole('heading', { name: 'En cobros' }).count())) await p.getByText('Ventas del día', { exact: true }).first().click()
      await p.getByRole('heading', { name: 'En cobros' }).waitFor()
      const f = p.locator('form').filter({ has: p.locator('[name=appliances]') })
      await f.locator('[name=phones]').fill('17'); await f.locator('[name=appliances]').fill('0'); await f.getByRole('button', { name: 'Guardar' }).click()
      await p.waitForTimeout(900)
      ok(sql(`select phones||','||appliances from held_units where branch_id=7 and day='${HOY}'`) === '17,0', 'encargada guarda 17 y 0')
      await foto(p, '5-en-cobros')
      await ir(); await tabla(g, 'Ventas del día').waitFor()
      ok((await fila(g, 'Existencias, en tránsito, en cobros y garantía', 'TRINIDAD')).slice(7, 9).join() === '17,0', 'gerente lo ve en el reporte')
      await ctx.close(); restaurar()
    })
    await bloque('360 px', async () => {
      const { p, ctx } = await entrar('gerente', 360, 740)
      for (const v of ['reporte', 'comparativas', 'kardex']) {
        await p.goto(`${B}/reporte-noche?vista=${v}`); await p.getByRole('table').first().waitFor(); await p.waitForTimeout(400)
        ok((await ancho(p)) <= 0, `${v} a 360 px no se desborda (${await ancho(p)})`); await p.screenshot({ path: `${OUT}/6-360-${v}.png` })
      }
      await ctx.close()
      const e = await entrar('enc.trinidad', 360, 740); await e.p.goto(B + '/metas?tab=ventas'); await e.p.waitForTimeout(1200)
      ok((await ancho(e.p)) <= 0, 'En cobros a 360 px no se desborda'); await foto(e.p, '7-360-en-cobros'); await e.ctx.close()
    })
    ok(errors.length === 0, `sin errores en la consola ${errors.slice(0, 4).join(' | ')}`)
  } finally { clearTimeout(tope); await browser.close(); restaurar() }
  console.log(`\n${res.filter(Boolean).length}/${res.length}`)
  process.exit(res.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error(e); process.exit(1) })
