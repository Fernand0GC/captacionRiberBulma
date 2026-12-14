// QA spec 070 · filtro de turno en Actividad.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');

const B = 'http://localhost:5181';
const OUT = '/private/tmp/claude-502/s/776278709679/scratchpad';
const res = [];
const ok = (c, n) => res.push(`${c ? 'OK   ' : 'FALLA'} ${n}`);
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -F'|' -c "${q}"`).toString().trim();

// Esperado desde la base: total y llamadas de la auxiliar hoy, por turno (misma regla shift_for).
const exp = (shift) => {
  const w = shift ? ` and public.shift_for(fu.contacted_at)='${shift}'` : '';
  return sql(`select count(*), count(*) filter (where fu.method in ('call','whatsapp_call'))
    from public.followups fu join public.prospects p on p.id=fu.prospect_id join public.profiles pr on pr.id=fu.actor_id
    where pr.username='aux.verdolago' and p.status='active' and p.branch_id=5
    and (fu.contacted_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date${w}`).split('|').map(Number);
};
const E = { all: exp(null), am: exp('morning'), pm: exp('afternoon') };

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
const ir = async (p, ruta) => { await p.goto(B + ruta); await p.waitForLoadState('networkidle'); await p.waitForTimeout(2000); };
const fila = (p) => p.locator('tbody tr', { hasText: 'Auxiliar Verdolago' }).first();
const celda = (p, i) => fila(p).locator('td').nth(i); // td 0 = Llamadas … 7 = Clientes, 8 = Asignados, 9 = Total
const num = async (loc) => Number(((await loc.innerText()).trim().split(/\s/)[0]) || 0);

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.VISIBLE !== '1',
    slowMo: process.env.VISIBLE === '1' ? 600 : 0,
  });
  try {
    let { ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 1440, height: 900 } });
    await ir(p, '/gestion?ver=actividad&sucursal=5');
    const todo = p.getByRole('button', { name: /Todo el día/ });
    const man = p.getByRole('button', { name: /Mañana/ });
    const tar = p.getByRole('button', { name: /Tarde/ });
    ok((await todo.count()) === 1 && (await man.count()) === 1 && (await tar.count()) === 1, 'D3 tres botones de turno');
    ok((await todo.getAttribute('aria-pressed')) === 'true', 'D3 por defecto «Todo el día»');
    ok(/hasta 13:00/.test(await man.innerText()) && /desde 13:00/.test(await tar.innerText()), 'D3 el corte se ve en los botones');
    ok((await p.locator('[aria-label$="de tarde"]').count()) === 0, 'D1 sin líneas M·T');
    ok((await p.getByText('Clientes M/T', { exact: false }).count()) === 0, 'D1 sin la nota de Clientes M/T');
    ok((await num(celda(p, 9))) === E.all[0], `H1.3 todo el día: total ${E.all[0]} (base)`);
    const asigTodo = await num(celda(p, 8));

    await man.click(); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1500);
    ok(p.url().includes('turno=manana'), 'H2.3 el turno queda en la URL');
    ok((await man.getAttribute('aria-pressed')) === 'true', 'D3 «Mañana» activo');
    ok((await num(celda(p, 9))) === E.am[0] && (await num(celda(p, 0))) === E.am[1], `H1.1 mañana: total ${E.am[0]}, llamadas ${E.am[1]} (base)`);
    ok((await p.getByText(/contactos? · .*· Mañana/).count()) >= 1, 'H2.2 encabezado dice «· Mañana»');
    ok((await p.locator('thead').getByText(/día completo/i).count()) >= 1, 'D2 Asignados dice «día completo»');
    ok((await num(celda(p, 8))) === asigTodo, 'D2 Asignados no cambia con el turno');
    await p.screenshot({ path: `${OUT}/qa070-manana.png`, fullPage: true });

    // H2.1: detalle respeta el turno
    if (E.am[1] > 0) {
      await celda(p, 0).getByRole('button').first().click();
      await p.waitForTimeout(2000);
      const items = await p.locator('dialog[open] ul[aria-label="Contactos"] > li').count();
      ok(items === E.am[1], `H2.1 detalle de llamadas de la mañana: ${items} = ${E.am[1]}`);
      await p.keyboard.press('Escape'); await p.waitForTimeout(800);
    } else ok(false, 'H2.1 sin llamadas de mañana para probar el detalle (revisar datos)');

    await tar.click(); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1500);
    ok((await num(celda(p, 9))) === E.pm[0], `H1.1 tarde: total ${E.pm[0]} (base)`);
    await p.getByRole('button', { name: '7 días' }).click(); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1500);
    ok(p.url().includes('turno=tarde'), 'H2.3 al cambiar a «7 días» sigue en Tarde');

    await ir(p, '/gestion?ver=actividad&turno=manana');
    ok((await p.getByRole('button', { name: /Mañana/ }).getAttribute('aria-pressed')) === 'true', 'H2.3 abrir con ?turno=manana');
    const filaSuc = p.locator('tbody tr', { hasText: /VERDOLAGO/i }).first();
    ok((await filaSuc.count()) === 1, 'H1.4 tabla por sucursal con turno');
    await ir(p, '/gestion?ver=actividad&sucursal=5&turno=noche');
    ok((await p.getByRole('button', { name: /Todo el día/ }).getAttribute('aria-pressed')) === 'true', 'H2.4 turno inválido = Todo el día');
    await ctx.close();

    ({ ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 360, height: 780 } }));
    await ir(p, '/gestion?ver=actividad&sucursal=5&turno=tarde');
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), '360 px: la página no desborda');
    await p.screenshot({ path: `${OUT}/qa070-360.png` });
    await ctx.close();

    ({ ctx, p } = await entrar(browser, 'aux.verdolago'));
    await ir(p, '/gestion?ver=actividad&turno=manana');
    ok((await p.getByRole('button', { name: /Todo el día/ }).count()) === 0, 'H3.1 la auxiliar no ve Actividad');
    await ctx.close();
  } catch (e) {
    res.push('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log(res.join('\n'));
  }
})();
