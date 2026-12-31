// Recorrido guiado · spec 089, paso 1. Solo base local, app en 5187. Deja el último día en 14/01/2027.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5187';
const PAUSA = 9000; // ms por paso: que alcance para leer el cartel

// Login del proyecto. Captación: getByLabel('Usuario') / getByLabel('Contraseña'), clave Captacion.2026.
// Seguimiento: input[name=ci] / input[name=clave]. Ver RB-union/USUARIOS-LOCALES.md.
async function entrar(p) {
  await p.goto(B + '/login');
  await p.getByLabel('Usuario').fill('gerente');
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

const { execFileSync } = require('node:child_process');
const poner = (d) => execFileSync('docker', ['exec', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-q', '-c', `update night_source set cutover_day=${d}`]);
const AYER = "(now() at time zone 'America/La_Paz')::date - 1", CORTE = "'2027-01-14'";
const m = (p) => p.getByRole('main');
const PASOS = [
  { antes: CORTE, ruta: '/reporte-noche', loc: (p) => m(p).getByText(/^Último día del sistema actual/),
    titulo: 'Último día del sistema actual', texto: 'Hasta ese día Captación lee ventas y existencias. Hoy dice 14/01/2027, igual que antes. Solo Gerencia ve esta línea.' },
  { click: (p) => m(p).getByRole('button', { name: 'Cambiar' }), loc: (p) => p.getByRole('dialog'),
    titulo: 'Si el cambio se adelanta', texto: 'Cuando sepas la fecha, la pones aquí y guardas. No hace falta programar nada.' },
  { antes: AYER, ruta: '/reporte-noche', loc: (p) => m(p).getByText(/^Falta conectar el sistema nuevo/),
    titulo: 'El aviso', texto: 'Ejemplo: el último día fue ayer. El reporte de hoy avisa hasta qué día hay datos. Las jefas también lo ven.' },
  { loc: (p) => m(p).getByRole('table', { name: 'Ventas del día' }),
    titulo: '«Sin dato», no cero', texto: 'Antes habría mostrado 0 ventas, como si nadie hubiera vendido. Si corriges la fecha, las cifras vuelven.' },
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
    headless: false,
  });
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  try {
    await entrar(p);
    for (const [i, s] of PASOS.entries()) {
      if (s.antes) poner(s.antes);
      if (s.ruta) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await p.goto(B + s.ruta);
        await p.waitForLoadState('networkidle');
        await p.waitForTimeout(2000);
      }
      if (s.click) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await s.click(p).click();
        await p.waitForLoadState('networkidle');
        await p.waitForTimeout(1500);
      }
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
    process.exitCode = 1;
  } finally {
    poner(CORTE);
    await browser.close();
    console.log('recorrido terminado');
  }
})();
