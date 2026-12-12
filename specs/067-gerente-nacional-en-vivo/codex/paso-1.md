# Encargo para Codex · Spec 067: «Gerente:» en vivo con la gerente nacional

Repo: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `fix/067-gerente-nacional`.
Lee primero `specs/067-gerente-nacional-en-vivo/spec.md`.

## Qué hacer

1. Migración nueva `supabase/migrations/20261216000100_branch_lead_live.sql`:
   - Función `public.branch_lead_names(p_branch smallint) returns text`, `language sql stable security definer
     set search_path = ''`: `string_agg(p.full_name, ' · ' order by p.full_name, p.id)` de `public.profiles p` unido a
     `public.profile_branches pb` con `pb.branch_id = p_branch and p.role = 'sales_lead' and p.active`. Sin filas → null.
     `revoke execute ... from public, anon` (es interna; no se da a `authenticated`, la usa `org_list` que ya es definer).
   - En `public.org_list`, cambiar solo `'lead', l.full_name` por `'lead', public.branch_lead_names(a.branch_id)` y quitar
     el `left join public.profiles l on l.id = a.lead_id` si queda sin uso. Nada más de la función cambia
     (mantener firma, permisos, `lead_id` en la salida y el resto de campos).
   - Para tocar `org_list` sigue el patrón de parche de texto que ya usa el repo
     (`pg_temp.patch_function` en `supabase/migrations/20261214000100_supervisor_branch_lead.sql`), que falle si el texto
     a reemplazar no aparece exactamente una vez.
   - Comentario al inicio con la forma de deshacerla (volver a `l.full_name` + join, `drop function branch_lead_names`).
2. No tocar `branch_lead`, `org_upsert`, `org_copy_day_v2` ni la app.

## Pruebas que deben quedar en verde

- `supabase/tests/branch_lead_live_067_test.sql` (10/10). No la modifiques; si crees que está mal, explícalo.
- `supabase/tests/org_assignments_test.sql` y el resto de `supabase test db` sin regresiones.
- `pnpm test` y `pnpm typecheck` (o el script equivalente de `package.json`).

Aplicar en local con `supabase migration up` (nunca `supabase db reset`).

## Reglas

- Sin dependencias nuevas. Sin `config.toml` ni `.env*`.
- Sin commit ni push.
- Al terminar: lista de archivos tocados, comandos corridos con su resultado y cualquier duda.
