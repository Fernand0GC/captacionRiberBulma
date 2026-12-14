// QA spec 073 · H6: barra de filtros en Referidos → Freelancers. Usa los datos QA073 de qa073.cjs.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');

const B = 'http://localhost:5181';
const OUT = '/private/tmp/claude-502/s/598555433422/scratchpad';
const res = [];
const ok = (c, n) => res.push(`${c ? 'OK   ' : 'FALLA'} ${n}`);
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -F'|'`, { input: q }).toString().trim();

// Persona QA con CI y activa en Verdolago (para buscar por CI con puntos).
const [ciQa, nameQa] = sql(`select f.ci, f.full_name from public.freelancers f join public.referrers r on r.freelancer_id = f.id
  where f.full_name like 'QA073 PERSONA%' and f.ci ~ '^[0-9]{7}$' order by f.id limit 1`).split('|');
const conPuntos = ciQa.replace(/^(\d)(\d{3})(\d{3})$/, '$1.$2.$3');

async function entrar(browser, usuario, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, ...opts });
  const p = await ctx.newPage();
  await p.goto(B + '/login');
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: 'Ingresar' }).click();
  await p.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 60000 });
  await p.waitForTimeout(1500);
  return { ctx, p };
}
const ir = async (p, ruta) => { await p.goto(B + ruta); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1800); };
const mostrando = async (p) => {
  const t = await p.getByText(/^Mostrando \d+ de \d+/).first().innerText();
  const m = t.match(/Mostrando (\d+) de (\d+)/); return m ? [Number(m[1]), Number(m[2])] : [NaN, NaN];
};
const visibles = (p) => p.locator('tbody tr:visible');

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.VISIBLE !== '1',
    slowMo: process.env.VISIBLE === '1' ? 500 : 0,
  });
  try {
    let { ctx, p } = await entrar(browser, 'admin');
    await ir(p, '/referidos?seccion=freelancers');

    // H6.10 sin el selector de sucursal de arriba
    ok(await p.locator('select', { has: p.locator('option', { hasText: 'Todas las sucursales' }) }).count() === 0,
      'H6.3/10 no está el selector de sucursal de arriba de Referidos');

    // H6.1 bandejas
    const tabs = ['Todos', 'Falta CI', 'Altas sin revisar', 'Bloqueados'];
    for (const t of tabs) ok(await p.getByRole('tab', { name: new RegExp(`^${t} \\(\\d+\\)$`) }).count() === 1, `H6.1 bandeja «${t} (N)»`);
    const [, total] = await mostrando(p);
    const faltaTab = p.getByRole('tab', { name: /^Falta CI \(\d+\)$/ });
    const faltaN = Number((await faltaTab.innerText()).match(/\((\d+)\)/)[1]);
    await faltaTab.click(); await p.waitForTimeout(800);
    ok(await faltaTab.getAttribute('aria-selected') === 'true', 'H6.1 la bandeja activa queda marcada');
    ok((await mostrando(p))[0] === faltaN, `H6.1/4 «Mostrando ${faltaN} de ${total}» en Falta CI`);
    ok(p.url().includes('bandeja=missing_ci'), 'H6.6 la bandeja queda en la URL');
    await p.reload(); await p.waitForTimeout(2500);
    ok(await p.getByRole('tab', { name: /^Falta CI/ }).getAttribute('aria-selected') === 'true', 'H6.6 recargar conserva la bandeja');
    await p.getByRole('tab', { name: /^Todos/ }).click(); await p.waitForTimeout(800);

    // H6.2 buscador
    const buscar = p.getByRole('searchbox', { name: 'Buscar por nombre, CI o celular' });
    ok(await buscar.isVisible(), 'H6.2 buscador visible');
    await buscar.fill(conPuntos); await p.waitForTimeout(800);
    ok(await visibles(p).count() === 1 && (await visibles(p).first().innerText()).includes(nameQa), `H6.2 CI con puntos (${conPuntos}) encuentra a ${nameQa}`);
    await buscar.fill(`${ciQa} LP`); await p.waitForTimeout(800);
    ok(await visibles(p).count() === 1, 'H6.2 CI con extensión');
    ok(!p.url().includes(ciQa), 'H6.6 el CI buscado no va a la URL');
    ok(await p.getByRole('button', { name: new RegExp(`Búsqueda: ${ciQa} LP ✕`) }).count() === 1, 'H6.4 etiqueta de la búsqueda');
    await buscar.fill('qa073 persona'); await p.waitForTimeout(800);
    ok(await visibles(p).count() >= 2, 'H6.2 por nombre sin mayúsculas');
    await buscar.fill('zzzz sin nadie'); await p.waitForTimeout(800);
    ok(await p.getByText('No hay freelancers con estos filtros.').count() === 1, 'H6.9 mensaje sin resultados');
    await p.getByRole('button', { name: 'Limpiar todo' }).first().click(); await p.waitForTimeout(800);
    ok(await buscar.inputValue() === '' && (await mostrando(p))[0] === total, 'H6.9 «Limpiar todo» vuelve a todos');

    // H6.3 sucursal + estado
    const suc = p.getByLabel(/^Sucursal/);
    const opt = await suc.locator('option', { hasText: /^TRINIDAD \(\d+\)$/ }).count();
    ok(opt === 1, 'H6.3 opción «TRINIDAD (N)»');
    await suc.selectOption({ label: (await suc.locator('option', { hasText: /^TRINIDAD/ }).innerText()).trim() });
    await p.getByLabel('En la sucursal').selectOption({ label: 'Dado de baja' });
    await p.waitForTimeout(900);
    const esperado = Number(sql(`select count(distinct coalesce(r.freelancer_id::text, 'r' || r.id)) from public.referrers r
      left join public.freelancers f on f.id = r.freelancer_id
      where r.kind = 'freelance' and r.merged_into is null and r.branch_id = 7 and not r.active`));
    ok((await mostrando(p))[0] === esperado, `H6.3 Trinidad + Dado de baja = ${esperado} (igual que la base)`);
    ok(p.url().includes('sucursal=7') && p.url().includes('en_sucursal=removed'), 'H6.6 sucursal y estado en la URL');
    ok(await p.getByRole('button', { name: 'Sucursal: TRINIDAD ✕' }).count() === 1
      && await p.getByRole('button', { name: 'En la sucursal: Dado de baja ✕' }).count() === 1, 'H6.4 etiquetas de sucursal y estado');
    await p.getByRole('button', { name: 'Sucursal: TRINIDAD ✕' }).click(); await p.waitForTimeout(800);
    ok(!p.url().includes('sucursal=7') && await p.getByRole('button', { name: 'En la sucursal: Dado de baja ✕' }).count() === 1,
      'H6.4 la ✕ quita solo ese filtro');
    await p.getByRole('button', { name: 'Limpiar todo' }).first().click(); await p.waitForTimeout(800);

    // H6.5 orden
    const thCi = p.locator('th', { hasText: /^CI/ });
    await thCi.getByRole('button').click(); await p.waitForTimeout(800);
    ok(['ascending', 'descending'].includes(await thCi.getAttribute('aria-sort')), 'H6.5 orden por CI con aria-sort');
    const primero = await p.locator('tbody tr').first().innerText();
    const ultimo = await p.locator('tbody tr').last().innerText();
    ok(/\d{5,}/.test(primero) && /—/.test(ultimo), 'H6.5 con CI primero, sin CI al final');
    const antes = await thCi.getAttribute('aria-sort');
    await thCi.getByRole('button').click(); await p.waitForTimeout(800);
    ok(await thCi.getAttribute('aria-sort') !== antes, 'H6.5 tocar de nuevo invierte');

    // H6.7 etiquetas y fecha
    const tachada = await p.evaluate(() => [...document.querySelectorAll('tbody [title]')]
      .some((el) => getComputedStyle(el).textDecorationLine.includes('line-through')));
    ok(tachada, 'H6.7 sucursal dada de baja tachada con motivo en title');
    ok(await p.locator('thead th', { hasText: 'Alta nueva' }).count() === 0, 'H6.7 sin columna «Alta nueva»');
    ok(await p.locator('tbody').getByText(/\b\d{2}\/\d{2}\/\d{4}\b/).count() > 0, 'H6.7 ingreso dd/mm/aaaa');
    ok(await p.locator('tbody').getByText('Nueva', { exact: true }).count() > 0, 'H6.7 etiqueta «Nueva»');
    await p.screenshot({ path: `${OUT}/qa073f-escritorio.png`, fullPage: true });

    // H6.8 celular
    await p.setViewportSize({ width: 360, height: 780 });
    await ir(p, '/referidos?seccion=freelancers');
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, 'H6.8 360 px no desborda');
    const tarjetas = p.locator('button:visible', { hasText: /QA073/ });
    ok(await p.locator('table:visible').count() === 0 && await tarjetas.count() > 0,
      'H6.8 tarjetas en vez de tabla');
    await tarjetas.first().click(); await p.waitForTimeout(1200);
    ok(await p.locator('dialog[open]').count() === 1, 'H6.8 la tarjeta abre la ficha');
    await p.keyboard.press('Escape');
    await p.screenshot({ path: `${OUT}/qa073f-celular.png`, fullPage: false });
    await ctx.close();

    // H6.10 permisos
    ({ ctx, p } = await entrar(browser, 'jefe.ventas'));
    await ir(p, '/referidos?seccion=freelancers');
    ok(await p.getByRole('tab', { name: /^Freelancers/ }).count() === 0
      && await p.getByRole('searchbox', { name: 'Buscar por nombre, CI o celular' }).count() === 0, 'H6.10 el jefe no ve la pantalla');
    await ctx.close();
  } catch (e) { res.push('ERROR ' + e.message.split('\n')[0]); }
  if (process.env.VISIBLE === '1') await new Promise((r) => setTimeout(r, 4000));
  await browser.close();
  console.log(res.join('\n'));
})();
