# Relevo · Spec 084 sucursales CABAÑA RB y RIBER CINEMA

- Worktree `worktrees/captacion-sucursales`, rama `feat/084-sucursales-cabana-cinema` desde origin/main `7b16e49`.
- Migración `20261231000100` (Codex) aplicada en producción el 2026-12-26; poscheck en verde, las 12 anteriores sin cambios.
- QA local (Claude): pgTAP 084 4/4, choques de id/code e idempotencia; Vitest 89/1071; typecheck, lint y build en 0.
  La batería pgTAP completa falla en los mismos 29 archivos con y sin este cambio (base local copia de producción).
- Pendiente del usuario: asignar personal (Usuarios) y cargar metas (Metas).
