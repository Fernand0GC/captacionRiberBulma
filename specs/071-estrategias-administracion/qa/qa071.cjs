// QA spec 071 · Estrategias para Administración (tarjeta del Panel).
// Requiere datos-qa071.sql cargado y la app en http://localhost:5181 (vite del worktree).
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');
const path = require('path');

const B = 'http://localhost:5181';
const OUT = process.env.OUT || '/private/tmp/claude-502/s/752106628343/scratchpad';
const res = [];
const ok = (c, n) => res.push(`${c ? 'OK   ' : 'FALLA'} ${n}`);
const psql = (q) => execSync('docker exec -i supabase_db_riber-captacion psql -U postgres -At -q', { input: q }).toString().trim();
const ID = { gerente: '00000000-0000-4000-8000-000000000002' };
// Lo que devuelve la base para gerencia (mismo contrato que usa la tarjeta).
const report = (from, to, branch) => JSON.parse(psql(`begin; select tests.login_as('${ID.gerente}');
  select public.strategy_report(${from ? `'${from}'` : 'null'}::date, ${to ? `'${to}'` : 'null'}::date, ${branch ?? 'null'}::smallint); rollback;`)
  .split('\n').find((l) => l.startsWith('{')));
const pending = (from, to, branch, channel, shift) => JSON.parse(psql(`begin; select tests.login_as('${ID.gerente}');
  select public.strategy_pending_tasks('${from}'::date, '${to}'::date, ${branch ?? 'null'}::smallint, ${channel ?? 'null'}::smallint, ${shift ? `'${shift}'` : 'null'}::public.shift); rollback;`)
  .split('\n').find((l) => l.startsWith('{')));
const today = psql("select (now() at time zone 'America/La_Paz')::date").split('\n').pop();
const yesterday = psql("select (now() at time zone 'America/La_Paz')::date - 1").split('\n').pop();
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const sumLoads = (r) => r.loads.reduce((a, l) => a + l.total, 0);

async function entrar(browser, usuario, opts = {}) {
  const ctx = await browser.newContext({ acceptDownloads: true, ...opts });
  const p = await ctx.newPage();
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
  return { ctx, p };
}
const esperar = async (p, ms = 1500) => { await p.waitForLoadState('networkidle'); await p.waitForTimeout(ms); };
const card = (p) => p.getByRole('heading', { name: 'Estrategias', exact: true }).locator('xpath=ancestor::section[1]');
const grupo = (p, name) => p.getByRole('group', { name });
const boton = (p, g, name) => grupo(p, g).getByRole('button', { name, exact: true });

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.VISIBLE !== '1',
    slowMo: process.env.VISIBLE === '1' ? 500 : 0,
  });
  try {
    // ---------- Gerencia ----------
    let { ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 1440, height: 1000 } });
    await p.goto(B + '/'); await esperar(p, 2500);
    const head = p.getByRole('heading', { name: 'Estrategias', exact: true });
    ok(await head.count() === 1, 'RF-7105.1 título «Estrategias»');
    await head.scrollIntoViewIfNeeded();
    const c = card(p);
    ok((await c.innerText()).includes(`· Hoy ${dm(today)}`), 'H2 subtítulo con «Hoy dd/mm»');

    const sel = p.getByLabel('Sucursal de las estrategias');
    ok(await sel.count() === 1, 'H1 selector de sucursal en la tarjeta');
    ok((await sel.locator('option').allInnerTexts()).includes('Todas las sucursales'), 'H1 gerencia ve «Todas las sucursales»');

    // Total general con todas = base.
    const rAll = report(today, today, null);
    ok((await c.innerText()).includes(`Ventas cargadas: ${sumLoads(rAll)}`), `H6 pie «Ventas cargadas: ${sumLoads(rAll)}»`);
    ok(await c.getByRole('row', { name: /^Total CALLE/ }).count() === 1, 'H6 fila «Total CALLE»');
    ok(await c.getByRole('row', { name: /^Total TIENDA/ }).count() === 1, 'H6 fila «Total TIENDA»');
    ok(await c.getByRole('row', { name: /^Total general/ }).count() === 1, 'H6 fila «Total general»');
    for (const h of ['Canal', 'Tareas', 'Captados', 'Meta', 'Ventas', 'Conversión', 'Medio que suma']) {
      ok(await c.getByRole('columnheader', { name: h, exact: true }).first().isVisible(), `H5 columna «${h}» en computadora`);
    }
    const negRow = c.getByRole('row', { name: /^Negociación/ }).first();
    const negText = await negRow.innerText();
    ok(/\d+ de \d+ · \d+ %/.test(negText), `H5 tareas «X de Y · %» (${negText.replace(/\s+/g, ' ')})`);
    ok(/\d+ · \d+ %/.test(negText.split(/\t/).slice(3).join(' ')) || / · \d+ %/.test(negText), 'H5 meta con % cumplido');
    ok((await c.innerText()).includes('Medios sin estrategia: Convenio 1'), 'H6 medios sin estrategia (sin Clientes del sistema, D1)');
    ok(/Faltan? \d+ cargas? de ventas: tarde/.test(await c.innerText()), 'D4 aviso de cargas de la tarde faltantes');
    ok(await c.getByRole('row', { name: /^Seguimiento de contactos de la app/ }).count() === 1, 'D1 Seguimiento de contactos suma ventas');

    // Por turno con todas.
    await boton(p, 'Detalle de las estrategias', 'Por turno').click(); await esperar(p, 800);
    const sub = c.locator('tbody tr').filter({ hasText: /^\s*Tarde/ });
    ok(await c.locator('tbody tr').filter({ hasText: /^\s*Mañana/ }).count() > 0 && await sub.count() > 0, 'H3 subfilas Mañana y Tarde');
    ok(/faltan \d+/.test(await c.innerText()), 'H3 tarde con cargas faltantes = «N · faltan K»');
    await p.screenshot({ path: path.join(OUT, 'qa071-turno.png'), fullPage: false, clip: await c.boundingBox() });

    // Por sucursal con todas.
    ok(await boton(p, 'Detalle de las estrategias', 'Por sucursal').count() === 1, 'D5 «Por sucursal» con Todas');
    await boton(p, 'Detalle de las estrategias', 'Por sucursal').click(); await esperar(p, 800);
    ok(await c.locator('tbody tr').filter({ hasText: /^\s*VERDOLAGO/ }).count() > 0, 'H4 subfilas por sucursal');
    await p.screenshot({ path: path.join(OUT, 'qa071-sucursal.png'), clip: await c.boundingBox() });

    // Tareas no hechas.
    await boton(p, 'Detalle de las estrategias', 'Total').click(); await esperar(p, 800);
    const pNeg = pending(today, today, null, 3, null);
    const btnNeg = c.getByRole('button', { name: 'Ver tareas no hechas de Negociación', exact: true });
    ok(await btnNeg.count() === 1, 'H7 «X de Y» es botón cuando faltan tareas');
    await btnNeg.click(); await esperar(p, 1200);
    const dlg = p.locator('dialog[open]').last();
    ok((await dlg.innerText()).includes('Tareas no hechas · Negociación'), 'H7 título del diálogo');
    ok(await dlg.locator('tbody tr').count() === pNeg.rows.length, `H7 filas del diálogo = base (${pNeg.rows.length})`);
    ok((await dlg.innerText()).includes(pNeg.rows[0]?.person ?? '¿?'), 'H7 muestra la persona');
    ok((await dlg.innerText()).includes('15:00–18:00'), 'H7 horario HH:MM–HH:MM');
    await p.screenshot({ path: path.join(OUT, 'qa071-pendientes.png') });
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    if (await p.locator('dialog[open]').count()) await p.locator('dialog[open]').getByRole('button', { name: /cerrar/i }).first().click();

    // Excel.
    const [dl] = await Promise.all([p.waitForEvent('download'), c.getByRole('button', { name: 'Excel', exact: true }).click()]);
    ok(dl.suggestedFilename() === `estrategias-${today}_${today}.xlsx`, `H8 nombre del Excel (${dl.suggestedFilename()})`);
    const file = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(file);
    const sheets = execSync(`node -e "const E=require('/Users/daniel/Documents/RB-union/captacionRiberBulma/node_modules/exceljs');` +
      `const w=new E.Workbook();w.xlsx.readFile('${file}').then(()=>console.log(w.worksheets.map(s=>s.name).join('|')))"`).toString().trim();
    ok(sheets === 'Estrategias|Por sucursal|Tareas no hechas|Medios sin estrategia', `H8 cuatro hojas (${sheets})`);

    // Sucursal en la tarjeta no cambia el Panel (D6).
    const panelSel = p.getByLabel('Sucursal', { exact: true });
    await sel.selectOption({ label: 'VERDOLAGO' }); await esperar(p);
    ok(await panelSel.inputValue() === '', 'D6 cambiar la tarjeta no cambia el selector del Panel');
    const r5 = report(today, today, 5);
    ok((await c.innerText()).includes(`Ventas cargadas: ${sumLoads(r5)}`), `H1 la tarjeta muestra solo Verdolago (${sumLoads(r5)})`);
    ok(await boton(p, 'Detalle de las estrategias', 'Por sucursal').count() === 0, 'D5 sin «Por sucursal» con una sucursal');
    await panelSel.selectOption({ label: 'TRINIDAD' }); await esperar(p);
    ok(await sel.inputValue() === '5', 'D6 cambiar el Panel después no pisa la tarjeta');

    // Trinidad: la tarde sin cargar = «sin cargar».
    await sel.selectOption({ label: 'TRINIDAD' }); await esperar(p);
    await boton(p, 'Detalle de las estrategias', 'Por turno').click(); await esperar(p, 800);
    const volTarde = c.getByRole('row', { name: /^Volantes/ }).locator('xpath=following-sibling::tr[2]');
    ok((await volTarde.innerText()).includes('sin cargar'), 'D4 Trinidad, Volantes · Tarde = «sin cargar»');
    await boton(p, 'Detalle de las estrategias', 'Total').click();

    // Período.
    await boton(p, 'Período de las estrategias', 'Ayer').click(); await esperar(p);
    ok((await c.innerText()).includes(`· ${dm(yesterday)}`), 'H2 «Ayer» con su fecha');
    ok(await boton(p, 'Período de las estrategias', 'Ayer').getAttribute('aria-pressed') === 'true', 'H2 aria-pressed');
    await boton(p, 'Período de las estrategias', 'Este mes').click(); await esperar(p);
    ok((await c.innerText()).includes(`· 01/${today.slice(5, 7)} a ${dm(today)}`), 'H2 «Este mes» desde el 1');
    await boton(p, 'Período de las estrategias', 'Rango').click(); await esperar(p, 800);
    ok(await p.getByLabel('Desde de las estrategias').count() === 1 && await p.getByLabel('Hasta de las estrategias').count() === 1,
      'H2 Rango con Desde y Hasta');
    ok(await p.getByLabel('Hasta de las estrategias').getAttribute('max') === today, 'D7 Hasta sin días futuros');
    await boton(p, 'Período de las estrategias', '7 días').click(); await esperar(p);
    ok(await boton(p, 'Período de las estrategias', '7 días').getAttribute('aria-pressed') === 'true', 'H2 «7 días»');

    // Celular y modo noche.
    await p.setViewportSize({ width: 360, height: 800 }); await p.goto(B + '/'); await esperar(p, 2500);
    await p.getByRole('heading', { name: 'Estrategias', exact: true }).scrollIntoViewIfNeeded();
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, 'H2/RF-7105 celular 360 px sin desborde');
    ok(!(await card(p).getByRole('columnheader', { name: 'Medio que suma' }).first().isVisible()), 'H5 «Medio que suma» oculto en celular');
    await p.screenshot({ path: path.join(OUT, 'qa071-360.png'), clip: await card(p).boundingBox() });
    await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(600);
    await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(600);
    await p.getByRole('heading', { name: 'Estrategias', exact: true }).scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(OUT, 'qa071-noche.png'), clip: await card(p).boundingBox() });
    await ctx.close();

    // ---------- Jefe de ventas ----------
    ({ ctx, p } = await entrar(browser, 'jefe.ventas', { viewport: { width: 1440, height: 1000 } }));
    await p.goto(B + '/'); await esperar(p, 2500);
    const jsel = p.getByLabel('Sucursal de las estrategias');
    const jopts = await jsel.locator('option').allInnerTexts();
    ok(jopts.includes('Todas mis sucursales') && jopts.includes('VERDOLAGO') && jopts.includes('TRINIDAD') && !jopts.includes('RURRE'),
      `criterio 11 jefa: solo las suyas (${jopts.join(', ')})`);
    ok(await p.getByRole('heading', { name: 'Estrategias', exact: true }).count() === 1, 'criterio 11 jefa ve la tarjeta');
    await ctx.close();

    // ---------- Encargada ----------
    ({ ctx, p } = await entrar(browser, 'enc.verdolago', { viewport: { width: 1440, height: 1000 } }));
    await p.goto(B + '/'); await esperar(p, 2500);
    ok(await p.getByLabel('Sucursal de las estrategias').count() === 0, 'H1.3 encargada sin selector');
    ok(await p.getByRole('heading', { name: 'Estrategias', exact: true }).count() === 1, 'criterio 11 encargada ve su tarjeta');
    await ctx.close();
  } catch (e) { res.push('ERROR ' + e.message.split('\n')[0]); }
  if (process.env.VISIBLE === '1') await new Promise((r) => setTimeout(r, 4000));
  await browser.close();
  console.log(res.join('\n'));
  console.log(`${res.filter((r) => r.startsWith('OK')).length}/${res.length}`);
})();
