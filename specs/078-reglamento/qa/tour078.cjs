// Recorrido guiado · spec 078 (Reglamento). Uso: node specs/078-reglamento/qa/tour078.cjs (app en :5178, Chrome visible).
// Antes: cargar los datos DEMO (versión 1 vigente con 4 reglas y borrador 2 con una cambiada y una nueva). Cuenta: maya.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5178';
const PAUSA = process.env.SECO ? 300 : 9000; // ms por paso: que alcance para leer el cartel

// Login del proyecto. Captación: getByLabel('Usuario') / getByLabel('Contraseña'), clave Captacion.2026.
// Seguimiento: input[name=ci] / input[name=clave]. Ver RB-union/USUARIOS-LOCALES.md.
async function entrar(p) {
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill('maya');
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

// Un paso por cosa nueva, en lenguaje del usuario: qué es, qué significan los números, qué cambió respecto de antes.
// ruta (opcional): navega antes del paso. click (opcional): (p) => locator a tocar antes del paso (p. ej. un filtro). loc: función que recibe la página y devuelve el elemento a iluminar.
const PASOS = [
  { loc: (p) => p.getByRole('link', { name: 'Reglas', exact: true }).first(),
    titulo: 'Nuevo menú «Reglas»', texto: 'Solo lo ven Gerencia y Sistemas. Ni la jefa de ventas ni las tiendas lo tienen, y la base se lo rechaza aunque escriban la dirección.' },
  { ruta: '/reglas', loc: (p) => p.getByText(/Versión 1 vigente/).locator('..'),
    titulo: 'El reglamento que rige hoy', texto: '«Versión 1» es el número de publicación; «Desde» es el día en que empezó a regir. Cada vez que Maya publica cambios nace una versión nueva y la anterior queda guardada.' },
  { loc: (p) => p.locator('article, li', { hasText: 'DEMO Comentario en cada llamada efectiva' }).first(),
    titulo: 'Las reglas de la gerencia', texto: 'Las escribe Maya, agrupadas por tema (Captación, Seguimiento, Resultados, Equipo…). Por ahora son el reglamento oficial: el sistema no las hace cumplir solo; más adelante la IA podrá revisarlas.' },
  { loc: (p) => p.getByRole('heading', { name: 'Lo que el sistema ya aplica' }),
    titulo: 'Lo que el sistema ya aplica', texto: 'Las reglas que la app ya hace cumplir hoy: 3 strikes pasan a perdido, reasignar tras 5 días sin contacto, 30 min de margen para el resultado, corte de turno 13:00, etc. Se muestran para leer, no se editan aquí.' },
  { loc: (p) => p.getByPlaceholder('Buscar una regla').locator('../..'),
    titulo: 'Buscar y filtrar', texto: 'Se busca por palabra y se filtra por tema o por origen (Gerencia o Sistema). El número entre paréntesis dice cuántas reglas hay en total.' },
  { click: (p) => p.getByRole('button', { name: /Versiones/ }), loc: (p) => p.getByRole('button', { name: /Versiones/ }).locator('..'),
    titulo: 'Historial de versiones', texto: 'Cada versión publicada: desde cuándo rige, quién la publicó y cuántas reglas tiene. Al abrir una se ve qué regía en esa fecha, sin poder editarla.' },
  { ruta: '/reglas/editar', loc: (p) => p.getByText('Borrador · Versión 2'),
    titulo: 'El borrador', texto: 'Al tocar «Editar reglas» se trabaja sobre una copia de la vigente. Nada de esto se ve como oficial hasta publicarlo, y hay un solo borrador compartido entre Gerencia y Sistemas.' },
  { loc: (p) => p.locator('article', { hasText: 'DEMO Comentario en cada llamada efectiva' }),
    titulo: 'Regla «Cambiada»', texto: 'Marca las reglas que se corrigieron respecto de la vigente. Aquí se agregó qué anotar en el comentario.' },
  { loc: (p) => p.locator('article', { hasText: 'DEMO Planificar la semana el lunes' }),
    titulo: 'Regla «Nueva»', texto: 'Una regla que no existía. Cada regla dice quién la editó; con «Quitar» se saca del borrador y se puede devolver antes de publicar.' },
  { loc: (p) => p.getByLabel('Rige desde').locator('..'),
    titulo: 'Publicar con «Rige desde»', texto: 'Se elige desde qué día vale la versión 2. Si es hoy, reemplaza a la vigente al instante; si es una fecha futura queda «Programada» y la 1 sigue mandando hasta ese día.' },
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
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  try {
    await entrar(p);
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
      if (process.env.SECO) console.log('paso', i + 1, s.titulo);
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
