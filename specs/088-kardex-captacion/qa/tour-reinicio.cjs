// Recorrido guiado estilo driver.js para mostrarle al usuario lo que se implementó (pedido del 2026-12-12).
// No toca la app ni agrega dependencias: pinta un foco y un cartel sobre la página con Playwright.
// Correr: node tour-reinicio.cjs (visible). OCULTO=1 FOTOS=<carpeta> PAUSA=300 para probarlo.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = process.env.BASE ?? 'http://localhost:5188';
const PAUSA = Number(process.env.PAUSA ?? 9000); // ms por paso: que alcance para leer el cartel

// Login del proyecto. Captación: getByLabel('Usuario') / getByLabel('Contraseña'), clave Captacion.2026.
// Seguimiento: input[name=ci] / input[name=clave]. Ver RB-union/USUARIOS-LOCALES.md.
async function entrar(p, user = 'gerente') {
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill(user);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

// Necesita qa/datos-demo-kardex.sql. Va en orden: llena, cierra y reabre el kárdex de Trinidad (datos inventados).
const seccion = (p, t) => p.locator('section').filter({ hasText: t }).first()
const campo = (p, l) => p.locator('fieldset').getByLabel(l, { exact: true })
const cambiar = async (p, user) => { await p.context().clearCookies(); await p.evaluate(() => localStorage.clear()); await entrar(p, user) }
const abrir = async (p, q = '') => { await p.goto(B + '/kardex' + q); await p.getByText('Celulares nuevos ·').waitFor() }
const boton = (p, n) => p.getByRole('button', { name: n, exact: true })
const PASOS = [
  { antes: async (p) => { await abrir(p); await boton(p, 'TECNO SPARK 40 4-128').click(); await campo(p, 'Vendidos').fill('1'); await boton(p, 'HONOR X7 8-256').click(); await campo(p, 'Vendidos').fill('2'); await p.waitForTimeout(1900) },
    loc: (p) => boton(p, 'Empezar de nuevo'), titulo: 'Botón nuevo: Empezar de nuevo', texto: 'Simulamos ventas cargadas en el día equivocado. El botón aparece solo si hay algo que borrar y el kárdex está abierto.' },
  { antes: (p) => boton(p, 'Empezar de nuevo').click(), loc: (p) => p.getByRole('dialog'), titulo: 'Primero te dice qué borra', texto: 'Muestra el día, las cantidades y de qué cierre salen los iniciales. Si cancelas, no cambia nada.' },
  { antes: async (p) => { await boton(p, 'Borrar y empezar de nuevo').click(); await p.waitForTimeout(1900) }, loc: (p) => boton(p, 'Deshacer').locator('..'), titulo: 'Si te equivocaste, Deshacer', texto: 'Devuelve los equipos como estaban. Se va cuando cambias otro equipo, cierras o recargas.' },
  { loc: (p) => boton(p, 'Imprimir'), titulo: 'Imprimir', texto: 'Abre la impresión del navegador. También puedes guardarlo como PDF.' },
  { antes: (p) => p.addStyleTag({ content: '.kardex-print{display:block!important;position:fixed;inset:20px 280px;overflow:hidden;background:white;padding:24px;z-index:99990;font-size:12px}.kardex-print table{width:100%;margin-top:8px}.kardex-print :is(th,td){border:1px solid #000;padding:2px 4px;text-align:right}.kardex-print :is(th,td):first-child{text-align:left}' }),
    loc: (p) => p.locator('.kardex-print header'), titulo: 'Así es la hoja', texto: 'Lleva todos los equipos, aunque tengas un filtro puesto, con las salidas separadas y el total por sección. Si no está cerrado, dice BORRADOR.' },
];

async function paso(p, loc, n, total, titulo, texto) {
  await loc.waitFor();
  await loc.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await p.waitForTimeout(400);
  const r = await loc.boundingBox();
  await p.evaluate(({ r, n, total, titulo, texto }) => {
    document.getElementById('tour-guiado')?.remove();
    const w = document.createElement('div');
    w.id = 'tour-guiado';
    const pad = 8;
    const foco = `position:fixed;left:${r.x - pad}px;top:${r.y - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;
      border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.62);outline:3px solid #e0b84a;z-index:99998;pointer-events:none`;
    const lado = r.height > 400 && r.x + r.width + 380 < window.innerWidth;
    const abajo = r.y + r.height + 230 < window.innerHeight;
    const top = lado ? r.y : abajo ? r.y + r.height + pad + 14 : Math.max(12, r.y - pad - 14 - 190);
    const left = lado ? r.x + r.width + 24 : Math.min(Math.max(12, r.x), window.innerWidth - 372);
    const cartel = `position:fixed;left:${left}px;top:${top}px;width:340px;background:#fff;color:#1a1a1a;border-radius:14px;
      padding:16px 18px;font:15px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);z-index:99999`;
    w.innerHTML = `<div style="${foco}"></div><div style="${cartel}">
      <div style="font-size:12px;color:#a07d1c;font-weight:700;margin-bottom:4px">PASO ${n} DE ${total}</div>
      <div style="font-weight:700;font-size:17px;margin-bottom:6px">${titulo}</div><div>${texto}</div></div>`;
    (Array.from(document.querySelectorAll('dialog[open]')).pop() ?? document.body).appendChild(w);
  }, { r, n, total, titulo, texto });
  await p.waitForTimeout(PAUSA);
  if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/tour-${n}.png` });
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.OCULTO === '1',
  });
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  try {
    await entrar(p, 'enc.trinidad');
    for (const [i, s] of PASOS.entries()) {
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
      if (s.antes) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await s.antes(p);
        await p.waitForTimeout(700);
      }
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]); process.exitCode = 1;
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
