// QA spec 073 · freelancers como personas. Un ok() por criterio.
// Datos propios con prefijo QA073 (se borran con qa073-limpiar.sql).
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');

const B = 'http://localhost:5181';
const OUT = '/private/tmp/claude-502/s/598555433422/scratchpad';
const res = [];
const ok = (c, n) => res.push(`${c ? 'OK   ' : 'FALLA'} ${n}`);
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -F'|' -v ON_ERROR_STOP=1`, { input: q }).toString().trim();

const tag = String(Date.now()).slice(-5);
const CI_UNO = '73' + tag;          // persona en Verdolago y Trinidad, alta sin revisar
const CI_BLOQ = '74' + tag;         // persona bloqueada
const CI_NUEVO = '75' + tag;        // la escribe la auxiliar en el registro
const CI_LEGADO = '76' + tag;       // completa el «Falta CI»

sql(`
with f as (insert into public.freelancers (full_name, ci, ci_key) values ('QA073 PERSONA ${tag}', '${CI_UNO}', '${CI_UNO}') returning id)
insert into public.referrers (branch_id, name, kind, source, freelancer_id)
select b, 'QA073 PERSONA ${tag}', 'freelance', 'capture', f.id from f, unnest(array[5, 7]::smallint[]) b;
with f as (insert into public.freelancers (full_name, ci, ci_key, blocked_at, block_reason) values ('QA073 BLOQ ${tag}', '${CI_BLOQ}', '${CI_BLOQ}', now(), 'fraud') returning id)
insert into public.referrers (branch_id, name, kind, source, freelancer_id, active, deactivation_reason)
select 7, 'QA073 BLOQ ${tag}', 'freelance', 'manager', f.id, false, 'blocked' from f;
insert into public.referrers (branch_id, name, kind, source) values (5, 'QA073 LEGADO ${tag}', 'freelance', 'manager');
`);
const person = () => sql(`select id from public.freelancers where ci_key = '${CI_UNO}'`);
const refAt = (b) => sql(`select active::text || '/' || coalesce(deactivation_reason, '-') from public.referrers where freelancer_id = ${person()} and branch_id = ${b}`);

async function entrar(browser, usuario, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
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
const abiertos = (p) => p.locator('dialog[open]').count();

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.VISIBLE !== '1',
    slowMo: process.env.VISIBLE === '1' ? 500 : 0,
  });
  try {
    // ---- Sistemas -------------------------------------------------------------------------------------------
    let { ctx, p } = await entrar(browser, 'admin');
    await ir(p, '/referidos?seccion=freelancers');
    ok(await p.getByRole('tab', { name: 'Freelancers' }).count() === 1, 'H3.1 Sistemas ve la pestaña «Freelancers»');
    const heads = await p.locator('thead th').allInnerTexts();
    ok(['Nombre', 'CI', 'Celular', 'Sucursales', 'Estado', 'Alta nueva', 'Ingreso'].every((h) => heads.some((x) => x.includes(h))),
      'H3.1 columnas Nombre, CI, Celular, Sucursales, Estado, Alta nueva, Ingreso');
    ok(await p.locator('thead button, thead [aria-haspopup]').count() >= 7, 'H3.2 cada columna tiene embudo');
    await p.getByRole('button', { name: /^Altas nuevas sin revisar \(\d+\)/ }).click();
    await p.waitForTimeout(800);
    const fila = p.locator('tbody tr', { hasText: `QA073 PERSONA ${tag}` });
    ok(await fila.count() === 1, 'H3.2 atajo «Altas nuevas sin revisar» muestra la alta QA');
    ok(await p.locator('tbody tr', { hasText: `QA073 LEGADO ${tag}` }).count() === 0, 'H3.2 el atajo filtra (el «Falta CI» no sale)');
    ok((await fila.innerText()).includes(CI_UNO), 'H3.1 Sistemas ve el CI');
    await p.screenshot({ path: `${OUT}/qa073-tabla.png`, fullPage: true });

    // Ficha
    await fila.click();
    await p.waitForTimeout(1200);
    const d = p.locator('dialog[open]').last();
    ok(await d.getByRole('button', { name: 'Guardar ficha' }).count() === 1, 'H4.1 la ficha abre con «Guardar ficha»');
    ok(await d.getByText('Historial').count() >= 1 && await d.getByText('Sucursales').count() >= 1, 'H4.1 ficha con Sucursales e Historial');
    await p.screenshot({ path: `${OUT}/qa073-ficha.png`, fullPage: true });

    // Baja en Verdolago
    const filaSuc = (n) => d.locator('li, tr, div', { hasText: n }).filter({ has: p.getByRole('button') }).last();
    await filaSuc('VERDOLAGO').getByRole('button', { name: 'Dar de baja' }).click();
    await p.waitForTimeout(600);
    ok(await abiertos(p) === 1, 'H4.4 la baja es un paso dentro del mismo diálogo (sin modal encima)');
    await d.getByRole('combobox').first().selectOption({ label: 'Renunció' });
    await d.getByRole('button', { name: 'Confirmar' }).click();
    await p.waitForTimeout(1800);
    ok(refAt(5) === 'false/quit', 'H4.4 baja en Verdolago guardada con motivo «quit»');
    ok(refAt(7).startsWith('true'), 'H4.4 sigue activo en Trinidad');

    // Reactivar
    await filaSuc('VERDOLAGO').getByRole('button', { name: 'Reactivar' }).click();
    await p.waitForTimeout(1800);
    ok(refAt(5) === 'true/-', 'H4.5 reactivar en Verdolago');

    // Revisar alta
    const rev = d.getByRole('button', { name: 'Marcar como revisada' }).first();
    if (await rev.count()) { await rev.click(); await p.waitForTimeout(1500); }
    ok(sql(`select count(*) from public.referrers where freelancer_id = ${person()} and branch_id in (5, 7) and reviewed_at is not null`) >= '1',
      'H4.8 «Marcar como revisada» guarda');

    // Sumar a Rurre
    await d.getByRole('button', { name: /Sumar a una sucursal/ }).click();
    await p.waitForTimeout(600);
    await d.getByRole('combobox').first().selectOption({ label: 'RURRE' });
    await d.getByRole('button', { name: 'Confirmar' }).click();
    await p.waitForTimeout(1800);
    ok(refAt(1) === 'true/-', 'H4.3 sumado a Rurre');

    // Bloquear: sin motivo no confirma; con Fraude sí
    await d.getByRole('button', { name: 'Bloquear' }).click();
    await p.waitForTimeout(600);
    const conf = d.getByRole('button', { name: 'Confirmar' });
    if (await conf.isEnabled()) { await conf.click(); await p.waitForTimeout(800); }
    ok(sql(`select blocked_at is null from public.freelancers where id = ${person()}`) === 't', 'H4.6 sin motivo no bloquea');
    ok(await d.getByText('Elige el motivo.').count() >= 1 || !(await conf.isEnabled()), 'H4.6 avisa que falta el motivo');
    await d.getByRole('combobox').first().selectOption({ label: 'Fraude' });
    await d.getByRole('button', { name: 'Confirmar' }).click();
    await p.waitForTimeout(1800);
    ok(sql(`select (blocked_at is not null)::text || '/' || block_reason from public.freelancers where id = ${person()}`) === 'true/fraud',
      'H4.6 bloqueo con motivo');
    ok(sql(`select count(*) from public.referrers where freelancer_id = ${person()} and active`) === '0', 'H4.6 sin sucursales activas');

    // Desbloquear con nota
    await d.getByRole('button', { name: 'Desbloquear' }).click();
    await p.waitForTimeout(600);
    const nota = d.getByLabel('Nota');
    if (await nota.count()) await nota.fill('QA aclarado');
    await d.getByRole('button', { name: 'Confirmar' }).click();
    await p.waitForTimeout(1800);
    ok(sql(`select blocked_at is null from public.freelancers where id = ${person()}`) === 't', 'H4.6 desbloqueo');
    ok(sql(`select count(*) from public.freelancer_events where freelancer_id = ${person()}`) >= '5', 'RF-003 historial con cada acción');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(800);

    // «Falta CI»
    await ir(p, '/referidos?seccion=freelancers');
    await p.getByRole('button', { name: /^Falta CI \(\d+\)/ }).click();
    await p.waitForTimeout(800);
    const leg = p.locator('tbody tr', { hasText: `QA073 LEGADO ${tag}` });
    ok(await leg.count() === 1, 'H3.2 atajo «Falta CI» muestra el legado');
    await leg.click();
    await p.waitForTimeout(1000);
    const d2 = p.locator('dialog[open]').last();
    await d2.getByLabel(/^CI\b/).fill(CI_LEGADO);
    await d2.getByRole('button', { name: 'Completar CI' }).click();
    await p.waitForTimeout(2000);
    ok(sql(`select count(*) from public.referrers r join public.freelancers f on f.id = r.freelancer_id
      where r.name = 'QA073 LEGADO ${tag}' and f.ci_key = '${CI_LEGADO}'`) === '1', 'H4.7 completar CI enlaza la fila');
    await p.keyboard.press('Escape');

    // 360 px
    await p.setViewportSize({ width: 360, height: 800 });
    await ir(p, '/referidos?seccion=freelancers');
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, 'RF-011 360 px: la página no desborda');
    await p.screenshot({ path: `${OUT}/qa073-celular.png`, fullPage: true });
    await ctx.close();

    // ---- Jefe de ventas ------------------------------------------------------------------------------------
    ({ ctx, p } = await entrar(browser, 'jefe.ventas'));
    await ir(p, '/referidos?seccion=freelancers&sucursal=5');
    ok(await p.getByRole('tab', { name: 'Freelancers' }).count() === 0, 'H3.3 el jefe no ve la pestaña «Freelancers»');
    await ir(p, '/referidos?seccion=referidores&sucursal=5');
    // Cada fila Freelance (select de tipo = freelance): sube hasta el contenedor de la fila y revisa sus acciones.
    const filasFree = await p.evaluate(() => [...document.querySelectorAll('select')]
      .filter((s) => s.value === 'freelance' && !s.closest('form'))
      .map((s) => {
        let el = s;
        while (el && !/Lo gestiona Sistemas|Unir con/.test(el.innerText || '')) el = el.parentElement;
        const row = el || s;
        const inputs = [...row.querySelectorAll('input:not([type=checkbox]), select')]
          .filter((i) => !/meta/i.test(i.getAttribute('aria-label') || '') && !(i.closest('[data-goal]')));
        return {
          locked: /Lo gestiona Sistemas/.test(row.innerText),
          merge: /Unir con/.test(row.innerText),
          editable: inputs.filter((i) => !i.disabled && !i.readOnly).length,
          total: inputs.length,
        };
      }));
    ok(filasFree.length > 0 && filasFree.every((f) => f.locked), `H5.1 filas Freelance (${filasFree.length}): «Lo gestiona Sistemas»`);
    ok(filasFree.every((f) => !f.merge), 'H5.1 sin «Unir con…» en filas Freelance');
    ok(filasFree.every((f) => f.editable <= 1), 'H5.1 nombre, celular, tipo y orden de solo lectura (solo la meta editable)');
    await p.screenshot({ path: `${OUT}/qa073-jefe.png`, fullPage: true });
    await ctx.close();

    // ---- Auxiliar: registro ------------------------------------------------------------------------------
    ({ ctx, p } = await entrar(browser, 'aux.verdolago', { viewport: { width: 390, height: 844 } }));
    const picker = p.getByRole('dialog', { name: '¿Por qué canal captas hoy?' });
    for (let i = 0; i < 10 && !(await picker.isVisible()); i++) {
      if (!p.url().endsWith('/registrar')) await ir(p, '/registrar');
      await p.getByRole('button', { name: 'Nuevo Registro' }).click().catch(() => {});
      await p.waitForTimeout(1500);
    }
    await picker.getByRole('button', { name: 'Freelance o personal', exact: true }).click();
    await picker.getByRole('textbox', { name: /^Descripción/ }).fill('QA073');
    await picker.getByRole('button', { name: 'Listo' }).click();
    await p.waitForTimeout(1500);
    await p.getByLabel(/Nombre completo/).first().fill(`QA073 Cliente ${tag}`);
    await p.getByLabel(/^Celular/).first().fill('7' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0'));
    await p.getByRole('button', { name: /^Ver todas \(\d+ en / }).click();
    const panel = p.getByRole('dialog', { name: '¿Quién trajo al cliente?' });
    await panel.getByRole('button', { name: 'Agregar nueva persona' }).click();
    const step2 = p.getByRole('dialog', { name: 'Nueva persona' });
    await step2.getByRole('group', { name: /Tipo/ }).getByRole('radio', { name: /^Freelance/ }).check();
    ok(await step2.getByLabel(/^CI\b/).count() === 1, 'H1.1 con tipo Freelance aparece el campo CI');

    // Bloqueado: no deja agregar
    await step2.getByLabel(/Nombre completo/).fill(`QA073 Bloq ${tag}`);
    await step2.getByLabel(/^CI\b/).fill(CI_BLOQ);
    await step2.getByLabel(/^CI\b/).blur();
    await p.waitForTimeout(1800);
    ok(await step2.getByText('Este freelancer está bloqueado. Habla con Sistemas.').count() === 1, 'H1.5 aviso de bloqueado');
    const add = step2.getByRole('button', { name: 'Agregar y elegir' });
    ok(!(await add.isEnabled()) || (await add.click().then(() => p.waitForTimeout(800)).then(() => abiertos(p))) === 1,
      'H1.5 bloqueado: no se puede elegir');
    await p.screenshot({ path: `${OUT}/qa073-bloqueado.png`, fullPage: true });

    // Vacío: pide CI
    await step2.getByLabel(/Nombre completo/).fill(`QA073 Nuevo ${tag}`);
    await step2.getByLabel(/^CI\b/).fill('');
    if (await add.isEnabled()) await add.click();
    await p.waitForTimeout(600);
    ok(await step2.getByText('Escribe el CI del freelancer.').count() === 1, 'H1.1 sin CI: «Escribe el CI del freelancer.»');

    // Nuevo: guarda la venta y crea la persona
    await step2.getByLabel(/^CI\b/).fill(CI_NUEVO);
    await step2.getByLabel(/^CI\b/).blur();
    await p.waitForTimeout(1500);
    await add.click();
    await p.waitForTimeout(800);
    ok(await abiertos(p) === 0, 'H1.2 elegido el freelancer nuevo');
    await p.getByRole('tab', { name: 'Celulares' }).click();
    await p.waitForTimeout(500);
    const prod = p.getByTestId('product-choice').first();
    if (await prod.count()) await prod.click().catch(() => {});
    await p.getByRole('button', { name: 'Guardar venta' }).click();
    await p.waitForTimeout(6000);
    ok(sql(`select count(*) from public.prospects pr join public.referrers r on r.id = pr.referrer_id
      join public.freelancers f on f.id = r.freelancer_id where f.ci_key = '${CI_NUEVO}' and r.branch_id = 5`) === '1',
      'H1.2 la venta queda con la persona nueva (CI guardado)');
    await p.screenshot({ path: `${OUT}/qa073-registro.png`, fullPage: true });
    await ctx.close();
  } catch (e) { res.push('ERROR ' + e.message.split('\n')[0]); }
  if (process.env.VISIBLE === '1') await new Promise((r) => setTimeout(r, 4000));
  await browser.close();
  console.log(res.join('\n'));
})();
