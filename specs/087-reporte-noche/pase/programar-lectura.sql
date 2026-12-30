-- 087 · Lectura automática. Correr en producción DESPUÉS de publicar riber-sync, cargar sus secretos y validar una lectura a mano.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Una sola vez, a mano y sin guardar los valores en git. El secreto es el mismo RIBER_SYNC_SECRET de la función.
-- select vault.create_secret('https://<<PROYECTO>>.supabase.co/functions/v1/riber-sync', 'riber_sync_url');
-- select vault.create_secret('<<SECRETO>>', 'riber_sync_secret');

-- Hora de La Paz = UTC-4. Cada 30 min de 8:00 a 23:30, y a las 23:55. pg_net corta a los 5 s si no se le da más plazo.
do $$
declare
  job record;
begin
  if (select count(*) from vault.decrypted_secrets where name in ('riber_sync_url', 'riber_sync_secret')) <> 2 then
    raise exception 'Faltan riber_sync_url o riber_sync_secret en Vault';
  end if;
  for job in select * from (values ('riber-sync', '*/30 12-23,0-3 * * *'), ('riber-sync-cierre', '55 3 * * *')) j(name, at) loop
    perform cron.schedule(job.name, job.at, $c$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'riber_sync_url'),
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'riber_sync_secret')),
        body := '{}'::jsonb, timeout_milliseconds := 140000);
    $c$);
  end loop;
end $$;

-- Ver: select jobname, schedule, active from cron.job where jobname like 'riber-sync%';
-- Últimas respuestas: select status_code, content, created from net._http_response order by created desc limit 5;
-- Apagar: select cron.unschedule('riber-sync'); select cron.unschedule('riber-sync-cierre');
