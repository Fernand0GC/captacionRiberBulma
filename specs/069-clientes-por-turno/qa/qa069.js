// QA spec 069 · clientes por turno en Actividad.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');

const B = 'http://localhost:5181';
const OUT = '/private/tmp/claude-502/s/776278709679/scratchpad';
const res = [];
const ok = (c, n) => res.push(`${c ? 'OK   ' : 'FALLA'} ${n}`);
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -F'|' -c "${q}"`).toString().trim();

// Valor esperado desde la base (misma regla shift_for, clientes distintos)
const exp = sql(`select count(distinct fu.prospect_id) filter (where public.shift_for(fu.contacted_at)='morning'), count(distinct fu.prospect_id) filter (where public.shift_for(fu.contacted_at)='afternoon'), count(distinct fu.prospect_id)
  from public.followups fu join public.prospects p on p.id=fu.prospect_id join public.profiles pr on pr.id=fu.actor_id
  where pr.username='aux.verdolago' and p.status='active'
  and (fu.contacted_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date`).split('|').map(Number);

async function entrar(browser, usuario, opts = {}) {
  const ctx = await browser.newContext(opts);
  const p = await ctx.newPage();
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
  return { ctx, p };
}
const ir = async (p, ruta) => { await p.goto(B + ruta); await p.waitForLoadState('networkidle'); await p.waitForTimeout(process.env.VISIBLE === '1' ? 5000 : 2000); };

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.VISIBLE !== '1',
    slowMo: process.env.VISIBLE === '1' ? 600 : 0,
  });
  try {
    let { ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 1440, height: 900 } });
    await ir(p, '/gestion?ver=actividad&sucursal=5');
    const fila = p.locator('tbody tr', { hasText: 'Auxiliar Verdolago' }).first();
    const celdaCli = fila.locator('td').nth(7);
    ok((await celdaCli.innerText()).startsWith(String(exp[2])), `C1 Clientes de la auxiliar = ${exp[2]} (base)`);
    const lineaCli = celdaCli.locator(`[aria-label="${exp[0]} de mañana, ${exp[1]} de tarde"]`);
    ok((await lineaCli.count()) === 1, `C1/C2 línea bajo Clientes: M ${exp[0]} · T ${exp[1]} (clientes distintos)`);
    ok(exp[0] + exp[1] > exp[2], `C1 caso de prueba con cliente en ambos turnos (M+T ${exp[0] + exp[1]} > ${exp[2]})`);
    const ceroCli = p.locator('tbody tr', { hasText: 'Auxiliar Demo Cuatro' }).locator('td').nth(7);
    ok((await ceroCli.locator('[aria-label$="de tarde"]').count()) === 0, 'C3 Clientes en 0 sin línea');
    const totalCli = p.locator('tfoot td').nth(7);
    ok((await totalCli.locator('[aria-label$="de tarde"]').count()) === 1, 'C4 fila Total con línea bajo Clientes');
    ok((await fila.locator('td').nth(0).locator('[aria-label$="de tarde"]').count()) === 1, 'C9 la línea de Llamadas (066) sigue');
    const nota = p.getByText('Clientes M/T: un cliente atendido en la mañana y en la tarde cuenta en los dos turnos.');
    ok((await nota.count()) >= 1 && (await nota.first().isVisible()), 'C5 nota fija bajo la tabla');
    await p.screenshot({ path: `${OUT}/qa069-persona.png`, fullPage: true });

    await ir(p, '/gestion?ver=actividad');
    const filaSuc = p.locator('tbody tr', { hasText: /VERDOLAGO/i }).first();
    ok((await filaSuc.locator('[aria-label$="de tarde"]').count()) >= 2, 'C4 tabla por sucursal: línea en Llamadas y Clientes');
    ok((await p.getByText('Clientes M/T:', { exact: false }).count()) >= 1, 'C5 nota también en la tabla por sucursal');
    await ctx.close();

    ({ ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 360, height: 780 } }));
    await ir(p, '/gestion?ver=actividad&sucursal=5');
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'C 360 px: la página no desborda');
    await ctx.close();

    ({ ctx, p } = await entrar(browser, 'aux.verdolago'));
    await ir(p, '/gestion?ver=actividad');
    ok((await p.locator('[aria-label$="de tarde"]').count()) === 0, 'C7 la auxiliar no ve Actividad');
    await ctx.close();
  } catch (e) {
    res.push('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log(res.join('\n'));
  }
})();
