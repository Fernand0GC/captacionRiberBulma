// Recorrido guiado estilo driver.js para mostrarle al usuario lo que se implementó (pedido del 2026-12-12).
// No toca la app ni agrega dependencias: pinta un foco y un cartel sobre la página con Playwright.
// Correr: node tour-garantia.cjs (visible). OCULTO=1 FOTOS=<carpeta> PAUSA=300 para probarlo.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = process.env.BASE ?? 'http://localhost:5189';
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
const fila = (p, n) => p.locator('#section-phone tbody').filter({ has: boton(p, n) }).locator('tr').first()
const G = 'HONOR X6 4-128', T = 'TECNO SPARK 40 4-128'
const PASOS = [
  { antes: (p) => abrir(p), loc: (p) => p.locator('#section-phone thead'), titulo: 'Garantía y Prestados, aparte', texto: 'Tienen su propia columna después del Final. «Otras salidas» ahora es solo lo enviado a otra sucursal y los ajustes.' },
  { loc: (p) => fila(p, G), titulo: 'Sigue en garantía desde ayer', texto: 'Nadie lo anotó hoy: vino del cierre de ayer. Inicial 1, Garantía 1 y Final 0, porque no está disponible para vender.' },
  { antes: (p) => boton(p, G).click(), loc: (p) => p.locator('fieldset fieldset'), titulo: '«Siguen en la sucursal»', texto: 'Aquí se cambia a mano. «Ayer: 1» recuerda cómo quedó en el último cierre.' },
  { antes: (p) => campo(p, 'Garantía').fill('0'), loc: (p) => fila(p, G), titulo: 'Cuando vuelve, se pone 0', texto: 'El equipo pasa solo al Final. Debajo del 0 queda «ayer 1» para que se note el cambio. Mañana abre sin garantía.' },
  { antes: async (p) => { await boton(p, G).click(); await boton(p, T).click(); await campo(p, 'Prestados').fill('1') }, loc: (p) => fila(p, T), titulo: 'Un préstamo nuevo', texto: 'Prestados 1 y el Final baja 1. «Otras salidas» sigue en 0. Mañana seguirá prestado.' },
  { loc: (p) => p.locator('#section-phone tfoot'), titulo: 'El total también los separa', texto: 'Final es lo disponible. Garantía y Prestados se suman cada uno por su lado, como en la planilla.' },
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
