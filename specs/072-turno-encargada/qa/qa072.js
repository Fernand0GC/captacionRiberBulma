// QA spec 072 · turno de encargada. Base local (supabase_db_riber-captacion), app en :5182.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');

const B = 'http://localhost:5182';
const OUT = '/private/tmp/claude-502/s/350772506169/scratchpad';
const res = [];
const ok = (c, n) => res.push(`${c ? 'OK   ' : 'FALLA'} ${n}`);
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -F'|' -c "${q}"`).toString().trim();

const TODAY = sql("select (now() at time zone 'America/La_Paz')::date");
const SUN = sql("select d from generate_series((now() at time zone 'America/La_Paz')::date, (now() at time zone 'America/La_Paz')::date + 6, '1 day') d where extract(dow from d) = 0").slice(0, 10);
const lbl = (d) => {
  const [y, m, dd] = d.split('-').map(Number);
  const w = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  return `${w} ${String(dd).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
};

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
const ir = async (p, ruta) => { await p.goto(B + ruta); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1800); };
const tabla = (p) => p.getByRole('table', { name: 'Turnos de encargada' });
const fila = (p, d) => tabla(p).locator('tr', { has: p.locator('th', { hasText: lbl(d) }) });
const dialogo = (p) => p.getByRole('dialog');
const banner = (p) => p.getByTestId('duty-banner');
const ofreceCobija = async (p) => {
  await ir(p, '/planificacion');
  const txt = (await p.locator('select').allInnerTexts()).join(' ') + (await p.locator('main').innerText());
  return /COBIJA/i.test(txt);
};

(async () => {
  sql('delete from public.duty_shifts');
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.VISIBLE !== '1',
    slowMo: process.env.VISIBLE === '1' ? 500 : 0,
  });
  try {
    // ===== Gerencia arma el calendario (H1) =====
    let { ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 1440, height: 900 } });
    await ir(p, '/equipo');
    ok(await p.getByTestId('duty-section').isVisible(), 'H1.1 sección «Turnos de encargada» en Mi equipo');
    ok((await banner(p).count()) === 0, 'H3.2 sin turno hoy no hay franja');
    const filas0 = await tabla(p).locator('tbody tr').count();
    ok(filas0 >= 8, `H1.1 próximos 8 domingos (${filas0} filas)`);
    ok((await fila(p, SUN).innerText()).includes('Sin asignar'), `H1.1 ${lbl(SUN)} «Sin asignar»`);

    await fila(p, SUN).getByLabel(`Encargada del ${lbl(SUN)}`).selectOption({ label: 'Jefe de Ventas Prueba' });
    await fila(p, SUN).getByRole('button', { name: 'Asignar' }).click();
    await p.waitForTimeout(1500);
    ok((await fila(p, SUN).innerText()).includes('Jefe de Ventas Prueba'), 'H1.2 asignado sin recargar');
    ok((await fila(p, SUN).innerText()).includes('Gerente'), 'H1.2 «Asignado por» gerencia');

    await fila(p, SUN).getByLabel(`Encargada del ${lbl(SUN)}`).selectOption({ label: 'Katsuko QA' });
    await fila(p, SUN).getByRole('button', { name: 'Cambiar' }).click();
    const q = await dialogo(p).innerText();
    ok(q.includes(`El ${lbl(SUN)} ya tiene a Jefe de Ventas Prueba. ¿Reemplazar por Katsuko QA?`), 'H1.3 aviso de reemplazo con nombres');
    await dialogo(p).getByRole('button', { name: 'Cancelar' }).click();
    await p.waitForTimeout(800);
    ok((await fila(p, SUN).innerText()).includes('Jefe de Ventas Prueba'), 'H1.3 «Cancelar» no cambia nada');
    await fila(p, SUN).getByLabel(`Encargada del ${lbl(SUN)}`).selectOption({ label: 'Katsuko QA' });
    await fila(p, SUN).getByRole('button', { name: 'Cambiar' }).click();
    await dialogo(p).getByRole('button', { name: 'Reemplazar' }).click();
    await p.waitForTimeout(1500);
    ok((await fila(p, SUN).innerText()).includes('Katsuko QA'), 'H1.3 «Reemplazar» deja a la nueva');

    // Otra fecha: hoy (no domingo) para Jefe de Ventas.
    await p.getByRole('button', { name: '+ Otra fecha' }).click();
    const otra = p.locator('form', { has: p.getByLabel('Otra fecha') });
    await otra.getByLabel('Otra fecha').fill(TODAY);
    await otra.getByLabel('Encargada').selectOption({ label: 'Jefe de Ventas Prueba' });
    await otra.getByRole('button', { name: 'Asignar' }).click();
    await p.waitForTimeout(2000);
    ok((await fila(p, TODAY).innerText()).includes('Jefe de Ventas Prueba'), `H1.4 otra fecha (${lbl(TODAY)}) asignada`);
    ok((await fila(p, TODAY).innerText()).includes('Otro día'), 'H1.4 columna Día «Otro día»');
    ok(/Turno de hoy: Jefe de Ventas Prueba \(todas las sucursales\)/.test(await banner(p).innerText().catch(() => '')),
      'H3.1 la franja aparece sin recargar');
    await otra.getByLabel('Otra fecha').fill(sql("select ((now() at time zone 'America/La_Paz')::date - 1)::text"));
    ok(await otra.getByRole('button', { name: 'Asignar' }).isDisabled(), 'D8 día pasado: «Asignar» deshabilitado');
    const cabe = await tabla(p).evaluate((t) => { const c = t.parentElement; return c.scrollWidth <= c.clientWidth + 1; });
    ok(cabe, '1440 px la tabla entra sin desplazarse (Acción completa)');
    await p.screenshot({ path: `${OUT}/qa072-gerente.png`, fullPage: true });

    // ===== Filtros (H4) =====
    await tabla(p).getByRole('button', { name: /^Día/ }).click();
    await p.getByLabel('Domingo').check();
    await p.waitForTimeout(800);
    ok(p.url().includes('turno_dia'), 'H4.4 filtro Día en la URL');
    ok((await fila(p, TODAY).count()) === 0 && (await fila(p, SUN).count()) === 1, 'H4.2 Día=Domingo oculta el lunes');
    await p.keyboard.press('Escape');
    await p.goto(B + '/equipo'); await p.waitForTimeout(1500);
    await tabla(p).getByRole('button', { name: /^Encargada/ }).click();
    await p.getByLabel('Sin asignar').check();
    await p.waitForTimeout(800);
    ok((await fila(p, SUN).count()) === 0 && (await fila(p, TODAY).count()) === 0, 'H4.3 «Sin asignar» deja solo vacías');
    await p.getByLabel('Sin asignar').uncheck();
    await p.getByLabel('Encargada contiene').fill('KATSUKO');
    await p.waitForTimeout(800);
    ok((await tabla(p).locator('tbody tr').count()) === 1, 'H4.3 buscador sin mayúsculas: 1 fila');
    ok(p.url().includes('turno_q'), 'H4.4 buscador en la URL');
    await p.keyboard.press('Escape');
    const limpiar = p.getByRole('button', { name: /Limpiar todo/ });
    ok((await limpiar.count()) >= 1, 'H4.4 línea «Filtros: … · Limpiar todo»');
    if (await limpiar.count()) await limpiar.first().click();
    await p.waitForTimeout(800);
    await tabla(p).getByRole('button', { name: /^Fecha/ }).click();
    await p.getByText('Más reciente primero').click();
    await p.waitForTimeout(800);
    const fechas = await tabla(p).locator('tbody th').allInnerTexts();
    ok(fechas[fechas.length - 1] === lbl(TODAY), 'H4.1 orden descendente: hoy al final');
    await p.goto(B + '/equipo'); await p.waitForTimeout(1500);

    // Quitar (H1.5)
    await fila(p, SUN).getByRole('button', { name: 'Quitar' }).click();
    ok((await dialogo(p).innerText()).includes(`¿Quitar el turno del ${lbl(SUN)}?`), 'H1.5 confirma antes de quitar');
    await dialogo(p).getByRole('button', { name: 'Quitar' }).click();
    await p.waitForTimeout(1500);
    ok((await fila(p, SUN).innerText()).includes('Sin asignar'), 'H1.5 queda «Sin asignar»');
    ok(Number(sql("select count(*) from public.audit_log where table_name='duty_shifts'")) >= 4, 'D8 historial en audit_log');

    // Anteriores (H1.8)
    sql(`insert into public.duty_shifts (work_date, profile_id, created_by) values ('${TODAY}'::date - 7, '00000000-0000-4000-8000-0000000072b1', '00000000-0000-4000-8000-000000000002')`);
    await ir(p, '/equipo');
    await p.getByRole('button', { name: 'Ver anteriores' }).click();
    await p.waitForTimeout(800);
    const ant = p.getByRole('table', { name: 'Turnos anteriores' });
    ok((await ant.innerText()).includes('Katsuko QA'), 'H1.8 «Ver anteriores» muestra el pasado');
    ok((await ant.getByRole('button', { name: /Asignar|Cambiar|Quitar/ }).count()) === 0, 'D8 lo pasado sin botones');
    await ctx.close();

    // 360 px
    ({ ctx, p } = await entrar(browser, 'gerente', { viewport: { width: 360, height: 780 } }));
    await ir(p, '/equipo');
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= 362, `360 px sin desborde de la página (${sw})`);
    await p.screenshot({ path: `${OUT}/qa072-360.png`, fullPage: true });
    await ctx.close();

    // ===== La encargada de turno (H2) =====
    ({ ctx, p } = await entrar(browser, 'jefe.ventas', { viewport: { width: 1440, height: 900 } }));
    await ir(p, '/equipo');
    ok(/Estás de turno hoy: ves todas las sucursales/.test(await banner(p).innerText().catch(() => '')), 'H3.1 franja propia');
    ok(await p.getByTestId('duty-section').isVisible(), 'D11 la nacional ve el calendario');
    ok((await p.getByTestId('duty-section').getByRole('button', { name: /Asignar|Cambiar|Quitar|Otra fecha/ }).count()) === 0,
      'H1.6 la nacional lo ve sin botones');
    ok(await ofreceCobija(p), 'H2.1 de turno, Planificación ofrece Cobija');
    await p.screenshot({ path: `${OUT}/qa072-jefa.png`, fullPage: true });
    // Pasa el día: el turno queda en ayer.
    sql(`update public.duty_shifts set work_date = '${TODAY}'::date - 1 where work_date = '${TODAY}'`);
    await ctx.close();
    ({ ctx, p } = await entrar(browser, 'jefe.ventas', { viewport: { width: 1440, height: 900 } }));
    await ir(p, '/equipo');
    ok((await banner(p).count()) === 0, 'H2.2 al otro día no hay franja');
    ok(!(await ofreceCobija(p)), 'H2.2 al otro día vuelve a sus sucursales (sin Cobija)');
    await ctx.close();

    // ===== Encargada de sucursal (D11, H3) =====
    sql(`update public.duty_shifts set work_date = '${TODAY}' where work_date = '${TODAY}'::date - 1`);
    ({ ctx, p } = await entrar(browser, 'enc.verdolago', { viewport: { width: 1440, height: 900 } }));
    await ir(p, '/equipo');
    ok(/Turno de hoy: Jefe de Ventas Prueba/.test(await banner(p).innerText().catch(() => '')), 'H3.1 la encargada ve la franja');
    ok((await p.getByTestId('duty-section').count()) === 0, 'D11 la encargada no ve el calendario');
    await ctx.close();
  } catch (e) {
    ok(false, 'excepción: ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log(res.join('\n'));
    console.log(`\n${res.filter((r) => r.startsWith('OK')).length}/${res.length}`);
  }
})();
