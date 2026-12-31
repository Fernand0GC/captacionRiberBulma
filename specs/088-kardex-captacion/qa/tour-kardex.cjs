// Recorrido guiado estilo driver.js para mostrarle al usuario lo que se implementó (pedido del 2026-12-12).
// No toca la app ni agrega dependencias: pinta un foco y un cartel sobre la página con Playwright.
// Correr: node tour-kardex.cjs (visible). OCULTO=1 FOTOS=<carpeta> PAUSA=300 para probarlo.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5187';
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
const PASOS = [
  { antes: (p) => abrir(p), loc: (p) => p.locator('aside').getByRole('link', { name: 'Kárdex' }), titulo: 'Pantalla nueva: Kárdex',
    texto: 'Entraste como encargada de Trinidad. El supervisor ve lo mismo. Cada uno, solo su sucursal. Los datos de hoy son inventados.' },
  { loc: (p) => p.getByText(/Saldo del/).locator('..'), titulo: 'Ya viene empezado', texto: 'El inicial sale del último kárdex cerrado, se haya llenado en Riber Bulma o aquí. También avisa si otra sucursal te envió equipos.' },
  { loc: (p) => seccion(p, 'Celulares nuevos').locator('button').first(), titulo: 'Lo cargado contra el sistema', texto: 'El sistema dice 3 vendidos y aquí todavía no hay ninguno: faltan 3. Avisa, pero no impide cerrar.' },
  { antes: async (p) => { await p.getByRole('button', { name: 'TECNO SPARK 40 4-128', exact: true }).click(); await campo(p, 'Vendidos').fill('1'); await campo(p, 'De otra sucursal').fill('2') },
    loc: (p) => p.locator('fieldset'), titulo: 'Toca un equipo y anota lo que se movió', texto: 'Vendió 1 y recibió 2. El final se calcula solo. Los equipos que no se movieron no se tocan.' },
  { antes: (p) => p.getByText(/^Guardado/).waitFor(), loc: (p) => p.getByText(/^Guardado/), titulo: 'Se guarda solo', texto: 'No hay botón de guardar. Si se corta internet, conserva lo escrito y reintenta.' },
  { antes: async (p) => { await p.getByRole('button', { name: 'Cerrar kárdex' }).click(); await p.getByText('Antes de cerrar').waitFor() }, loc: (p) => p.getByText('Antes de cerrar').locator('..'),
    titulo: 'No deja cerrar algo incompleto', texto: 'Falta decir de qué sucursal vinieron los 2 equipos. Al tocar el aviso, abre ese equipo.' },
  { antes: async (p) => { await p.getByRole('button', { name: /Elige la sucursal de origen/ }).click(); await p.locator('fieldset label').filter({ hasText: /^Desde/ }).locator('select').selectOption({ label: 'VERDOLAGO' });
      await p.getByRole('button', { name: 'Cerrar kárdex' }).click(); await p.getByText('Las ventas no coinciden').waitFor() },
    loc: (p) => p.getByRole('dialog'), titulo: 'Avisa si las ventas no coinciden', texto: 'Muestra las diferencias y pide confirmar. El sistema se lee cada 30 minutos: una venta recién hecha puede no estar.' },
  { antes: async (p) => { await p.getByRole('dialog').getByRole('button', { name: 'Confirmar cierre' }).click(); await p.getByRole('main').getByText(/^Cerrado ·/).waitFor() }, loc: (p) => p.getByRole('main').getByText(/^Cerrado ·/),
    titulo: 'Cerrado', texto: 'Queda quién lo cerró y a qué hora. La encargada ya no lo puede cambiar.' },
  { antes: async (p) => { await cambiar(p, 'gerente'); await p.goto(B + '/reporte-noche?vista=kardex'); await p.getByRole('table', { name: 'Kárdex por sucursal' }).waitFor() },
    loc: (p) => p.getByRole('table', { name: 'Kárdex por sucursal' }).locator('tbody tr').filter({ hasText: 'TRINIDAD' }), titulo: 'Gerencia lo ve en el Reporte de la noche',
    texto: 'La columna «Llenado en» dice Captación o Riber Bulma. Vale el que esté cerrado; si están los dos, el de Captación.' },
  { antes: async (p) => { await abrir(p, '?sucursal=7'); await p.getByRole('button', { name: 'Reabrir' }).click() }, loc: (p) => p.getByRole('dialog'), titulo: 'Reabrir, solo jefa de ventas y gerencia',
    texto: 'Pide un motivo y queda guardada la copia de lo que estaba cerrado. Después lo corrige la encargada.' },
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
