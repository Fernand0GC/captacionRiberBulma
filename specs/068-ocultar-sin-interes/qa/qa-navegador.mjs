// QA navegador 068 · app local :5186 · encargado Verdolago: los «Sin interés» salen de «Todos» y de Clientes asignados.
// Siembra 3 clientes «QA068» de hoy asignados a la auxiliar (2 Sin interés, 1 activo) y los borra al terminar.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
const require = createRequire('/Users/daniel/Documents/RB-union/captacionRiberBulma/package.json')
const { chromium } = require('@playwright/test')

const BASE = 'http://localhost:5186'
const OUT = process.argv[2] ?? '.'
const AUX = '00000000-0000-4000-8000-000000000004'
let fails = 0
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'OK ' : 'FALLA'} · ${name}${detail ? ' · ' + detail : ''}`) }
const sql = (q) => execSync('docker exec -i supabase_db_riber-captacion psql -U postgres -At -v ON_ERROR_STOP=1', { input: q }).toString().trim()

const clean = `set session_replication_role = replica;
delete from public.followups where prospect_id in (select id from public.prospects where full_name like 'QA068 %');
delete from public.stage_events where prospect_id in (select id from public.prospects where full_name like 'QA068 %');
delete from public.assignment_events where prospect_id in (select id from public.prospects where full_name like 'QA068 %');
delete from public.assigned_hidden where prospect_id in (select id from public.prospects where full_name like 'QA068 %');
delete from public.prospects where full_name like 'QA068 %';`
sql(clean)
sql(`
insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift, stage, assigned_to, lost_reason_id)
values
 ('01900000-0000-7000-8000-00000068e001', 'QA068 No Interesa', '79680901', '79680901', 5, '00000000-0000-4000-8000-000000000006', now() - interval '1 hour', 'morning', 'lost', '${AUX}', (select id from public.lost_reasons where name = 'No le interesa')),
 ('01900000-0000-7000-8000-00000068e002', 'QA068 Rechazado', '79680902', '79680902', 5, '00000000-0000-4000-8000-000000000006', now() - interval '1 hour', 'morning', 'lost', '${AUX}', (select id from public.lost_reasons where name = 'Rechazado: cliente moroso')),
 ('01900000-0000-7000-8000-00000068e003', 'QA068 Activo', '79680903', '79680903', 5, '00000000-0000-4000-8000-000000000006', now() - interval '1 hour', 'morning', 'followup', '${AUX}', null);
insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at)
select id, null, '${AUX}', '00000000-0000-4000-8000-000000000003', now() - interval '50 minutes' from public.prospects where full_name like 'QA068 %';
insert into public.followups (id, prospect_id, contacted_at, result, method, effective, actor_id) values
 ('01900000-0000-7000-8000-00000068f001', '01900000-0000-7000-8000-00000068e001', now() - interval '30 minutes', 'not_interested', 'call', true, '${AUX}'),
 ('01900000-0000-7000-8000-00000068f002', '01900000-0000-7000-8000-00000068e002', now() - interval '30 minutes', 'not_interested', 'call', true, '${AUX}'),
 ('01900000-0000-7000-8000-00000068f003', '01900000-0000-7000-8000-00000068e003', now() - interval '30 minutes', 'looking_product', 'call', true, '${AUX}');`)

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const errors = []
try {
  for (const width of [1280, 360]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(BASE + '/')
    await page.getByLabel('Usuario').fill('enc.verdolago')
    await page.getByLabel('Contraseña').fill('Captacion.2026')
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
    await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 15000 }).catch(() => {})
    const tag = `${width}px`

    // Seguimientos · Todos
    await page.goto(BASE + '/gestion?ver=seguimiento&q=QA068')
    await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500)
    let body = await page.innerText('body')
    check(`${tag} C1 Todos: sale el activo`, body.includes('QA068 Activo'))
    check(`${tag} C1 Todos: no salen los Sin interés`, !body.includes('QA068 No Interesa') && !body.includes('QA068 Rechazado'))
    check(`${tag} C1 nota «sin contar Sin interés»`, await page.getByTestId('all-tab-note').isVisible())
    check(`${tag} C10 360 px sin desborde (Seguimientos)`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    await page.screenshot({ path: `${OUT}/seguimientos-todos-${tag}.png`, fullPage: true })

    // Seguimientos · Sin interés
    await page.getByRole('tab', { name: /^Sin interés/ }).click()
    await page.waitForTimeout(1500)
    body = await page.innerText('body')
    check(`${tag} C2 pestaña Sin interés: salen los dos`, body.includes('QA068 No Interesa') && body.includes('QA068 Rechazado'))
    check(`${tag} C1 nota solo en Todos`, (await page.getByTestId('all-tab-note').count()) === 0)
    await page.screenshot({ path: `${OUT}/seguimientos-sin-interes-${tag}.png`, fullPage: true })

    // Actividad · Clientes asignados de la auxiliar
    await page.goto(BASE + `/gestion?ver=actividad&persona=${AUX}&metrica=assigned`)
    await page.waitForLoadState('networkidle'); await page.waitForTimeout(2000)
    const dlg = page.getByRole('dialog')
    const search = dlg.getByRole('searchbox').or(dlg.getByPlaceholder(/Buscar/)).first()
    if (await search.count()) { await search.fill('QA068'); await page.waitForTimeout(500) }
    let txt = await dlg.innerText()
    check(`${tag} C4 asignados: sale el activo`, txt.includes('QA068 Activo'))
    check(`${tag} C4 asignados: los Sin interés ocultos solos`, !txt.includes('QA068 No Interesa') && !txt.includes('QA068 Rechazado'))
    await page.screenshot({ path: `${OUT}/asignados-${tag}.png`, fullPage: true })
    await dlg.getByRole('switch', { name: 'Ver ocultos' }).click()
    await page.waitForTimeout(800)
    txt = await dlg.innerText()
    check(`${tag} C5 Ver ocultos: aparecen`, txt.includes('QA068 No Interesa') && txt.includes('QA068 Rechazado'))
    const lostRow = dlg.locator('li').filter({ hasText: 'QA068 No Interesa' })
    check(`${tag} C5 etiqueta «Sin interés»`, (await lostRow.getByTestId('hidden-badge').innerText()).trim() === 'Sin interés')
    check(`${tag} C5 sin botón Mostrar`, (await lostRow.getByRole('button', { name: /^(Mostrar|Ocultar) / }).count()) === 0)
    const activeRow = dlg.locator('li').filter({ hasText: 'QA068 Activo' })
    check(`${tag} C5 el activo conserva «Ocultar»`, (await activeRow.getByRole('button', { name: 'Ocultar QA068 Activo' }).count()) === 1)
    check(`${tag} C10 360 px sin desborde (Asignados)`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    await page.screenshot({ path: `${OUT}/asignados-ver-ocultos-${tag}.png`, fullPage: true })
    await ctx.close()
  }
  check('sin errores de JavaScript', errors.length === 0, errors.join(' | '))
  check('C1/C8 base: no se borró nada', sql(`select count(*) from public.prospects where full_name like 'QA068 %'`) === '3')
} finally {
  await browser.close()
  sql(clean)
}
console.log(fails ? `${fails} FALLAS` : 'TODO OK')
process.exit(fails ? 1 : 0)
