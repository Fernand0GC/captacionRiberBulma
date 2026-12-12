// QA navegador 065 · app local :5181 · supervisor de Verdolago (sucursal 5) gestiona su sucursal.
// Uso: node qa-navegador.mjs <carpeta-capturas>
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
const require = createRequire('/Users/daniel/Documents/RB-union/captacionRiberBulma/package.json')
const { chromium } = require('@playwright/test')

const BASE = 'http://localhost:5181'
const OUT = process.argv[2] ?? '.'
const results = []
const ok = (name, pass, detail = '') => {
  results.push({ name, pass })
  console.log(`${pass ? 'OK ' : 'FALLA'} · ${name}${detail ? ' · ' + detail : ''}`)
}
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -c "${q}"`).toString().trim()

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: process.env.VISIBLE !== '1',
  slowMo: process.env.VISIBLE === '1' ? 500 : 0,
})

async function entrar(usuario, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('response', (r) => { if (r.url().includes('/rest/v1/rpc/') && r.status() >= 400) errors.push(`${r.status()} ${r.url().split('/rpc/')[1]}`) })
  await page.goto(BASE + '/')
  await page.getByLabel('Usuario').fill(usuario)
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
  await page.waitForLoadState('networkidle')
  return { ctx, page, errors }
}
const ir = async (page, ruta) => {
  await page.goto(BASE + ruta, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
}
const nav = (page) => page.locator('nav').first()
const sinDesborde = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)

let original = ''
try {
  // ── Supervisor, escritorio ──
  let { ctx, page, errors } = await entrar('sup.verdolago')
  const menu = await nav(page).innerText()
  for (const item of ['Panel', 'Captaciones', 'Repartir', 'Mi equipo', 'Mis contactos', 'Registrar']) {
    ok(`H1.1 menú del supervisor muestra «${item}»`, menu.includes(item))
  }
  ok('H5.2 menú del supervisor sin «Permisos» ni «Usuarios»', !menu.includes('Permisos') && !menu.includes('Usuarios'))

  await ir(page, '/gestion')
  ok('H1.2 /gestion abre (no redirige)', page.url().includes('/gestion'))
  ok('RF-05 sin selector de sucursal en /gestion', (await page.getByLabel(/sucursal/i).count()) === 0)
  await page.screenshot({ path: `${OUT}/gestion-1280.png` })
  for (const vista of ['Seguimientos', 'Actividad', 'Del día']) {
    const tab = page.getByRole('button', { name: vista, exact: true }).or(page.getByRole('tab', { name: vista, exact: true }))
    if (await tab.count()) {
      await tab.first().click()
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(1200)
      ok(`H1.2 vista «${vista}» carga sin errores de base`, !errors.some((e) => /^4\d\d /.test(e)), errors.join(' | '))
      await page.screenshot({ path: `${OUT}/gestion-${vista.replace(' ', '-')}.png` })
    } else ok(`H1.2 vista «${vista}» existe`, false)
  }
  await ir(page, '/gestion')
  ok('H2.2 Captaciones ofrece «Seleccionar»', (await page.getByRole('button', { name: /Seleccionar/ }).count()) > 0)

  await ir(page, '/panel')
  ok('H1.3 /panel abre', page.url().includes('/panel'))
  await page.screenshot({ path: `${OUT}/panel-1280.png` })

  await ir(page, '/repartir')
  ok('H2.1 /repartir abre', page.url().includes('/repartir'))
  await page.screenshot({ path: `${OUT}/repartir-1280.png` })

  await ir(page, '/equipo')
  ok('H4.1 /equipo abre', page.url().includes('/equipo'))
  ok('H4.1 «Registrar salida» visible', (await page.getByRole('button', { name: 'Registrar salida' }).count()) > 0)
  ok('D4 sin «Nueva volantera»', (await page.getByRole('button', { name: /Nueva volantera/i }).count()) === 0)
  ok('D4 sin menú ⋮ por volantera', (await page.getByRole('button', { name: /^Opciones de / }).count()) === 0)
  await page.screenshot({ path: `${OUT}/equipo-1280.png`, fullPage: true })

  const p5 = sql("select id from prospects where branch_id = 5 and status = 'active' and stage not in ('sale','lost') and assigned_to = '00000000-0000-4000-8000-000000000004' order by received_at desc, id limit 1")
  await ir(page, `/cliente/${p5}`)
  ok('H3.1 ficha del cliente abre', !(await page.innerText('body')).match(/no (tienes|tiene) permiso|forbidden/i))
  ok('H3.1 la ficha no ofrece editar datos', (await page.getByRole('button', { name: /^Editar/ }).count()) === 0)
  ok('D8 la ficha ofrece cambiar el responsable', (await page.getByLabel('Responsable').count()) > 0)
  if (await page.getByLabel('Responsable').count()) {
    await page.getByLabel('Responsable').selectOption('00000000-0000-4000-8000-000000000003')
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(1500)
    ok('D8/H2.2 reasignar desde la ficha queda guardado a nombre del supervisor',
      sql(`select actor_id || '>' || to_user from assignment_events where prospect_id = '${p5}' order by created_at desc limit 1`) ===
        '00000000-0000-4000-8000-000000000005>00000000-0000-4000-8000-000000000003')
    sql(`update prospects set assigned_to = '00000000-0000-4000-8000-000000000004' where id = '${p5}'`) // vuelve al dato de QA
  }
  await page.screenshot({ path: `${OUT}/ficha-1280.png` })
  ok('Sin errores 4xx/5xx de la base en el recorrido del supervisor', !errors.some((e) => /^[45]\d\d /.test(e)), errors.join(' | '))
  await ctx.close()

  // ── Supervisor, celular ──
  ;({ ctx, page, errors } = await entrar('sup.verdolago', 360))
  for (const ruta of ['/gestion', '/panel', '/repartir', '/equipo']) {
    await ir(page, ruta)
    ok(`360 px: ${ruta} no desborda`, await sinDesborde(page))
    await page.screenshot({ path: `${OUT}/${ruta.slice(1)}-360.png`, fullPage: true })
  }
  await ctx.close()

  // ── D9: al cambiar de usuario en el mismo navegador no quedan datos de la sesión anterior ──
  // Dato de QA: un cliente de Trinidad pasa a hoy y se restaura al final (finally) con sus fechas originales.
  original = sql("select received_at || '|' || client_created_at from prospects where full_name = 'DEMO043 927' and branch_id = 7")
  sql("update prospects set received_at = now(), client_created_at = now() where full_name = 'DEMO043 927' and branch_id = 7")
  ;({ ctx, page, errors } = await entrar('enc.trinidad'))
  await ir(page, '/gestion')
  await page.getByRole('button', { name: 'Este mes', exact: true }).click()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
  const trinidad = ['DEMO043 927']
  const cuerpoTrinidad = await page.innerText('body')
  ok('D9 control: la encargada de Trinidad ve sus clientes', trinidad.some((n) => n && cuerpoTrinidad.includes(n)))
  await page.getByRole('button', { name: 'Salir' }).click()
  await page.waitForURL((u) => u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
  await page.getByLabel('Usuario').fill('sup.verdolago')
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
  await page.waitForLoadState('networkidle')
  await page.locator('nav').first().getByRole('link', { name: 'Captaciones' }).click()
  await page.getByRole('button', { name: 'Este mes', exact: true }).click()
  let fuga = false
  for (let i = 0; i < 20 && !fuga; i++) { // observa 2 s desde que se abre la vista
    const t = await page.innerText('body')
    fuga = t.includes('TRINIDAD') || trinidad.some((n) => n && t.includes(n))
    await page.waitForTimeout(100)
  }
  ok('D9 tras cambiar de usuario no aparece TRINIDAD ni sus clientes (2 s observando)', !fuga)
  await ctx.close()

  // D9 con dos pestañas: la A queda en Captaciones de Trinidad; en la B sale y entra el supervisor de Verdolago.
  ;({ ctx, page, errors } = await entrar('enc.trinidad'))
  await ir(page, '/gestion')
  await page.getByRole('button', { name: 'Este mes', exact: true }).click()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
  ok('D9 pestañas · control: la pestaña A muestra a Trinidad', (await page.innerText('body')).includes('DEMO043 927'))
  const b = await ctx.newPage()
  await b.goto(BASE + '/')
  await b.waitForLoadState('networkidle')
  await b.getByRole('button', { name: 'Salir' }).click()
  await b.waitForURL((u) => u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
  await b.getByLabel('Usuario').fill('sup.verdolago')
  await b.getByLabel('Contraseña').fill('Captacion.2026')
  await b.getByRole('button', { name: 'Ingresar', exact: true }).click()
  await b.waitForURL((u) => !u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(3000)
  const tA = await page.innerText('body')
  ok('D9 pestañas: la pestaña A ya no muestra datos de Trinidad', !tA.includes('DEMO043 927') && !tA.includes('TRINIDAD'))
  await ctx.close()

  // ── Encargada: nada cambió ──
  ;({ ctx, page, errors } = await entrar('enc.verdolago'))
  const menuEnc = await nav(page).innerText()
  ok('H5.1 encargada: menú con Panel, Captaciones, Repartir, Mi equipo', ['Panel', 'Captaciones', 'Repartir', 'Mi equipo'].every((i) => menuEnc.includes(i)))
  await ir(page, '/equipo')
  ok('H5.1 encargada sigue viendo administración de cuentas (menú ⋮)', (await page.getByRole('button', { name: /^Opciones de / }).count()) > 0)
  await ctx.close()

  // ── Auxiliar: sigue sin acceso ──
  ;({ ctx, page, errors } = await entrar('aux.verdolago'))
  const menuAux = await nav(page).innerText()
  ok('H1.5 auxiliar: sin Panel, Captaciones, Repartir ni Mi equipo', !['Panel', 'Captaciones', 'Repartir', 'Mi equipo'].some((i) => menuAux.includes(i)))
  await ir(page, '/gestion')
  ok('H1.5 auxiliar: /gestion no abre', !page.url().includes('/gestion') || (await page.getByRole('button', { name: /Seleccionar/ }).count()) === 0)
  await ctx.close()
} catch (e) {
  ok('ERROR ' + e.message.split('\n')[0], false)
} finally {
  if (original) {
    const [r, c] = original.split('|')
    sql(`update prospects set received_at = '${r}', client_created_at = '${c}' where full_name = 'DEMO043 927' and branch_id = 7`)
  }
}
await browser.close()
const pass = results.filter((r) => r.pass).length
console.log(`\n${pass}/${results.length}`)
