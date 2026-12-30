-- Solo base LOCAL: envíos de demostración para el recorrido (proveedor «… (demo)»). Se borran con borrar-demo.sql.
begin;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000087","role":"authenticated"}',true) is not null;
with h as (select (now() at time zone 'America/La_Paz')::date d)
select public.shipment_save(jsonb_build_object('id',gen_random_uuid(),'branch_id',b,'line',l,'units',u,'supplier',s||' (demo)','origin_city',c,
  'sent_on',d+a,'expected_on',d+e,'expected_time',t,'tracking',g,'carrier',f,'contact',k,'note',n))
from h,(values (7,'phones',25,'Ever Cell','Santa Cruz',-1,1,'15:30','2853','Flota Unificado','Rosa 70000001','Dos cajas'),
  (5,'phones',40,'Tecno Import','La Paz',-6,-2,'09:00','2841','Trans Beni','Luis 70000002',''),
  (2,'phones',12,'Ever Cell','Santa Cruz',0,3,'','','','',''),
  (5,'appliances',8,'Electro Hogar','Santa Cruz',-1,2,'18:00','991','Flota Unificado','Ana 70000003','Frágil')) v(b,l,u,s,c,a,e,t,g,f,k,n);
commit;
