# Encargo para Codex · Ajuste de la spec 049: botones 👁 y 💬 separados

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-050`, rama `feat/050-indicaciones-comentario`
  (contiene la 049 y la 050; este ajuste sale junto con la 050).
- Lee `specs/049-visto-observaciones/spec.md` (H1, H5, RF-10, RF-12) y este encargo, que manda sobre la spec donde
  difieran.
- Archivos: `src/features/organization/{review.ts,ReviewPanel.tsx,OrganizationPage.tsx,reviewApi.ts}`.
- **Solo pantalla.** Sin migraciones ni cambios en la base.

## Qué cambia (pedido del usuario, criterios aprobados)

Hoy hay un solo botón «👁 N · 💬 N» que abre un panel con todo. Pasa a ser **dos botones**:

### 👁 Ojito (`data-testid="review-eye"`)
- Muestra «👁 N» (personas con visto). Color: gris sin visto propio, verde con visto vigente, ámbar con visto viejo
  (como hoy en `ReviewToggle`).
- `aria-label` = `eyeLabel(summary)`.
- Al tocar, según `eyeAction(summary)`:
  - `'sign'`: llama `reviewSign(id, summary.version, <uuid nuevo>, null)` **sin abrir nada**. Al acertar: aviso
    «Visto registrado» y refresco (`useRefreshReviews`). Con `review_changed` u otro error: aviso de error con el
    mensaje (`toast(msg, 'error')` o el tipo que use el proyecto) y refresco. Deshabilitado mientras guarda.
  - `'list'`: abre/cierra una cajita chica (`data-testid="review-seen-list"`) debajo del botón (no modal), con
    «Quiénes la vieron»: una línea por persona `Nombre · HH:mm` (fecha si no es hoy) y «Antes del último cambio» en
    ámbar si corresponde; «Nadie la vio todavía» si está vacía. Usa `threadView(...).seen` con `useReviewThread`. Se
    cierra al tocar fuera, con Escape o al volver a tocar el ojito.
- Sin confirmación.

### 💬 Mensaje (`data-testid="review-message"`)
- Muestra «💬 N» (observaciones). `aria-label` = `messageLabel(summary)`.
- Abre/cierra el panel `data-testid="review-panel"` bajo la fila, como hoy, pero **solo con observaciones**:
  - Sin «Quiénes la vieron» y sin «Dar visto».
  - Hilo de observaciones con sus respuestas (como hoy); si no hay, «Sin observaciones todavía».
  - Si `can_sign`: cuadro «Observación» **con el foco puesto** al abrir, contador N/300, «Publicar» y la nota «Al
    publicar se registra tu visto.».
  - Si `can_reply`: «Responder» / «Enviar» como hoy.
  - **Al publicar o enviar con éxito, el panel se cierra** (el aviso de éxito sigue igual). Con error, **no se cierra**
    y conserva el texto.
- `?revision=<id>` (campanita) abre este panel.

### Lógica pura en `review.ts` (la prueba `tests/unit/reviewButtons.test.ts` ya existe y falla)
- `eyeAction(s: ReviewSummary | undefined): 'sign' | 'list'` → `'sign'` si `s?.can_sign` y `mySeenState(s) !== 'current'`;
  si no, `'list'`.
- `eyeLabel(s)` → «Dar visto» (firmable sin visto vigente), «Visto por ti» (firmable con visto vigente), «Quiénes la
  vieron» (no firmable o sin resumen).
- `messageLabel(s)` → `Observaciones (N)` con `N = s?.observations ?? 0`.

### Dónde van
- Tabla compacta: los dos botones juntos en la columna Resultado, donde hoy está `ReviewToggle` (bajo el comentario
  del resultado de la 050). Tarjetas: junto a «Resultado» / «Registrar resultado», donde hoy.
- Tamaño mínimo 44 px de alto en celular (`min-h-11`), separados con `gap-1.5` o más.
- `ReviewToggle` deja de existir (reemplázalo; no dejes código muerto).

## No cambia

«Visto a todo», filtro «Revisión», campanita, `reviewApi.ts` (salvo lo mínimo), base de datos, 050.

## Límites

- No modifiques pruebas existentes. Sin dependencias nuevas. Sin `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint src tests
```

## Qué entregar

Resumen corto: archivos cambiados; salida de los tres comandos; cómo cierras la cajita al tocar fuera.
