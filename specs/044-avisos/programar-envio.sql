-- Aplicar en producción después de desplegar daily-alerts y configurar CRON_SECRET.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Completar y ejecutar una sola vez. El secreto debe coincidir con CRON_SECRET.
-- select vault.create_secret('<<COMPLETAR>>', 'daily_alerts_url');
-- URL: https://<<COMPLETAR>>.supabase.co/functions/v1/daily-alerts
-- select vault.create_secret('<<COMPLETAR>>', 'daily_alerts_secret');

-- 12:00 UTC = 8:00 en La Paz. Las credenciales se leen de Vault en cada ejecución.
select cron.schedule('daily-alerts', '0 12 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'daily_alerts_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'daily_alerts_secret')
    ),
    body := '{}'::jsonb
  );
$$);

-- Ver la programación y sus últimas ejecuciones (el envío HTTP es asíncrono).
-- select * from cron.job where jobname = 'daily-alerts';
-- select * from cron.job_run_details
-- where jobid = (select jobid from cron.job where jobname = 'daily-alerts')
-- order by start_time desc limit 20;

-- Quitar la programación:
-- select cron.unschedule('daily-alerts');
