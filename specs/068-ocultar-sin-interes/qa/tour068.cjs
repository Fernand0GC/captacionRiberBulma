// Recorrido guiado de la spec 068 (ocultar los «Sin interés»). App del worktree en :5186, encargado Verdolago.
// Siembra 3 clientes «QA068» de hoy asignados a la auxiliar (2 Sin interés, 1 activo). NO los borra al final:
// se borran con permiso del usuario (bloque `clean` de qa-navegador.mjs).
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('node:child_process');

const B = 'http://localhost:5186';
const PAUSA = Number(process.env.PAUSA ?? 9000);
const AUX = '00000000-0000-4000-8000-000000000004';
const sql = (q) => execSync('docker exec -i supabase_db_riber-captacion psql -U postgres -At -v ON_ERROR_STOP=1', { input: q }).toString();

function sembrar() {
  sql(`set session_replication_role = replica;
delete from public.followups where prospect_id in (select id from public.prospects where full_name like 'QA068 %');
delete from public.assignment_events where prospect_id in (select id from public.prospects where full_name like 'QA068 %');
delete from public.assigned_hidden where prospect_id in (select id from public.prospects where full_name like 'QA068 %');
delete from public.prospects where full_name like 'QA068 %';
set session_replication_role = origin;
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
 ('01900000-0000-7000-8000-00000068f003', '01900000-0000-7000-8000-00000068e003', now() - interval '30 minutes', 'looking_product', 'call', true, '${AUX}');`);
}

async function entrar(p) {
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill('enc.verdolago');
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await p.waitForTimeout(2500);
}

const dlg = (p) => p.getByRole('dialog');
const ASIGNADOS = `/gestion?ver=actividad&persona=${AUX}&metrica=assigned`;
const PASOS = [
  { ruta: '/gestion?ver=seguimiento&q=QA068', loc: (p) => p.getByRole('tab', { name: /^Todos/ }),
    titulo: 'Seguimientos · «Todos»',
    texto: 'Sembré 3 clientes de prueba «QA068»: 2 cerrados como Sin interés y 1 activo. En «Todos» ahora sale solo el activo: el número de la pestaña ya no suma a los Sin interés.' },
  { loc: (p) => p.getByTestId('all-tab-note'),
    titulo: 'La nota «sin contar Sin interés»',
    texto: 'Aparece solo en «Todos», para que nadie piense que se perdieron clientes. Se ocultan apenas se cierran, sin esperar a fin de mes.' },
  { ruta: '/gestion?ver=seguimiento&q=QA068&estado=sin_interes', loc: (p) => p.getByRole('tab', { name: /^Sin interés/ }),
    titulo: 'La pestaña «Sin interés» sigue igual',
    texto: 'Nada se borró: aquí están los 2, con su motivo (No le interesa / Rechazado). Sirve para revisar por qué se pierden clientes.' },
  { ruta: ASIGNADOS,
    antes: async (p) => { await dlg(p).getByPlaceholder(/Buscar/).first().fill('QA068'); await p.waitForTimeout(600); },
    loc: (p) => dlg(p).getByRole('list', { name: 'Clientes asignados' }),
    titulo: 'Actividad · Clientes asignados',
    texto: 'Antes había que pulsar «Ocultar» uno por uno. Ahora los Sin interés se ocultan solos: en la lista de la auxiliar queda solo el cliente que todavía se puede trabajar.' },
  { loc: (p) => dlg(p).getByRole('switch', { name: 'Ver ocultos' }).locator('xpath=ancestor::label'),
    titulo: '«Ver ocultos» · 2 ocultos',
    texto: 'Los Sin interés cuentan como ocultos. Prendiendo este interruptor se pueden ver cuando haga falta.' },
  { antes: async (p) => { await dlg(p).getByRole('switch', { name: 'Ver ocultos' }).click(); await p.waitForTimeout(800); },
    loc: (p) => dlg(p).locator('li').filter({ hasText: 'QA068 No Interesa' }),
    titulo: 'Etiqueta «Sin interés», sin botón «Mostrar»',
    texto: 'Se ocultan por su estado, no a mano: por eso no tienen «Mostrar». Si la auxiliar lo vuelve a llamar y el cliente se reabre, vuelve a aparecer solo.' },
  { loc: (p) => dlg(p).getByText(/^Sin interés\s*2$/).first(),
    titulo: 'Los números no cambian',
    texto: '«A qué proceso pasaron» sigue contando 2 Sin interés. Ocultar es solo de la vista: Actividad, embudo y rendimiento dan lo mismo que antes.' },
];

async function paso(p, loc, n, total, titulo, texto) {
  await loc.scrollIntoViewIfNeeded();
  await p.waitForTimeout(400);
  const r = await loc.boundingBox();
  await p.evaluate(({ r, n, total, titulo, texto }) => {
    document.getElementById('tour-guiado')?.remove();
    const w = document.createElement('div');
    w.id = 'tour-guiado';
    const pad = 8;
    const foco = `position:fixed;left:${r.x - pad}px;top:${r.y - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;
      border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.62);outline:3px solid #e0b84a;z-index:99998;pointer-events:none`;
    const abajo = r.y + r.height + 230 < window.innerHeight;
    const top = abajo ? r.y + r.height + pad + 14 : Math.max(12, r.y - pad - 14 - 190);
    const left = Math.min(Math.max(12, r.x), window.innerWidth - 372);
    const cartel = `position:fixed;left:${left}px;top:${top}px;width:340px;background:#fff;color:#1a1a1a;border-radius:14px;
      padding:16px 18px;font:15px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);z-index:99999`;
    w.innerHTML = `<div style="${foco}"></div><div style="${cartel}">
      <div style="font-size:12px;color:#a07d1c;font-weight:700;margin-bottom:4px">PASO ${n} DE ${total}</div>
      <div style="font-weight:700;font-size:17px;margin-bottom:6px">${titulo}</div><div>${texto}</div></div>`;
    document.body.appendChild(w);
  }, { r, n, total, titulo, texto });
  await p.waitForTimeout(PAUSA);
}

(async () => {
  sembrar();
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.HEADLESS === '1',
  });
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  try {
    await entrar(p);
    for (const [i, s] of PASOS.entries()) {
      await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
      if (s.ruta) {
        await p.goto(B + s.ruta);
        await p.waitForLoadState('networkidle');
        await p.waitForTimeout(2000);
      }
      if (s.antes) await s.antes(p);
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
