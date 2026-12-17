-- Solo base LOCAL. Devuelve a Dennys Cambero los clientes que el QA de la 080 le pasó a Yulisa Yarari (motivo Libre,
-- última hora). Los assignment_events quedan: la tabla es inmutable (historial).
update public.prospects p set assigned_to = '28febff2-c445-47f0-b3a4-f749b9dd4421'
from public.assignment_events e
where e.prospect_id = p.id and e.from_user = '28febff2-c445-47f0-b3a4-f749b9dd4421'
  and e.to_user = '659e98a8-9440-4754-aaa6-54479860bd41' and e.reason = 'day_off'
  and e.created_at > now() - interval '1 hour' and p.assigned_to = '659e98a8-9440-4754-aaa6-54479860bd41';
