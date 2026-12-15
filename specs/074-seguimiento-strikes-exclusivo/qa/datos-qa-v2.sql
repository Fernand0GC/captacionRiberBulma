-- Datos locales de QA de la 074 v2 (solo base local). Borrar con datos-qa-v2-borrar.sql.
begin;
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8074-0000000000b1', 'authenticated', 'authenticated',
        'aux.vacaciones074@captacion.riberbulma.local', now(), now()),
       ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8074-0000000000b2', 'authenticated', 'authenticated',
        'aux.retirada074@captacion.riberbulma.local', now(), now()) on conflict do nothing;
insert into public.profiles (id, username, full_name, role, branch_id, contract_type, active, deactivated_at)
values ('00000000-0000-4000-8074-0000000000b1', 'aux.vacaciones074', 'Aux Vacaciones QA', 'field_assistant', 5, 'permanent', true, null),
       ('00000000-0000-4000-8074-0000000000b2', 'aux.retirada074', 'Aux Retirada QA', 'field_assistant', 5, 'permanent', false, now())
on conflict do nothing;
create temp table qa (n text, owner uuid, cap int, stage text, nxt int, name text);
insert into qa values
  ('01', '00000000-0000-4000-8074-0000000000b1', 3, 'capture', null, 'QA074 Traspaso Uno'),
  ('02', '00000000-0000-4000-8074-0000000000b1', 4, 'capture', null, 'QA074 Traspaso Dos'),
  ('03', '00000000-0000-4000-8074-0000000000b1', 5, 'recapture', -1, 'QA074 Traspaso Tres'),
  ('04', '00000000-0000-4000-8074-0000000000b1', 5, 'recapture', 1, 'QA074 Traspaso Cuatro'),
  ('05', '00000000-0000-4000-8074-0000000000b1', 6, 'recapture', 2, 'QA074 Traspaso Cinco'),
  ('06', '00000000-0000-4000-8074-0000000000b1', 6, 'recapture', 3, 'QA074 Traspaso Seis'),
  ('11', '00000000-0000-4000-8000-000000000004', 7, 'capture', null, 'QA074 Siete Dias Sin Contacto'),
  ('12', '00000000-0000-4000-8000-000000000004', 9, 'capture', null, 'QA074 Nueve Dias Sin Contacto'),
  ('13', '00000000-0000-4000-8000-000000000004', 3, 'capture', null, 'QA074 Tres Dias Sin Contacto'),
  ('21', '00000000-0000-4000-8074-0000000000b2', 4, 'capture', null, 'QA074 De Retirada Uno'),
  ('22', '00000000-0000-4000-8074-0000000000b2', 6, 'recapture', 1, 'QA074 De Retirada Dos'),
  ('23', '00000000-0000-4000-8074-0000000000b2', 8, 'recapture', 2, 'QA074 De Retirada Tres');
insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift, stage,
                              assigned_to, next_contact_at)
select ('00000000-0000-4000-8074-0000000001' || n)::uuid, name, '7974' || '01' || n, '7974' || '01' || n, 5,
       '00000000-0000-4000-8000-000000000006',
       (((now() at time zone 'America/La_Paz')::date - cap)::timestamp + time '09:00') at time zone 'America/La_Paz',
       'morning', stage::public.prospect_stage, owner,
       case when nxt is not null then (((now() at time zone 'America/La_Paz')::date + nxt)::timestamp + time '09:00') at time zone 'America/La_Paz' end
from qa on conflict do nothing;
insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at)
select ('00000000-0000-4000-8074-0000000001' || n)::uuid, null, owner, '00000000-0000-4000-8000-000000000003',
       (((now() at time zone 'America/La_Paz')::date - cap)::timestamp + time '10:00') at time zone 'America/La_Paz'
from qa where not exists (select 1 from public.assignment_events e where e.prospect_id = ('00000000-0000-4000-8074-0000000001' || qa.n)::uuid);
commit;
