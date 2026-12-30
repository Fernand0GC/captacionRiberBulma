// QA de navegador · spec 087 paso 1. Uso: node qa-navegador.cjs (app en 5187 con vite.qa.config.ts). VISIBLE=1 para verlo.
// Solo base local. Crea envíos con proveedor «QA 087…» y el parte de hoy; los borra al final. Si ya hay parte de hoy, se detiene.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')
const { execFileSync } = require('node:child_process')
const { mkdirSync, statSync } = require('node:fs')
const ExcelJS = require('../../../node_modules/exceljs')
const B = process.env.BASE ?? 'http://localhost:5187'
const OUT = process.env.OUT ?? '/tmp/qa087'
const res = []
const ok = (c, n) => { res.push(!!c); console.log(`${c ? 'ok  ' : 'FALLA'} ${n}`) }
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1', '-c', q]).toString().trim()
const HOY = sql("select (now() at time zone 'America/La_Paz')::date")
const mas = (n) => sql(`select date '${HOY}' + (${n})`)
const borrar = () => sql(`begin; delete from shipment_events where shipment_id in (select id from shipments where supplier like 'QA 087%');
  delete from shipments where supplier like 'QA 087%'; delete from shipment_days where day='${HOY}'; commit`)

;(async () => {
  mkdirSync(OUT, { recursive: true })
  if (sql(`select count(*) from shipment_days where day='${HOY}'`) !== '0' || sql('select count(*) from shipments') !== '0') throw new Error('Ya hay envíos o parte de hoy')
  const visible = process.env.VISIBLE === '1'
  const browser = await chromium.launch({ headless: !visible, slowMo: visible ? 500 : 0 })
  const errors = []
  // Tope: si algo se cuelga, corta, limpia y falla.
  const tope = visible ? null : setTimeout(() => { console.error('FALLA tope de 100 s'); borrar(); process.exit(1) }, 100000)
  const entrar = async (user, width = 1366, height = 860) => {
    const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true })
    const p = await ctx.newPage()
    p.setDefaultTimeout(6000)
    p.on('pageerror', (e) => errors.push(user + ': ' + e))
    p.on('console', (m) => { if (m.type() === 'error' && !/40\d|favicon/.test(m.text())) errors.push(user + ': ' + m.text().slice(0, 200)) })
    await p.goto(B + '/login')
    await p.getByLabel('Usuario').fill(user)
    await p.getByLabel('Contraseña').fill('Captacion.2026')
    await p.getByRole('button', { name: /ingresar|entrar/i }).click()
    await p.waitForURL((u) => !u.pathname.startsWith('/login'))
    return { ctx, p }
  }
  const dlg = (p) => p.locator('dialog[open]').last()
  const foto = (p, n) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true })
  const ancho = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  const bloque = async (nombre, f) => { try { await f() } catch (e) { ok(false, `${nombre} · ${e.message.split('\n').slice(0, 4).join(' ')}`) } }
  const cerrado = (p) => p.locator('dialog[open]').waitFor({ state: 'detached' })
  const alta = async (p, v) => {
    await p.getByRole('button', { name: 'Nuevo envío' }).click()
    const d = dlg(p)
    await d.locator('[name=branch_id]').selectOption({ label: v.suc })
    if (v.linea) await d.locator('[name=line]').selectOption(v.linea)
    await d.locator('[name=units]').fill(v.n)
    for (const [k, x] of Object.entries(v.f ?? {})) {
      if (k !== 'expected_time') { await d.locator(`[name=${k}]`).fill(x); continue }
      const [h, m] = x.split(':')
      await d.getByLabel('Hora de hora estimada').selectOption(h)
      await d.getByLabel('Minutos de hora estimada').selectOption(m)
    }
    await d.getByRole('button', { name: 'Guardar' }).click()
  }
  const fila = (p, t) => p.locator('tbody tr').filter({ hasText: t })
  const tarjeta = async (p, t) => Number(await p.locator('div.rounded-2xl', { hasText: t }).filter({ has: p.locator('strong.block') }).last().locator('strong').first().innerText())
  try {
    const { p: c } = await entrar('compras')
    await bloque('Compras carga', async () => {
      await c.waitForURL(/\/transito/)
      ok(true, 'H1.9 Compras entra directo a Tránsito')
      await c.locator('aside a, nav a').first().waitFor()
      const menu = await c.locator('aside a, nav a').allInnerTexts()
      ok(menu.length && menu.every((t) => /Tránsito/.test(t)), `H1.9 su menú solo tiene Tránsito: ${JSON.stringify(menu)}`)
      for (const r of ['/panel', '/gestion', '/registrar', '/seguimiento', '/metas', '/admin/usuarios', '/planificacion', '/referidos']) {
        await c.goto(B + r); await c.waitForTimeout(500)
        const t = await c.locator('body').innerText()
        ok(/\/transito/.test(c.url()) || /no tienes|sin permiso|acceso/i.test(t), `H1.9 Compras no abre ${r} → ${new URL(c.url()).pathname}`)
      }
      await c.goto(B + '/transito')
      await c.getByText('No hay envíos para este día.').waitFor()
      await alta(c, { suc: 'TRINIDAD', n: '0' })
      ok(/entera de 1 a 5000/.test(await dlg(c).getByRole('alert').innerText()), 'valida la cantidad')
      await dlg(c).getByRole('button', { name: 'Cancelar' }).click(); await cerrado(c)
      await alta(c, { suc: 'TRINIDAD', n: '25', f: { supplier: 'QA 087 Tecno', origin_city: 'Santa Cruz', sent_on: HOY, expected_on: mas(1), expected_time: '15:30', tracking: 'G-001', carrier: 'Trans Beni', contact: 'Rosa 70000000', note: 'Dos cajas' } })
      await cerrado(c); await fila(c, 'QA 087 Tecno').waitFor()
      ok((await tarjeta(c, 'Celulares en camino')) === 25, 'H1.1 Trinidad suma 25 celulares')
      await alta(c, { suc: 'VERDOLAGO', linea: 'appliances', n: '7', f: { supplier: 'QA 087 Electro', sent_on: mas(-5), expected_on: mas(-2) } })
      await cerrado(c); await fila(c, 'QA 087 Electro').waitFor()
      ok(/Atrasado/.test(await fila(c, 'QA 087 Electro').innerText()) && (await tarjeta(c, 'Electro en camino')) === 7 && (await tarjeta(c, 'Atrasados')) === 1, 'H1.4 vencido sin marcar: cuenta y dice Atrasado')
      await alta(c, { suc: 'COBIJA', n: '4', f: { supplier: 'QA 087 Minimo' } })
      await cerrado(c); await fila(c, 'QA 087 Minimo').waitFor()
      ok(/Pendiente/.test(await fila(c, 'QA 087 Minimo').innerText()), 'H1.2 lo opcional queda pendiente')
      await alta(c, { suc: 'COBIJA', n: '3', f: { supplier: 'QA 087 Fechas', sent_on: HOY, expected_on: mas(-1) } })
      ok(/antes de la salida/.test(await dlg(c).getByRole('alert').innerText()), 'llegada anterior a la salida: aviso')
      await dlg(c).getByRole('button', { name: 'Cancelar' }).click(); await cerrado(c)
      await fila(c, 'QA 087 Tecno').getByText('Ver detalle').click()
      const t = await fila(c, 'QA 087 Tecno').innerText()
      ok(['G-001', 'Rosa 70000000', 'Trans Beni', '15:30', 'Dos cajas', 'Santa Cruz'].every((x) => t.includes(x)), 'H1.2 se ven guía, contacto, transporte, hora y nota')
      await foto(c, '1-compras')
    })
    await bloque('Filtros', async () => {
      await c.getByLabel('Buscar envíos').fill('tecno rosa'); await c.waitForTimeout(300)
      ok((await c.locator('tbody tr').count()) === 1 && c.url().includes('q='), 'buscador por varias palabras, en la URL')
      await c.reload(); await fila(c, 'QA 087 Tecno').waitFor()
      ok((await c.locator('tbody tr').count()) === 1, 'al recargar conserva el filtro')
      await c.getByRole('button', { name: 'Limpiar filtros' }).click(); await c.waitForTimeout(300)
      ok((await c.locator('tbody tr').count()) === 3, 'limpiar muestra todo')
      await c.locator('thead').getByRole('button', { name: /Sucursal/ }).click()
      await foto(c, '2-filtro')
      await c.getByRole('dialog').getByText('VERDOLAGO', { exact: true }).click(); await c.waitForTimeout(300)
      ok((await c.locator('tbody tr').count()) === 1, 'embudo por sucursal')
      await c.getByRole('button', { name: 'Limpiar filtros' }).click()
      await c.locator('thead').getByRole('button', { name: /Cantidad/ }).click()
      await c.getByText('Descendente ↓').click(); await c.keyboard.press('Escape'); await c.waitForTimeout(300)
      ok(/QA 087 Tecno/.test(await c.locator('tbody tr').first().innerText()), 'orden por cantidad, de mayor a menor')
      await c.getByRole('button', { name: 'Limpiar filtros' }).click()
    })
    await bloque('Parte y descargas', async () => {
      const parte = async () => {
        await c.getByRole('button', { name: 'Editar parte' }).click()
        const d = dlg(c)
        await d.locator('input[name=phones]').nth(1).check()
        await d.locator('[name=note_phones]').fill('Nota QA celulares')
        await d.getByLabel('Marcar listo').check()
        await foto(c, '3-parte')
        await d.getByRole('button', { name: 'Guardar' }).click(); await cerrado(c)
        await c.getByText(/Listo por Compras Prueba/).waitFor()
      }
      await parte(); ok(true, 'H1.7 parte listo con nombre y hora')
      await fila(c, 'QA 087 Minimo').getByRole('button', { name: 'Corregir' }).click()
      await dlg(c).locator('[name=units]').fill('5')
      await dlg(c).getByRole('button', { name: 'Guardar' }).click(); await cerrado(c)
      await c.getByText(/Parte del día · Pendiente/).waitFor()
      ok(true, 'H1.7 al corregir un envío, «Listo» se quita')
      const baja = async (b, f) => { const [d] = await Promise.all([c.waitForEvent('download'), c.getByRole('button', { name: b }).click()]); await d.saveAs(`${OUT}/${f}`); return d.suggestedFilename() }
      const n1 = await baja('Descargar Excel', 'transito.xlsx'), n2 = await baja('Descargar imagen', 'transito-export.png')
      const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(`${OUT}/transito.xlsx`)
      const txt = []; wb.worksheets[0].eachRow((r) => txt.push(r.values.slice(1).join('|')))
      ok(wb.worksheets.map((w) => w.name).join() === 'Celulares,Electro' && txt.some((l) => l.split('|').length === 14 && /N°/.test(l)) && txt.some((l) => /TRINIDAD.*QA 087 Tecno.*25/.test(l)) && txt.some((l) => /TOTAL\|\|30/.test(l)), `H1.8 Excel ${n1}: 14 columnas, total 30`)
      ok(/\.png$/.test(n2) && statSync(`${OUT}/transito-export.png`).size > 10000, `H1.8 imagen ${n2}`)
    })
    await bloque('Encargada', async () => {
      const { p: e, ctx } = await entrar('enc.trinidad')
      await e.goto(B + '/transito'); await fila(e, 'QA 087 Tecno').waitFor()
      ok((await e.locator('tbody tr').count()) === 1, 'D6 la encargada ve solo su sucursal')
      ok(!(await e.getByRole('button', { name: /Nuevo envío|Corregir|Anular|Descargar|Editar parte/ }).count()), 'D6 no carga, corrige, anula ni descarga')
      // Dos personas a la vez: Compras abre «Corregir» y la encargada marca la llegada antes.
      await c.getByRole('button', { name: 'Actualizar' }).click()
      await fila(c, 'QA 087 Tecno').getByRole('button', { name: 'Corregir' }).click()
      await dlg(c).locator('[name=units]').fill('99')
      await fila(e, 'QA 087 Tecno').getByRole('button', { name: 'Llegó' }).click()
      await foto(e, '4-llego')
      await dlg(e).getByRole('button', { name: 'Guardar' }).click(); await cerrado(e)
      await fila(e, 'QA 087 Tecno').getByRole('button', { name: 'Deshacer llegada' }).waitFor()
      ok((await tarjeta(e, 'Celulares en camino')) === 0, 'H1.3 al llegar deja de contar')
      await dlg(c).getByRole('button', { name: 'Guardar' }).click()
      ok(/Otra persona cambió este envío/.test(await dlg(c).getByRole('alert').innerText()) && sql("select units from shipments where supplier='QA 087 Tecno'") === '25', 'H1.6 dos a la vez: avisa y no pisa')
      await foto(c, '5-conflicto')
      await dlg(c).getByRole('button', { name: 'Cancelar' }).click(); await cerrado(c)
      await fila(e, 'QA 087 Tecno').getByRole('button', { name: 'Deshacer llegada' }).click()
      await dlg(e).getByRole('button', { name: 'Deshacer llegada' }).click(); await cerrado(e)
      await fila(e, 'QA 087 Tecno').getByRole('button', { name: 'Llegó' }).waitFor()
      ok((await tarjeta(e, 'Celulares en camino')) === 25, 'H1.3 deshacer vuelve a contar')
      await ctx.close()
    })
    await bloque('Anular e historial', async () => {
      await c.getByRole('button', { name: 'Actualizar' }).click()
      await fila(c, 'QA 087 Minimo').getByRole('button', { name: 'Anular' }).click()
      await dlg(c).locator('[name=reason]').fill('Pedido duplicado')
      await dlg(c).getByRole('button', { name: 'Confirmar anulación' }).click(); await cerrado(c)
      await fila(c, 'QA 087 Minimo').filter({ hasText: 'Anulado' }).waitFor()
      ok(sql("select count(*) from shipments where supplier='QA 087 Minimo' and voided_at is not null") === '1', 'H1.5 anulado con motivo; la fila sigue')
      await fila(c, 'QA 087 Tecno').getByRole('button', { name: 'Historial' }).click()
      await dlg(c).getByText('Alta').waitFor()
      const h = await dlg(c).innerText()
      ok(/Llegada deshecha[\s\S]*Llegada[\s\S]*Alta/.test(h) && /Encargado Trinidad/.test(h), 'H1.5 historial con quién y cuándo')
      ok(/Llegó el · Pendiente → \d\d\/\d\d\/\d{4}/.test(h) && !/\d{4}-\d\d-\d\d|[ap]\. m\.|:\d\d:\d\d/.test(h), 'historial: qué cambió, fechas d/m/a y 24 h')
      await foto(c, '6-historial')
      await dlg(c).getByRole('button', { name: 'Cerrar' }).click()
    })
    await bloque('Otros roles', async () => {
      await Promise.all([['jefe.ventas', 2], ['gerente', 3]].map(async ([u, n]) => {
        const { p, ctx } = await entrar(u)
        await p.goto(B + '/transito'); await fila(p, 'QA 087 Tecno').waitFor()
        ok((await p.locator('tbody tr').count()) === n && (await p.getByRole('button', { name: 'Nuevo envío' }).count()) === (u === 'gerente' ? 1 : 0), `${u}: ve ${n} envíos ${u === 'gerente' ? 'y puede cargar' : 'y no carga'}`)
        await ctx.close()
      }))
      await Promise.all(['sup.verdolago', 'aux.verdolago', 'cobros.verdolago'].map(async (u) => {
        const { p, ctx } = await entrar(u)
        await p.goto(B + '/transito'); await p.waitForTimeout(700)
        ok(!(await p.getByText('Mercadería en tránsito').count()), `${u}: no abre Tránsito`)
        await ctx.close()
      }))
      const { p, ctx } = await entrar('admin')
      await p.goto(B + '/admin/usuarios'); await p.getByRole('button', { name: /nuevo|agregar|crear/i }).first().click()
      ok((await p.locator('option', { hasText: 'Compras' }).count()) > 0, 'Sistemas puede elegir el rol Compras')
      await ctx.close()
    })
    await bloque('Día anterior', async () => {
      await c.goto(`${B}/transito?dia=${mas(-1)}`)
      await c.getByText('No hay envíos para este día.').waitFor()
      ok(!(await c.getByRole('button', { name: /Nuevo envío|Editar parte/ }).count()), 'un día pasado es solo lectura')
    })
    await bloque('360 px', async () => {
      for (const u of ['compras', 'enc.trinidad']) {
        const { p, ctx } = await entrar(u, 360, 740)
        await p.goto(B + '/transito'); await fila(p, 'QA 087 Tecno').waitFor()
        ok((await ancho(p)) <= 0, `${u} a 360 px no se desborda (${await ancho(p)})`)
        await foto(p, `7-360-${u}`)
        if (u === 'compras') {
          await p.getByRole('button', { name: 'Nuevo envío' }).click()
          ok((await ancho(p)) <= 0 && await dlg(p).evaluate((d) => d.scrollWidth <= d.clientWidth + 1), 'formulario a 360 px sin desborde')
          await p.screenshot({ path: `${OUT}/8-360-form.png` })
        }
        await ctx.close()
      }
    })
    ok(errors.length === 0, `sin errores en la consola ${errors.slice(0, 4).join(' | ')}`)
  } finally {
    clearTimeout(tope); await browser.close(); borrar()
  }
  console.log(`\n${res.filter(Boolean).length}/${res.length}`)
  process.exit(res.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error(e); process.exit(1) })
