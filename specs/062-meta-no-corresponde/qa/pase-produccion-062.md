# Pase a producción · Spec 062 «No corresponde»

Preparado: 2026-12-11. Commit a publicar: `ab5c843` (rama `feat/062-meta-no-corresponde`; `origin/main` = `eb6497e`, avance rápido sin conflictos).
**Estado: LISTO PARA AUTORIZAR. No se ejecutó nada en producción salvo el precheck de solo lectura.**

## Evidencia previa (sobre `ab5c843`)
| Verificación | Resultado |
|---|---|
| pgTAP 062 (`goal_not_applicable` 43, `goal_progress` 4, `goal_na_null` 12) | 59/59 |
| pgTAP completas, antes vs después | Idénticas salvo el archivo nuevo; los 9 con fallos ya fallaban (datos locales) |
| R2 concurrencia (`r2-concurrencia.sh`) | Verde |
| Vitest · tsc · lint · build | 852/852 · OK · OK · OK |
| Navegador local, 360 y 1280 px (`pase-navegador/`) | 24/24: Metas › Diarias y Panel 2/10 · 20 % · total 10 · faltan 8; Planificación, Calendario; sin errores de consola |
| Precheck producción (solo lectura, hoy) | 10/10 OK (`precheck-062-resultado.txt`) |
| Ensayo local: reversión → migración → poscheck | 12/13 OK; el 13.º (registro) se cumple con `migration repair` |
| Reversión probada en local (con ROLLBACK) | Funciones vuelven idénticas a producción; columnas borradas |

## Archivos (en `RB-union/`)
- `precheck-062-produccion.sql` — solo lectura; 10 filas OK.
- `pase-062-migracion.sql` — la migración en **una transacción**.
- `poscheck-062-produccion.sql` — solo lectura; 13 filas OK.
- `reversion-062-respaldo.sql` (solo lectura) y `reversion-062-produccion.sql` — solo si falla.

## Pasos (desde `RB-union/captacionRiberBulma`, vinculado a producción)
1. Precheck otra vez, justo antes: `supabase db query --remote --read-only -f ../precheck-062-produccion.sql` → 10/10 OK. Un REVISAR detiene el pase.
2. Migración: `supabase db query --remote -f ../pase-062-migracion.sql`.
3. Registro: `supabase migration repair --status applied 20261211000100`.
4. Poscheck: `supabase db query --remote --read-only -f ../poscheck-062-produccion.sql` → 13/13 OK.
5. Front: `git merge --ff-only feat/062-meta-no-corresponde` en `main` y `git push origin main`. Vercel despliega solo; esperar *Ready*.
6. Humo en producción (sin crear datos): entrar, abrir Planificación, Metas › Diarias, Panel y Calendario; que carguen sin error. En «＋ Mañana», elegir un canal con meta y ver el botón «No corresponde» (cerrar sin guardar).
7. Aviso a las jefas (abajo). Actualizar `ESTADO.md` y el relevo.

La base va primero: la migración es compatible con la app publicada (D7), así que no hay ventana de incompatibilidad.

## Si falla
- Falla en el paso 2: la transacción no deja nada aplicado. Repetir precheck y revisar.
- Falla después: correr `reversion-062-respaldo.sql` y **guardar el resultado**, luego `reversion-062-produccion.sql`, y `git revert` de los 4 commits 062 en `main` + push. Las tareas marcadas N/C quedan con meta vacía (la lista del respaldo dice cuáles eran).

## Aviso para las jefas (copiar)
> Nueva opción en Planificación: cuando una meta no aplica ese día, toquen **«No corresponde»** en vez de inventar un número. Antes de usarla, toquen **«Actualizar»** cuando la app lo pida (o cierren y abran la app). Si la tarea no tiene ninguna meta, al cargar el resultado les preguntará «¿Se hizo?».

## Nota para Fer
- **Qué cambia:** meta «No corresponde» por asignación (captación y compartidas). Las compartidas N/C cuentan en el total, pero no cumplen la meta.
- **Migración:** solo `20261211000100_goal_not_applicable.sql` (2 columnas + 6 funciones: `org_upsert`, `org_save_many`, `org_copy_day_v2`, `org_list`, `goals_for_day`, `_calendar_rows`).
- **Variables de entorno:** ninguna nueva.
- **Verificar:** `poscheck-062-produccion.sql` 13/13 OK.
- **Volver atrás:** `reversion-062-respaldo.sql` → `reversion-062-produccion.sql` → `git revert` del front.

## Pendiente que no bloquea
- Validar D6 con ventas (video de novedades).
- Prueba que fije que «Verificar compartidas» muestra tareas N/C con compartidas (comportamiento ya existente).
- Tabla «Por canal» en 360 px se desplaza dentro de la tarjeta (sin desborde de página).
