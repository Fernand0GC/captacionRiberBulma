-- Solo base LOCAL: cuenta de prueba «compras» (misma clave que las demás cuentas de prueba).
do $$
declare u uuid := '00000000-0000-4000-8000-000000000087'; m text := 'compras@captacion.riberbulma.local';
begin
  if exists (select 1 from auth.users where id = u or email = m) then return; end if;
  insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,
    created_at,updated_at,confirmation_token,email_change,email_change_token_new,recovery_token)
  values ('00000000-0000-0000-0000-000000000000',u,'authenticated','authenticated',m,
    (select encrypted_password from auth.users where email='gerente@captacion.riberbulma.local'),now(),
    '{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','');
  insert into auth.identities (id,user_id,provider_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
  values (gen_random_uuid(),u,u::text,jsonb_build_object('sub',u::text,'email',m,'email_verified',true),'email',now(),now(),now());
  insert into public.profiles (id,username,full_name,role,contract_type) values (u,'compras','Compras Prueba','purchasing','permanent');
end $$;
