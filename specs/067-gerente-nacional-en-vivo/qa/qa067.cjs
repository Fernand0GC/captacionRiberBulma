// QA spec 067 · «Gerente:» en vivo con la nacional de la sucursal.
// Datos: asignaciones de hoy en Verdolago (5) y Trinidad (7) con lead_id congelado en «Gerente Prueba».
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');

const B = 'http://localhost:5180';
const OUT = '/private/tmp/claude-502/s/553005405395/scratchpad';
const res = [];
const ok = (c, n) => res.push(`${c ? 'OK   ' : 'FALLA'} ${n}`);
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -c "${q}"`).toString().trim();

async function entrar(browser, usuario) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
  return { ctx, p };
}
const ir = async (p, ruta) => { await p.goto(B + ruta); await p.waitForLoadState('networkidle'); await p.waitForTimeout(2000); };
const banda = (p, suc) => p.getByTestId('branch-band').filter({ hasText: suc }).first();

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.VISIBLE !== '1',
    slowMo: process.env.VISIBLE === '1' ? 600 : 0,
  });
  try {
    // Gerente general: todas las sucursales
    let { ctx, p } = await entrar(browser, 'gerente');
    await ir(p, '/planificacion');
    for (const suc of ['VERDOLAGO', 'TRINIDAD']) {
      const t = (await banda(p, suc).innerText().catch(() => '')).replace(/\s+/g, ' ');
      ok(/Gerente: Jefe de Ventas Prueba/.test(t), `CA1/CA2 ${suc}: muestra la nacional de hoy («${t}»)`);
      ok(!/Gerente: Gerente Prueba/.test(t), `CA2 ${suc}: ya no muestra el lead_id congelado`);
    }
    await p.screenshot({ path: `${OUT}/qa067-gerente.png`, fullPage: true });

    // CA4: Trinidad sin nacional → «Sin gerente» (se restaura al final)
    sql("delete from public.profile_branches where branch_id = 7 and profile_id = '00000000-0000-4000-8000-000000000009'");
    await ir(p, '/planificacion');
    const t7 = (await banda(p, 'TRINIDAD').innerText().catch(() => '')).replace(/\s+/g, ' ');
    ok(/Sin gerente/.test(t7), `CA4/CA7 Trinidad sin nacional: «Sin gerente» y la pantalla carga («${t7}»)`);
    sql("insert into public.profile_branches values ('00000000-0000-4000-8000-000000000009', 7) on conflict do nothing");
    await ctx.close();

    // CA6: encargada de Verdolago, una sola sucursal → barra de arriba
    ({ ctx, p } = await entrar(browser, 'enc.verdolago'));
    await ir(p, '/planificacion');
    const h = (await p.getByTestId('scope-header').innerText().catch(() => '')).replace(/\s+/g, ' ');
    ok(/Gerente: Jefe de Ventas Prueba/.test(h), `CA1/CA6 encargada ve su sucursal con la nacional («${h}»)`);
    ok((await p.getByTestId('branch-band').filter({ hasText: 'TRINIDAD' }).count()) === 0, 'CA6 la encargada no ve Trinidad');
    await p.screenshot({ path: `${OUT}/qa067-encargada.png`, fullPage: true });
    await ctx.close();
  } catch (e) {
    ok(false, 'error: ' + e.message);
  } finally {
    sql("insert into public.profile_branches values ('00000000-0000-4000-8000-000000000009', 7) on conflict do nothing");
    await browser.close();
    console.log(res.join('\n'));
  }
})();
