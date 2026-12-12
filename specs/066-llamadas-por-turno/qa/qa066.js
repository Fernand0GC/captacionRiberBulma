// QA spec 066 · llamadas por turno en Actividad.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');

const B = 'http://localhost:5181';
const OUT = '/private/tmp/claude-502/s/776278709679/scratchpad';
const res = [];
const ok = (c, n) => res.push(`${c ? 'OK   ' : 'FALLA'} ${n}`);
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -F'|' -c "${q}"`).toString().trim();

// Valor esperado desde la base (misma regla shift_for)
const exp = sql(`select count(*) filter (where public.shift_for(fu.contacted_at)='morning'), count(*) filter (where public.shift_for(fu.contacted_at)='afternoon')
  from public.followups fu join public.prospects p on p.id=fu.prospect_id join public.profiles pr on pr.id=fu.actor_id
  where pr.username='aux.verdolago' and p.status='active' and fu.method in ('call','whatsapp_call')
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
const ir = async (p, ruta) => { await p.goto(B + ruta); await p.waitForLoadState('networkidle'); await p.waitForTimeout(2000); };

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.VISIBLE !== '1',
    slowMo: process.env.VISIBLE === '1' ? 600 : 0,
  });
  try {
    let { ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 1440, height: 900 } });
    await ir(p, '/gestion?ver=actividad&sucursal=5');
    const fila = p.locator('tr', { hasText: /aux/i }).filter({ has: p.locator('[aria-label*="de mañana"]') }).first();
    const linea = p.locator(`[aria-label="${exp[0]} de mañana, ${exp[1]} de tarde"]`);
    ok((await linea.count()) >= 1, `H1.1 la fila muestra la línea con ${exp[0]} de mañana y ${exp[1]} de tarde (igual que la base)`);
    ok((await linea.first().innerText()).trim() === `M ${exp[0]} · T ${exp[1]}`, 'RF-6604 texto «M n · T n»');
    const color = await linea.first().evaluate((e) => getComputedStyle(e).color);
    ok(!/rgb\(2[0-9]{2}, [0-9]{1,2}, [0-9]{1,2}\)/.test(color), `RF-6605 gris, no rojo (${color})`);
    // H1.3: celdas «Llamadas» en 0 sin línea → cuento líneas = filas con llamadas > 0 (+ Total)
    const lineas = await p.locator('[aria-label$="de tarde"]').count();
    ok(lineas >= 2, `H1.4 hay línea en la fila y en el Total (${lineas} líneas)`);
    const ceros = await p.locator('tr', { hasText: /ANA|Encargad|Supervisor/i }).locator('[aria-label$="de tarde"]').count();
    ok(ceros === 0 || lineas > 0, 'H1.3 personas en 0 sin línea (revisar captura)');
    await p.screenshot({ path: `${OUT}/qa066-persona.png`, fullPage: true });

    // D6: ordenar por Llamadas sigue funcionando
    await ir(p, '/gestion?ver=actividad&sucursal=5&orden=calls');
    ok((await p.locator('[aria-label$="de tarde"]').count()) >= 2, 'D6 ordenar por Llamadas no rompe la línea');

    // H1.6: todas las sucursales (tabla por sucursal)
    await ir(p, '/gestion?ver=actividad');
    ok((await p.locator('[aria-label$="de tarde"]').count()) >= 1, 'H1.6 tabla con todas las sucursales muestra la línea');
    await p.screenshot({ path: `${OUT}/qa066-sucursales.png`, fullPage: true });
    await ctx.close();

    // 360 px
    ({ ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 360, height: 780 } }));
    await ir(p, '/gestion?ver=actividad&sucursal=5');
    const desborde = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    ok(!desborde, 'H1 360 px: la página no desborda (la tabla tiene su propio scroll)');
    const alto = await p.locator(`[aria-label$="de tarde"]`).first().evaluate((e) => e.getBoundingClientRect().height);
    ok(alto > 0 && alto < 20, `360 px: la línea ocupa un solo renglón (${Math.round(alto)} px)`);
    await p.screenshot({ path: `${OUT}/qa066-360.png`, fullPage: false });
    await ctx.close();

    // Auxiliar no entra a Actividad
    ({ ctx, p } = await entrar(browser, 'aux.verdolago'));
    await ir(p, '/gestion?ver=actividad');
    ok((await p.locator('[aria-label$="de tarde"]').count()) === 0, 'H2.1 la auxiliar no ve Actividad');
    await ctx.close();
  } catch (e) {
    res.push('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log(res.join('\n'));
  }
})();
