// Recorrido guiado · spec 079 (permiso «Reglas»). Uso: node specs/079-permiso-reglas/qa/tour079.cjs (app en :5179, Chrome visible).
// Cuentas reales de la copia local: maya (Gerente) y jefe.jessica (Jefe de ventas), clave Captacion.2026.
// Parte con Jessica sin el permiso y al final se lo vuelve a quitar (solo base local).
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');
const { execSync } = require('node:child_process');

const B = process.env.BASE || 'http://localhost:5179';
const PAUSA = process.env.SECO ? 300 : 9000;
const JESSICA = '5432a4cf-543f-4330-9c40-826e027ab882';
const sql = (q) => execSync('docker exec -i supabase_db_riber-captacion psql -U postgres -At', { input: q }).toString().trim();
const sinPermiso = () => sql(`delete from public.profile_permissions where profile_id = '${JESSICA}' and permission = 'rulebook';`);

async function entrar(p, usuario) {
  await p.goto(B + '/login');
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  await p.waitForTimeout(2000);
}

const filaJessica = (p) => p.locator('main li', { has: p.getByText('jefe.jessica') });
const PASOS = [
  { como: 'maya', ruta: '/permisos', loc: (p) => filaJessica(p),
    titulo: 'Los jefes de ventas ahora aparecen en Permisos', texto: 'Solo Gerencia y Sistemas los ven, arriba de la lista, con todas sus sucursales. Antes la pantalla solo mostraba encargadas y supervisores.' },
  { loc: (p) => p.getByRole('switch', { name: /^Reglas: Jessica/ }),
    titulo: 'Casilla «Reglas»', texto: 'Al marcarla, esa persona puede ver, escribir y publicar el reglamento igual que Maya. Se marca y se quita persona por persona, sin programar nada.' },
  { click: (p) => p.getByRole('switch', { name: /^Reglas: Jessica/ }), loc: (p) => filaJessica(p),
    titulo: 'Se la damos a Jessica', texto: 'Queda guardado al instante y en la auditoría figura quién la dio. Jessica la ve la próxima vez que entra o recarga.' },
  { loc: (p) => p.locator('main li', { has: p.getByRole('switch', { name: /^Planificar días pasados/ }) }).first(),
    titulo: 'También para encargadas y supervisores', texto: 'Más adelante se le puede dar «Reglas» a una encargada o a un supervisor. A auxiliares, volanteras y Cobros no se les puede dar.' },
  { como: 'jefe.jessica', loc: (p) => p.getByRole('link', { name: 'Reglas', exact: true }).first(),
    titulo: 'Jessica ya ve «Reglas»', texto: 'Con la casilla marcada, el menú le muestra Reglas. Sin la casilla, ni el menú ni la dirección le abren la pantalla.' },
  { ruta: '/reglas', loc: (p) => p.getByText('Reglamento de Captación').first().locator('..'),
    titulo: 'Trabaja como Gerencia', texto: 'Lee el reglamento vigente y el historial, y con «Escribir reglas» puede editar el borrador y publicarlo con «rige desde». Lo que publica queda a su nombre.' },
  { ruta: '/permisos', loc: (p) => p.locator('main ul').first(),
    titulo: 'Pero no puede repartir «Reglas»', texto: 'En su pantalla Permisos no aparece la casilla «Reglas» ni los otros jefes. Solo Gerencia y Sistemas la dan o la quitan; sus otras casillas siguen igual.' },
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
  sinPermiso();
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: !!process.env.SECO,
  });
  let ctx = null;
  let p = null;
  try {
    for (const [i, s] of PASOS.entries()) {
      if (s.como) {
        if (ctx) await ctx.close();
        ctx = await browser.newContext({ viewport: { width: 1440, height: 860 } });
        p = await ctx.newPage();
        await entrar(p, s.como);
      }
      if (s.ruta) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await p.goto(B + s.ruta);
        await p.waitForLoadState('networkidle');
        await p.waitForTimeout(2000);
      }
      if (s.click) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await s.click(p).click();
        await p.waitForTimeout(1500);
      }
      if (process.env.SECO) console.log('paso', i + 1, s.titulo);
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } finally {
    await browser.close();
    sinPermiso();
  }
})();
