# Spec 086 · Correcciones del paso 1

Lee `specs/086-estrategias-guia/spec.md` (RF-8614, H5) y `codex/vigentes.sql` (copia anterior). No toques pruebas, spec ni `.env*`. Sin commit ni push.

## 1. Regresión en `org_copy_day_v2` (migración `20270102000100_strategy_guide.sql`, aún sin publicar: edítala)
La copia anterior soltaba lo que el catálogo ya no pide. La nueva inserta `goal`, `call_list`, `share_goal`, `goal_na` y `share_goal_na` tal como venían.
Fallan las pruebas 79 y 80 de `supabase/tests/strategy_guide_086_test.sql` («RF-8614: suelta lista y meta … que ya no se piden»).
- Vuelve a aplicar las reglas de `vigentes.sql` (líneas ~412-422, con `org_goal_flags`/`org_call_list_flag`), también en canales sin subcanal.
- Suéltalo **antes** de calcular, para que el tope de efectivas y el `[lista]` del texto no usen una lista que ya no se pide.
- Un campo soltado sale de `auto_fields`.
- Si cambia alguna firma, actualiza `reversion-086.sql`.

## 2. `src/features/organization/OrganizationPage.tsx`, copiar día
El `fetchQuery` que busca qué revisar está en el mismo `try` que la copia: si falla la lectura, sale un error aunque la copia se hizo, y la persona copia otra vez.
Sepáralo: si falla la lectura, no se abre la ventana y queda el aviso de copia correcta.

## 3. Formato
`nav.tsx`, `router.tsx`, `ResultDialog.tsx` y `OrganizationPage.tsx`: deja los fragmentos nuevos con el formato del archivo (espacios en llaves, importaciones
junto a las demás, `MdMenuBook` en orden). No reformatees líneas ajenas. En `AssignmentDialog.tsx` revierte los cambios que son solo de formato (p. ej.
`setFreelancerCi`, `FreelancerCiField`) y pon la importación de `strategyGuide` con las otras locales; en `api.ts`, lo mismo con `addFreelancer`.

## Comprobar
`npx vitest run` (la prueba del menú 081 la adapta Claude) · `npx tsc -b` · `npx eslint src tests/unit`. La base la prueba Claude.
Entrega: resumen corto de lo cambiado.
