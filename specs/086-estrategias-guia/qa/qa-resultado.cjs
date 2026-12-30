// QA · H4: el auxiliar ve «Ejemplo: …» en «Resultado». Crea una tarea de hoy en la base local y la borra.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')
const { execFileSync } = require('node:child_process')
const B = 'http://localhost:5186', M = 'QA086-H4'
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-At', '-c', q]).toString().trim()
;(async () => {
  const b = await chromium.launch(); let bien = false
  try {
    sql(`insert into org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id, channel_id, subchannel_id, call_list, goal, notes, created_by)
      select 5, (now() at time zone 'America/La_Paz')::date, 'morning', '06:00', '06:05', '00000000-0000-4000-8000-000000000004', c.strategy_id, c.id, s.id, 5, 2, '${M}', '00000000-0000-4000-8000-000000000002'
      from org_subchannels s join org_channels c on c.id = s.channel_id where s.name = 'Llamadas a clientes de recompra - planillas sistemas'`)
    const p = await b.newPage({ viewport: { width: 360, height: 780 } }); p.setDefaultTimeout(12000)
    await p.goto(B + '/login'); await p.getByLabel('Usuario').fill('aux.verdolago'); await p.getByLabel('Contraseña').fill('Captacion.2026')
    await p.getByRole('button', { name: /ingresar|entrar/i }).click(); await p.waitForURL((u) => !u.pathname.startsWith('/login'))
    await p.goto(B + '/planificacion'); await p.waitForTimeout(2000)
    if (!(await p.getByRole('button', { name: /resultado/i }).count())) console.log(await p.evaluate(() => location.href + ' ' + document.body.innerText.slice(0, 500)))
    await p.getByRole('button', { name: /resultado/i }).first().click()
    await p.locator('dialog[open]').getByText('Ejemplo: ').waitFor({ timeout: 8000 }).catch(() => {})
    const t = await p.locator('dialog[open]').innerText()
    bien = t.includes('Indicaciones: ' + M) && t.includes('Ejemplo: Contactados: 13. Citas: 3.')
    if (process.env.OUT) await p.screenshot({ path: process.env.OUT + '/h4-resultado.png' })
  } catch (e) { console.log(e.message.split('\n')[0]) } finally { await b.close(); sql(`delete from org_assignments where notes = '${M}'`) }
  console.log((bien ? 'ok   ' : 'FALLA ') + 'H4.1 el auxiliar ve indicaciones y ejemplo')
})()
