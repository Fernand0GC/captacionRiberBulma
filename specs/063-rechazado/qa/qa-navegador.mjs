// QA navegador 063 · app local :5181 · auxiliar Verdolago registra «Rechazado» en Mis contactos.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
const require = createRequire('/Users/daniel/Documents/RB-union/captacionRiberBulma/package.json')
const { chromium } = require('@playwright/test')

const BASE = 'http://localhost:5181'
const OUT = process.argv[2]
let fails = 0
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'OK ' : 'FALLA'} · ${name}${detail ? ' · ' + detail : ''}`) }
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -c "${q.replace(/"/g, '\\"')}"`).toString().trim()

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(BASE + '/')
await page.getByLabel('Usuario').fill('aux.verdolago')
await page.getByLabel('Contraseña').fill('Captacion.2026')
await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
await page.goto(BASE + '/seguimiento')
await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500)

// Abrir el diálogo del primer contacto
await page.getByRole('button', { name: /^Registrar/ }).first().click()
const dlg = page.getByRole('dialog')
await dlg.waitFor()
const name = (await dlg.locator('h2').first().innerText()).trim()
const r = (n) => dlg.getByRole('radio', { name: n, exact: true })
const save = dlg.getByRole('button', { name: 'Guardar' })

check('C1 botón «Rechazado» en el diálogo', await r('Rechazado').count() === 1)
await r('Rechazado').click()
check('C2 aparece «Motivo del rechazo»', await dlg.getByText('Motivo del rechazo *').isVisible())
check('C2 sin motivo: Guardar deshabilitado', await save.isDisabled())
await r('Cliente moroso').click()
check('C2 moroso: observación opcional y Guardar habilitado', (await dlg.innerText()).includes('(opcional)') && await save.isEnabled())
await page.screenshot({ path: `${OUT}/rechazado-moroso-360.png`, fullPage: true })
await r('Otro').click()
check('C2 otro: rótulo «obligatoria»', (await dlg.innerText()).includes('(obligatoria: explica el motivo)'))
check('C2 otro sin observación: Guardar deshabilitado', await save.isDisabled())
await dlg.locator('textarea').fill('   ')
check('C2 otro con solo espacios: sigue deshabilitado', await save.isDisabled())
await r('No le interesa').click(); await r('Rechazado').click()
check('C2 cambiar de resultado borra el motivo', await save.isDisabled() && (await r('Otro').getAttribute('aria-checked')) === 'false')
await r('Otro').click()
await dlg.locator('textarea').fill('QA 063: agresivo con el personal')
await page.screenshot({ path: `${OUT}/rechazado-otro-360.png`, fullPage: true })
check('C7 360 px: no desborda', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
await save.click()
await page.waitForTimeout(1500)
check('C4 aviso «✓ Rechazado → Sin interés»', (await page.innerText('body')).includes('Rechazado → Sin interés'))

const row = sql(`select p.stage || '|' || l.name || '|' || f.reject_reason || '|' || f.effective || '|' || coalesce(f.note,'')
  from public.prospects p join public.lost_reasons l on l.id = p.lost_reason_id
  join lateral (select * from public.followups x where x.prospect_id = p.id order by created_at desc limit 1) f on true
  where p.full_name = '${name.replace(/'/g, "''")}' and p.assigned_to = '00000000-0000-4000-8000-000000000004' order by p.updated_at desc limit 1`)
check('C4 base: cerrado, motivo «Rechazado: otro», efectivo, observación', row === 'lost|Rechazado: otro|other|true|QA 063: agresivo con el personal', row)
check('sin errores de página', errors.length === 0, errors.join(' | '))
console.log(`PROSPECTO=${name}`)
await browser.close()
process.exit(fails ? 1 : 0)
