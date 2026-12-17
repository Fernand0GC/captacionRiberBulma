// QA de navegador · spec 080 (traspaso parcial). Uso: node qa-navegador.mjs (app en BASE, base local con la migración
// 20261228000100). Cuenta: enc.verdolago (clave Captacion.2026). Traspasa 57 de Dennys Cambero a Yulisa Yarari:
// después correr qa/deshacer-qa.sql para devolverlos.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
const require = createRequire(import.meta.url)
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const BASE = process.env.BASE ?? 'http://localhost:5188'
const OUT = process.env.OUT ?? '/private/tmp/claude-502/s/403266226410/scratchpad/qa080'
const DENNYS = '28febff2-c445-47f0-b3a4-f749b9dd4421'
const YULISA = '659e98a8-9440-4754-aaa6-54479860bd41'
const results = []
const ok = (cond, name) => { results.push([!!cond, name]); console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`) }
const visible = async (loc) => loc.first().isVisible().catch(() => false)
const sql = (q) => execSync(`docker exec supabase_db_riber-captacion psql -U postgres -At -c "${q}"`).toString().trim()
const load = (id) => Number(sql(`select count(*) from public.prospects where assigned_to = '${id}' and status = 'active' and stage not in ('sale','lost')`))

const login = async (page, user) => {
  await page.goto(`${BASE}/login`)
  await page.evaluate(() => localStorage.clear())
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Usuario').fill(user)
  await page.getByLabel('Contraseña').fill('Captacion.2026')
  await page.getByRole('button', { name: /ingresar|entrar/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
}

const openDialog = async (page) => {
  await page.goto(`${BASE}/gestion?ver=actividad&periodo=mes&persona=${DENNYS}&metrica=assigned`)
  const btn = page.getByRole('button', { name: 'Traspasar clientes' }).first()
  await btn.waitFor({ timeout: 20000 })
  await btn.click()
  await page.getByText('Traspasar clientes de Dennys Cambero').waitFor({ timeout: 15000 })
  await page.getByText(/^Yulisa Yarari · Ya tiene/).waitFor({ timeout: 15000 })
}

const run = async () => {
  const { mkdirSync } = await import('node:fs'); mkdirSync(OUT, { recursive: true })
  const total = load(DENNYS); const yulisaBefore = load(YULISA)
  const browser = await chromium.launch({ headless: !process.env.VISIBLE })
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, 'enc.verdolago')
  await openDialog(page)

  const recibe = page.getByLabel('Recibe Yulisa Yarari')
  const radio = (name) => page.getByRole('radio', { name })
  await radio('Libre').click()
  await page.getByText(/^Yulisa Yarari · Ya tiene/).click()
  await recibe.fill('57')
  const partial = `57 de ${total} · ${total - 57} se quedan con Dennys Cambero`
  ok(await visible(page.getByText(partial, { exact: true })), `C1 contador «${partial}»`)
  const counterRed = await page.getByText(partial, { exact: true }).evaluate((el) => el.className.includes('text-rb-red'))
  ok(!counterRed, 'C1 el contador parcial no está en rojo')
  const send = page.getByRole('button', { name: 'Traspasar 57 clientes' })
  ok(await send.isEnabled(), 'C1 botón «Traspasar 57 clientes» activo')
  await page.screenshot({ path: `${OUT}/c1-libre-57.png` })

  await radio('Retirado').click()
  ok(await visible(page.getByText('Con Retirado se traspasan todos')), 'C3 aviso «Con Retirado se traspasan todos»')
  ok(await send.isDisabled(), 'C3 con Retirado el botón queda apagado')
  await page.screenshot({ path: `${OUT}/c3-retirado.png` })

  await radio('Vacaciones').click()
  ok(await send.isEnabled(), 'C2 con Vacaciones también vale la parte')
  await recibe.fill('0')
  ok(await page.getByRole('button', { name: `Traspasar ${total} clientes` }).isDisabled(), 'C4 suma 0 → botón apagado')
  await recibe.fill(String(total + 1))
  ok(await page.getByRole('button', { name: `Traspasar ${total} clientes` }).isDisabled(), 'C4 suma mayor al total → botón apagado')

  // 360 px: el contador largo no desborda
  await recibe.fill('57')
  await radio('Libre').click()
  await page.setViewportSize({ width: 360, height: 760 })
  await page.waitForTimeout(400)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  ok(!overflow, '360 px: la página no desborda')
  await page.screenshot({ path: `${OUT}/c1-360px.png` })
  await page.setViewportSize({ width: 1280, height: 900 })

  await send.click()
  ok(await page.getByText('✓ 57 clientes traspasados').first().waitFor({ timeout: 15000 }).then(() => true, () => false),
    'C2 aviso «✓ 57 clientes traspasados»')
  await page.screenshot({ path: `${OUT}/c2-hecho.png` })
  ok(load(DENNYS) === total - 57, `C2 Dennys queda con ${total - 57} (tiene ${load(DENNYS)})`)
  ok(load(YULISA) === yulisaBefore + 57, `C2 Yulisa recibe 57 (${yulisaBefore} → ${load(YULISA)})`)
  ok(sql(`select count(*) from public.assignment_events where from_user = '${DENNYS}' and to_user = '${YULISA}' and reason = 'day_off' and created_at > now() - interval '5 minutes'`) === '57',
    'C2 57 eventos con motivo Libre')
  ok(errors.length === 0, `sin errores de página (${errors.length})`)

  await browser.close()
  const fails = results.filter(([c]) => !c).length
  console.log(`\n${results.length - fails}/${results.length} en verde · capturas en ${OUT}`)
  process.exit(fails ? 1 : 0)
}
run().catch((e) => { console.error(e); process.exit(1) })
