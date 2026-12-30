-- Solo base LOCAL: borra los envíos «(demo)» y el parte del día.
begin;
delete from public.shipment_events where shipment_id in (select id from public.shipments where supplier like '%(demo)');
delete from public.shipments where supplier like '%(demo)';
delete from public.shipment_days;
commit;
