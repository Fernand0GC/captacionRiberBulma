// Recorrido guiado · spec 081 (menú lateral con grupos). Uso: node specs/081-menu-lateral/qa/tour081.cjs (app en :5181, Chrome visible).
// Cuentas de la copia local: maya (Gerente) y enc.verdolago (Encargada), clave Captacion.2026. Solo mira: no cambia datos.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = process.env.BASE || 'http://localhost:5181';
const PAUSA = process.env.SECO ? 300 : 9000;
const ALTO = 768;

async function entrar(p, usuario) {
  await p.goto(B + '/login');
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  await p.waitForTimeout(2000);
}

const menu = (p) => p.locator('aside').getByRole('navigation', { name: 'Secciones' });
const grupo = (p, nombre) => menu(p).getByRole('group', { name: nombre });
const girarRueda = async (p, veces) => {
  const r = await menu(p).boundingBox();
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  for (let i = 0; i < veces; i++) { await p.mouse.wheel(0, 120); await p.waitForTimeout(120); }
};

const PASOS = [
  { como: 'maya', ruta: '/panel', loc: (p) => grupo(p, 'Día a día'),
    titulo: 'El menú ahora va por grupos', texto: 'Arriba, «Día a día»: Panel, Captaciones, Mis contactos y Registrar. Mis contactos y Registrar estaban al final; ahora quedan a mano.' },
  { loc: (p) => grupo(p, 'Planificación'),
    titulo: 'Planificación', texto: 'Todo lo de planificar y medir junto: Planificación, Calendario, Metas y Rendimiento.' },
  { antes: (p) => girarRueda(p, 4), loc: (p) => grupo(p, 'Clientes y equipo'),
    titulo: 'Clientes y equipo', texto: 'Repartir, Mi equipo, Referidos y Verificar compartidas. Fíjate que la lista se movió con la rueda del mouse.' },
  { antes: (p) => girarRueda(p, 10), loc: (p) => grupo(p, 'Administración'),
    titulo: 'Ya no se esconde nada', texto: 'Antes, en una laptop, Permisos y Reglas quedaban fuera de la pantalla. Ahora solo la lista se desplaza y se llega hasta el final.' },
  { loc: (p) => p.locator('aside').getByRole('button', { name: /salir/i }).locator('..').locator('..'),
    titulo: 'Arriba y abajo quedan fijos', texto: 'El logo y la campanita siguen arriba, y tu nombre con «Salir» siempre a la vista abajo, aunque muevas la lista.' },
  { ruta: '/reglas', loc: (p) => p.locator('aside a[aria-current="page"]'),
    titulo: 'La opción abierta siempre a la vista', texto: 'Si entras directo a una pantalla de abajo, como Reglas, el menú se acomoda solo para mostrarla marcada.' },
  { como: 'enc.verdolago', ruta: '/panel', loc: (p) => menu(p),
    titulo: 'Cada uno ve solo lo suyo', texto: 'Una encargada ve las mismas opciones que antes, solo ordenadas. Si no tiene ningún permiso de administración, ese grupo ni aparece.' },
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
        ctx = await browser.newContext({ viewport: { width: 1366, height: ALTO } });
        p = await ctx.newPage();
        await entrar(p, s.como);
      }
      if (s.ruta) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await p.goto(B + s.ruta);
        await p.waitForLoadState('networkidle');
        await p.waitForTimeout(2000);
      }
      if (s.antes) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await s.antes(p);
        await p.waitForTimeout(600);
      }
      if (process.env.SECO) console.log('paso', i + 1, s.titulo);
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } finally {
    await browser.close();
  }
})();
