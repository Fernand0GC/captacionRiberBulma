# Riber Captación Constitution

App web responsive (PWA) de captación de clientes para el equipo de ventas de Riber Bulma.
Usuarios principales: volanteros en campo, supervisores de ventas y gerencia.

## Core Principles

### I. Campo primero (offline-first)
El volantero registra prospectos y seguimientos sin señal. Toda escritura de campo se guarda
primero en el dispositivo (IndexedDB) y se sincroniza en segundo plano cuando hay red.
- Ninguna pantalla de campo bloquea esperando al servidor.
- Cada registro lleva un id generado en el cliente (UUID v7), así reintentar no duplica (idempotente).
- Los conflictos se resuelven de forma explícita y documentada (por defecto: gana el último que escribió, por campo y con `updated_at`; el historial de etapas nunca se pisa, solo se agrega).

### II. Rápido en gama baja
Objetivo: celulares Android de gama baja con 3G.
- JS inicial ≤ 170 KB gzip; las rutas pesadas (reportes, gráficos, mapas) se cargan con lazy loading.
- Carga en frío ≤ 3 s en 3G simulado; interacciones de campo ≤ 100 ms (lectura local).
- Ninguna dependencia entra sin justificar su peso en el plan.

### III. El embudo es la fuente de verdad
El ciclo del prospecto (1 captación → 2 recaptación → 3 seguimiento → 4 cliente potencial → 5 venta / 6 sin interés; la planificación es la agenda de actividades, no una etapa)
se modela como una máquina de estados con transiciones permitidas definidas en la spec.
- Cada cambio de etapa queda como evento inmutable (quién, cuándo, desde dónde, motivo).
- Los reportes se calculan de los eventos; no hay contadores sueltos editables a mano.

### IV. Seguridad en la base de datos
Supabase con Row Level Security en todas las tablas; el frontend nunca es la barrera de permisos.
- La identidad sale del JWT verificado; rol, sucursal y estado activo se leen en el servidor a partir de esa
  identidad en cada operación (una baja aplica de inmediato).
- Roles: volantero, auxiliar, supervisor, encargado, jefe de ventas, gerente, administrador, Cobros y Compras.
- Compras solo accede a mercadería en tránsito y al parte del día. No accede a clientes.
- Cobros solo verifica las compartidas de las asignaciones de sus sucursales (cantidad verificada y comentario, con
  autor y fecha); no accede a datos de clientes ni al resto de la app.
- El personal de campo (volantero, auxiliar, supervisor) solo crea captaciones: no las ve, no las edita ni las elimina.
- El responsable de seguimiento ve solo los prospectos que tiene asignados; el encargado, los de su sucursal;
  gerencia y administración, todos. Solo el administrador anula.
- Datos personales de prospectos (teléfono, CI, dirección) solo en tablas con RLS; nunca en URLs ni en logs.

### V. Simple y spec-driven
Cada feature pasa por spec → plan → tasks antes de escribir código (Spec Kit).
- YAGNI: nada que la spec no pida. La complejidad se justifica en el plan.
- Si el código cambia, la spec y los contratos se actualizan en el mismo cambio.
- No se declara éxito en campo a partir de pruebas locales.

## Stack y restricciones

- Frontend: Vite + React 18 + TypeScript (strict), PWA con `vite-plugin-pwa` (Workbox).
- Datos locales: IndexedDB (Dexie) como cola de sync y caché; TanStack Query para el estado del servidor.
- Backend: proyecto Supabase **nuevo y separado** de riber-bulma (Postgres, Auth, RLS, RPC/vistas para reportes).
- Migraciones SQL versionadas en `supabase/migrations/`; nunca se cambia el esquema a mano en producción.
- Hosting estático (Vercel o Cloudflare Pages) con previews por rama.
- Nombres en código y BD en inglés; la UI en español (Bolivia).
- Sin conexión a las bases de riber-bulma (Firebase/Supabase) salvo integración definida en una spec y autorizada.
- La spec 087 autoriza únicamente la lectura de cantidades de ventas, existencias y kárdex de Riber Bulma Web
  a través de la Puerta (rb-mcp), con una llave propia de solo lectura, sin dinero, clientes, garantes ni series.

## Flujo de desarrollo

- Features numeradas en `specs/NNN-nombre/` (spec.md, plan.md, tasks.md, contracts/).
- Pruebas: Vitest para la lógica (máquina de estados, sync, cálculos de reportes), Playwright para el flujo de campo offline/online.
- Git: el usuario hace commit, push y merge; el agente solo propone los comandos.
- Cada PR revisa que cumpla esta constitución.

## Governance

Esta constitución manda por encima de otras prácticas. Para cambiarla hace falta aprobación del usuario,
subir la versión (semver) y anotar el motivo. `CLAUDE.md` tiene la guía operativa del día a día.

**Version**: 1.4.0 | **Ratified**: 2026-10-27 | **Last Amended**: 2026-12-30 (v1.4.0: aislar Compras y evitar la transcripción manual del reporte nocturno mediante lectura limitada, spec 087; v1.3.0 principio IV: rol Cobros, que verifica las compartidas a pedido de ventas y no accede a datos de clientes, spec 006; v1.2.1: la etapa 4 se llama "cliente potencial"; v1.2.0 principio III: recaptación vuelve como etapa 2, definida por el encargado de ventas; v1.1.0: principio IV, permisos por rol)
