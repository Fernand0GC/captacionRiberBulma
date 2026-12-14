// Recorrido guiado · spec 072 turno de encargada. Correr como .cjs: node tour072.cjs (siempre visible).
// Datos locales que prepara: turno de HOY para «Jefe de Ventas Prueba» y del próximo domingo para «Katsuko QA».
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('child_process');

const B = 'http://localhost:5182';
const PAUSA = 9000;
const sql = (q) => execSync(`docker exec -i supabase_db_riber-captacion psql -U postgres -At -c "${q}"`).toString().trim();

async function entrar(p, usuario) {
  await p.context().clearCookies();
  await p.goto(B + '/');
  await p.evaluate(() => localStorage.clear());
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

const PASOS = [
  { usuario: 'gerente', ruta: '/equipo', loc: (p) => p.getByTestId('duty-section'),
    titulo: 'Turnos de encargada', texto: 'Nueva sección al final de «Mi equipo». Gerencia y Sistemas eligen qué gerente nacional queda a cargo de todas las sucursales cada domingo.' },
  { loc: (p) => p.getByRole('table', { name: 'Turnos de encargada' }).locator('tbody tr').nth(1),
    titulo: 'Un domingo con encargada', texto: 'Se elige a la nacional y se pulsa «Asignar». Si ya había otra, pregunta «¿Reemplazar por…?». «Quitar» lo deja «Sin asignar». Los días pasados ya no se pueden cambiar.' },
  { loc: (p) => p.getByRole('button', { name: '+ Otra fecha' }),
    titulo: 'Feriados', texto: 'Con «+ Otra fecha» se asigna cualquier día, por ejemplo un feriado. Igual dura todo ese día, de 00:00 a 23:59.' },
  { loc: (p) => p.getByRole('table', { name: 'Turnos de encargada' }).locator('thead th').nth(2),
    titulo: 'Filtros', texto: 'Cada título filtra: Fecha ordena, Día separa domingos de otros días, Encargada busca por nombre o muestra solo los «Sin asignar».' },
  { loc: (p) => p.getByTestId('duty-banner'),
    titulo: 'Franja «Turno de hoy»', texto: 'Todos los que entran a la app ven quién está de turno hoy. El rótulo «Gerente:» de cada sucursal no cambia.' },
  { usuario: 'jefe.ventas', ruta: '/planificacion', loc: (p) => p.getByTestId('duty-banner'),
    titulo: 'La encargada de turno', texto: 'Ella ve «Estás de turno hoy». Sigue siendo gerente nacional: no cambió su rol ni sus sucursales asignadas.' },
  { loc: (p) => p.locator('select', { hasText: 'COBIJA' }).first(),
    titulo: 'Ve todas las sucursales', texto: 'Hoy puede elegir cualquiera de las 12, incluida Cobija, que no es suya. Mañana vuelve sola a ver solo las suyas, sin que nadie toque nada.' },
  { ruta: '/equipo', loc: (p) => p.getByTestId('duty-section'),
    titulo: 'Solo lectura para las nacionales', texto: 'Las nacionales ven el calendario para saber cuándo les toca, pero no pueden cambiarlo.' },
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
    const h = Math.min(r.height, window.innerHeight - 260);
    const foco = `position:fixed;left:${r.x - pad}px;top:${r.y - pad}px;width:${r.width + pad * 2}px;height:${h + pad * 2}px;
      border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.62);outline:3px solid #e0b84a;z-index:99998;pointer-events:none`;
    const abajo = r.y + h + 230 < window.innerHeight;
    const top = abajo ? r.y + h + pad + 14 : Math.max(12, r.y - pad - 14 - 190);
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
  sql('delete from public.duty_shifts');
  sql("insert into public.duty_shifts (work_date, profile_id, created_by) values ((now() at time zone 'America/La_Paz')::date, '00000000-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000002'), ((select d from generate_series((now() at time zone 'America/La_Paz')::date + 1, (now() at time zone 'America/La_Paz')::date + 7, '1 day') d where extract(dow from d) = 0), '00000000-0000-4000-8000-0000000072b1', '00000000-0000-4000-8000-000000000002')");
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false,
  });
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  try {
    for (const [i, s] of PASOS.entries()) {
      if (s.usuario) await entrar(p, s.usuario);
      if (s.ruta) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await p.goto(B + s.ruta);
        await p.waitForLoadState('networkidle');
        await p.waitForTimeout(2000);
      }
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
