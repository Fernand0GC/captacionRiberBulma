-- Spec 058: el canal «Freelance» pasa a llamarse «Freelance o personal» (mismo id, grupo, orden y mapeo).
update public.channels set name = 'Freelance o personal' where name = 'Freelance';
