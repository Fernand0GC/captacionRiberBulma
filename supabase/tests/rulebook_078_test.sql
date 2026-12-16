begin;
select plan(50);
-- Spec 078 · Reglamento de Captación: borrador, publicación con «rige desde», historial; solo Gerencia y Sistemas.
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago, 4 aux.verdolago, 5 sup.verdolago, 6 vol.verdolago,
-- 9 jefe.ventas. La prueba parte sin reglamento (la tabla es nueva).

create temp table k as select (now() at time zone 'America/La_Paz')::date as today;
grant select on k to authenticated;
create temp table v (name text, val text);
grant all on v to authenticated;

create function pg_temp.try(q text) returns text
language plpgsql as $$
declare v_detail text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ':' || coalesce(v_detail, '');
end $$;
grant execute on function pg_temp.try(text) to authenticated;

create function pg_temp.val(p_name text) returns text language sql as $$ select val from v where name = p_name $$;
grant execute on function pg_temp.val(text) to authenticated;

-- Guarda el resultado de una consulta escalar con un nombre (o el error).
create function pg_temp.keep(p_name text, q text) returns text
language plpgsql as $$
declare r text;
begin
  execute q into r;
  insert into v values (p_name, r);
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
grant execute on function pg_temp.keep(text, text) to authenticated;

create function pg_temp.save(p_rule jsonb) returns text
language sql as $$
  select pg_temp.try(format('select public.rulebook_rule_save(%L::uuid, %L::jsonb)', pg_temp.val('draft'), p_rule))
$$;
grant execute on function pg_temp.save(jsonb) to authenticated;

create function pg_temp.uid(n int) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
grant execute on function pg_temp.uid(int) to authenticated;

-- 0. Tablas cerradas ----------------------------------------------------------------------------------------------
select is(has_table_privilege('authenticated', 'public.rulebook_versions', 'select'), false,
  '0 authenticated no lee rulebook_versions directo');
select is(has_table_privilege('authenticated', 'public.rulebook_rules', 'select'), false,
  '0 authenticated no lee rulebook_rules directo');
select is((select relrowsecurity from pg_class where oid = 'public.rulebook_rules'::regclass), true, '0 RLS en rulebook_rules');
select is(has_function_privilege('anon', 'public.rulebook_current(date)', 'execute'), false, '0 anon no ejecuta rulebook_current');

-- 1. Permisos: solo Gerencia y Sistemas ------------------------------------------------------------------------
select tests.login_as(pg_temp.uid(9));
select is(public.rulebook_can(), false, '1 jefe de ventas: rulebook_can = false');
select matches(pg_temp.try('select public.rulebook_current()'), '^forbidden', '1 jefe de ventas no lee el reglamento');
select matches(pg_temp.try('select public.rulebook_draft()'), '^forbidden', '1 jefe de ventas no abre borrador');
select tests.login_as(pg_temp.uid(3));
select matches(pg_temp.try('select public.rulebook_current()'), '^forbidden', '1 encargada no lee el reglamento');
select matches(pg_temp.try('select public.rulebook_versions()'), '^forbidden', '1 encargada no ve versiones');
select tests.login_as(pg_temp.uid(4));
select matches(pg_temp.try('select public.rulebook_draft()'), '^forbidden', '1 auxiliar no abre borrador');
select tests.login_as(pg_temp.uid(2));
select is(public.rulebook_can(), true, '1 gerente: rulebook_can = true');
select tests.login_as(pg_temp.uid(1));
select is(public.rulebook_can(), true, '1 Sistemas: rulebook_can = true');

-- 2. Sin reglamento -----------------------------------------------------------------------------------------------
select tests.login_as(pg_temp.uid(2));
select is(public.rulebook_current() -> 'version', 'null'::jsonb, '2 sin versión publicada: version = null');
select is(jsonb_array_length(public.rulebook_current() -> 'rules'), 0, '2 sin reglas');
select is(public.rulebook_current() #>> '{system,shift_cutoff}', '13:00', '2 trae el corte de turno de settings');

-- 3. Borrador y reglas ---------------------------------------------------------------------------------------------
select is(pg_temp.keep('draft', 'select public.rulebook_draft()::text'), 'ok', '3 la gerente abre el borrador');
select is(public.rulebook_draft()::text, pg_temp.val('draft'), '3 un solo borrador: devuelve el mismo');
select is(public.rulebook_current() #>> '{draft,number}', '1', '3 el primer borrador es la versión 1');
select matches(pg_temp.try(format('select public.rulebook_publish(%L::uuid, %L::date)', pg_temp.val('draft'), (select today from k))),
  'empty', '3 no publica un borrador vacío');
select is(pg_temp.keep('r1', format('select public.rulebook_rule_save(%L::uuid, %L::jsonb)::text', pg_temp.val('draft'),
  '{"group_key":"followup","title":"  Comentario obligatorio ","body":"Toda llamada efectiva lleva comentario."}')),
  'ok', '3 agrega una regla');
select is((public.rulebook_version(pg_temp.val('draft')::uuid)::jsonb #>> '{rules,0,title}'), 'Comentario obligatorio',
  '3 recorta espacios del título');
select is((public.rulebook_version(pg_temp.val('draft')::uuid)::jsonb #>> '{rules,0,updated_by_name}'), 'Gerente Prueba',
  '3 guarda quién la editó');
select matches(pg_temp.save('{"group_key":"followup","title":"ab","body":"Texto válido largo"}'), 'title',
  '3 rechaza título corto');
select matches(pg_temp.save('{"group_key":"followup","title":"Título válido","body":"abc"}'), 'body',
  '3 rechaza explicación corta');
select matches(pg_temp.save('{"group_key":"otro","title":"Título válido","body":"Texto válido largo"}'), 'group',
  '3 rechaza grupo fuera de la lista');
select is(pg_temp.save('{"group_key":"planning","title":"Se quita","body":"Esta regla se quita luego."}'), 'ok',
  '3 agrega una segunda regla');
select tests.login_as(pg_temp.uid(1));
select is(pg_temp.save('{"group_key":"general","title":"Regla de Sistemas","body":"Sistemas también escribe."}'), 'ok',
  '3 Sistemas edita el mismo borrador');
select is(public.rulebook_draft()::text, pg_temp.val('draft'), '3 Sistemas recibe el mismo borrador');
select is(pg_temp.try(format('select public.rulebook_rule_remove(%L::uuid, %L::uuid)', pg_temp.val('draft'),
  (select r ->> 'rule_key' from jsonb_array_elements(public.rulebook_version(pg_temp.val('draft')::uuid) -> 'rules') r
   where r ->> 'title' = 'Se quita'))), 'ok', '3 quita una regla del borrador');
select is(jsonb_array_length(public.rulebook_version(pg_temp.val('draft')::uuid) -> 'rules'), 2, '3 quedan 2 reglas');

-- 4. Publicar -------------------------------------------------------------------------------------------------------
select tests.login_as(pg_temp.uid(2));
select matches(pg_temp.try(format('select public.rulebook_publish(%L::uuid, %L::date)', pg_temp.val('draft'), (select today from k) - 1)),
  'effective_from', '4 no publica con fecha pasada');
select is(pg_temp.try(format('select public.rulebook_publish(%L::uuid, %L::date)', pg_temp.val('draft'), (select today from k))),
  'ok', '4 publica con rige desde hoy');
select is(public.rulebook_current() #>> '{version,number}', '1', '4 la versión 1 queda vigente');
select is(public.rulebook_current() #>> '{version,published_by_name}', 'Gerente Prueba', '4 registra quién publicó');
select is(jsonb_array_length(public.rulebook_current() -> 'rules'), 2, '4 la vigente trae sus 2 reglas');
select is(public.rulebook_current() -> 'draft', 'null'::jsonb, '4 ya no hay borrador');
select matches(pg_temp.save('{"group_key":"general","title":"Tarde","body":"Ya no es borrador."}'), 'not_draft',
  '4 no se edita una versión publicada');

-- 5. Segunda versión programada --------------------------------------------------------------------------------------
select is(pg_temp.keep('draft2', 'select public.rulebook_draft()::text'), 'ok', '5 abre un nuevo borrador');
update v set val = pg_temp.val('draft2') where name = 'draft';
select is(jsonb_array_length(public.rulebook_version(pg_temp.val('draft')::uuid) -> 'rules'), 2, '5 el borrador 2 copia las 2 reglas');
select is((select count(distinct r ->> 'rule_key')::int from (
    select jsonb_array_elements(public.rulebook_current() -> 'rules') r
    union all select jsonb_array_elements(public.rulebook_version(pg_temp.val('draft')::uuid) -> 'rules')) x), 2,
  '5 las copias conservan su rule_key');
select is(pg_temp.save(jsonb_build_object('rule_key', pg_temp.val('r1'), 'group_key', 'followup',
  'title', 'Comentario obligatorio', 'body', 'Toda llamada efectiva lleva comentario de al menos una línea.')), 'ok',
  '5 cambia una regla copiada');
select matches(pg_temp.try(format('select public.rulebook_publish(%L::uuid, %L::date)', pg_temp.val('draft'), (select today from k))),
  'effective_from', '5 no publica en la misma fecha que la última');
select is(pg_temp.try(format('select public.rulebook_publish(%L::uuid, %L::date)', pg_temp.val('draft'), (select today from k) + 3)),
  'ok', '5 publica programada en 3 días');
select is(public.rulebook_current() #>> '{version,number}', '1', '5 hoy sigue vigente la 1');
select is(public.rulebook_current() #>> '{scheduled,number}', '2', '5 la 2 aparece programada');
select is(public.rulebook_current((select today from k) + 3) #>> '{version,number}', '2', '5 en 3 días rige la 2');
select is(jsonb_array_length(public.rulebook_versions() -> 'versions'), 2, '5 historial con 2 versiones');

-- 6. Descartar ------------------------------------------------------------------------------------------------------
select is(pg_temp.keep('draft3', 'select public.rulebook_draft()::text'), 'ok', '6 abre un tercer borrador');
select is(pg_temp.try(format('select public.rulebook_draft_discard(%L::uuid)', pg_temp.val('draft3'))), 'ok', '6 lo descarta');
select is(public.rulebook_current() -> 'draft', 'null'::jsonb, '6 ya no hay borrador');

select tests.logout();
select * from finish();
rollback;
