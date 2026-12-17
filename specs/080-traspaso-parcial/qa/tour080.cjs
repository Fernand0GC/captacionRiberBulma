// Recorrido guiado · spec 080 (traspaso parcial). Solo muestra: no confirma ningún traspaso.
// Correr: node tour080.cjs (app del worktree en el puerto 5188, base local). Cuenta enc.verdolago.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5188';
const PAUSA = 9000;
const DENNYS = '28febff2-c445-47f0-b3a4-f749b9dd4421';

async function entrar(p) {
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill('enc.verdolago');
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

// hacer (opcional): acciones antes del paso. loc: elemento a iluminar.
const PASOS = [
  { ruta: `/gestion?ver=actividad&periodo=mes&persona=${DENNYS}&metrica=assigned`,
    loc: (p) => p.getByRole('button', { name: 'Traspasar clientes' }).first(),
    titulo: 'Traspasar clientes', texto: 'Igual que antes: desde «Clientes asignados» de Actividad se abre el traspaso. Dennys Cambero tiene 168 clientes en proceso.' },
  { hacer: async (p) => { await p.getByRole('button', { name: 'Traspasar clientes' }).first().click(); await p.getByText(/^Yulisa Yarari · Ya tiene/).waitFor();
      await p.getByRole('radio', { name: 'Libre' }).click(); await p.getByText(/^Yulisa Yarari · Ya tiene/).click(); await p.getByLabel('Recibe Yulisa Yarari').fill('57'); },
    loc: (p) => p.getByText(/^57 de 168/),
    titulo: 'Ahora se puede pasar una parte', texto: 'Con «Libre» o «Vacaciones» se reparte solo lo que se escribe en «Recibe». El contador dice cuántos se quedan con Dennys, y ya no se pone en rojo.' },
  { loc: (p) => p.getByRole('button', { name: 'Traspasar 57 clientes' }),
    titulo: 'El botón dice lo que va a mover', texto: 'Antes decía siempre el total (168) y no se activaba. Ahora dice «Traspasar 57 clientes». Se mueven los 57 más urgentes: atrasados y sin fecha primero. Los otros 111 siguen con Dennys.' },
  { hacer: async (p) => { await p.getByRole('radio', { name: 'Retirado' }).click(); },
    loc: (p) => p.getByText('Con Retirado se traspasan todos'),
    titulo: 'Retirado sigue moviendo todo', texto: 'Alguien que se retira no puede quedarse con clientes: con «Retirado» la suma tiene que dar el total, y si no, el botón se apaga.' },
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
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false });
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  try {
    await entrar(p);
    for (const [i, s] of PASOS.entries()) {
      await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
      if (s.ruta) { await p.goto(B + s.ruta); await p.waitForLoadState('networkidle'); await p.waitForTimeout(2000); }
      if (s.hacer) { await s.hacer(p); await p.waitForTimeout(800); }
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
