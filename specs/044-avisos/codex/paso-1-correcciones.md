# Correcciones · Spec 044 paso 1

QA: pgTAP `push_test.sql` 20/20 y paridad OK (`capture_task_test` y `channel_performance_test` sin cambios), Vitest 515,
build 165,11 kB gzip.

## C1 · La migración 0600 no se puede reaplicar
Al aplicarla dos veces: `ERROR: relation "push_subscriptions" already exists`. Hazla idempotente como las demás
(`create table if not exists`, `create index if not exists`, `create or replace function`, `drop policy if exists`…).
Es la única migración que puedes tocar en esta corrección.

## C2 · (QA en navegador del paso 1: 11/11, con dos detalles de pantalla)
1. En el Panel, la tarjeta «Avisos en esta computadora» quedó **arriba del título «Panel»**. Muévela debajo de la
   tarjeta «Rendimiento por canal» (después de las alertas).
2. En la campanita, cada alerta es un enlace pero no lo parece: agrega «Ver →» alineado a la derecha (o subrayado al
   pasar el mouse) y foco visible con teclado.

## C3 · (QA de punta a punta: 7/7 con Chrome real) No borrar suscripciones recién creadas
En la primera corrida, Google respondió 404 justo después de suscribir y la función borró una suscripción válida.
`shouldRemoveSubscription(status: number, createdAt: string, now: Date): boolean` en `src/features/alerts/summary.ts`
(410 → true; 404 → true solo si `createdAt` tiene más de 24 h; otro → false; prueba nueva en `alertsSummary.test.ts`).
Úsala en `daily-alerts/index.ts` (que `push_targets()` traiga `created_at` de cada suscripción: es la migración 0600,
que puedes tocar en esta corrección) en vez del `status === 404 || status === 410`.

## C4 · Activar puede tardar
Suscribir con Google tardó hasta ~25 s en la QA. Mientras activa, el botón dice «Activando… (puede tardar hasta un
minuto)» en vez de «Guardando…». Desactivar sigue con «Guardando…».

## C5 · Los períodos no cuadran entre campanita, envío, Panel y tablero
QA: C2–C4 OK (push de punta a punta 7/7, campanita 11/11). Pero la campanita dijo «Volantes: 19 ventas» y el tablero
«15»: `alerts/api.ts` y `daily-alerts` usan `before(30)` (31 días) y el Panel y `PerformancePage` usan hoy − 29 (30
días). Error de la spec, ya corregida. Crea `alertRanges(today: string): { quality: { from; to }; performance: { from;
to } }` en `src/lib/dates.ts` (pura, prueba nueva `tests/unit/alertRanges.test.ts`) y úsala en los **cuatro** lugares:
`alerts/api.ts`, `daily-alerts/index.ts`, `DashboardPage.tsx` (calidad y rendimiento) y `PerformancePage.tsx` (opción
«Últimos 30 días»). Nada más cambia.
