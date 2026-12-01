# QA spec 042: reconstruye submit_capture como en producción (con «interés alto») a partir de las migraciones.
# Uso (desde la raíz del proyecto): python3 specs/042-captacion-tarea/qa/simular_produccion.py > /tmp/sim.sql; agregar
# 'rollback;' al final y correrlo con psql dentro del contenedor. Imprime ANTES/DESPUES de aplicar la 042.
import re, sys
def statements(sql):
    out, buf, i, n = [], [], 0, len(sql)
    while i < n:
        c = sql[i]
        if sql.startswith('--', i):
            j = sql.find('\n', i); j = n if j < 0 else j
            buf.append(sql[i:j]); i = j; continue
        if c == "'":
            j = i + 1
            while j < n:
                if sql[j] == "'" and (j + 1 >= n or sql[j+1] != "'"): break
                if sql[j] == "'" : j += 2; continue
                j += 1
            buf.append(sql[i:j+1]); i = j + 1; continue
        m = re.match(r'\$(\w*)\$', sql[i:])
        if m:
            tag = m.group(0); j = sql.find(tag, i + len(tag))
            buf.append(sql[i:j+len(tag)]); i = j + len(tag); continue
        if c == ';':
            out.append(''.join(buf).strip() + ';'); buf = []; i += 1; continue
        buf.append(c); i += 1
    return out
base = 'supabase/migrations/'
files = ['20261028000700_capture_rpc','20261103000100_channels_v2_detail','20261104000200_sales_lead','20261113000200_capture_high_interest',
         '20261118001000_referrals','20261120000200_referrer_on_capture','20261121000500_referrer_merge','20261127000300_freelance_sale']
print('begin;')
def strip_comments(s): return re.sub(r'^\s*--[^\n]*\n', '', s, flags=re.M).strip()
for f in files:
    for st in statements(re.sub(r'/\*.*?\*/', '', open(base+f+'.sql', encoding='utf-8').read(), flags=re.S)):
        body = strip_comments(st).lower()
        if body.startswith(('create or replace function public.submit_capture', 'create function public.submit_capture')) \
           or re.match(r'create (or replace )?function pg_temp\.patch_function', body) \
           or ("patch_function('public.submit_capture" in body and body.startswith('select')):
            print(re.sub(r"(?i)create function (public\.submit_capture|pg_temp\.patch_function)", r"create or replace function \1", st))
print("select 'ANTES interes_alto=' || (pg_get_functiondef('public.submit_capture(jsonb)'::regprocedure) ~* 'high') || ' v_task=' || (pg_get_functiondef('public.submit_capture(jsonb)'::regprocedure) ~ 'v_task');")
print(open(base+'20261201000400_capture_task.sql', encoding='utf-8').read())
print("select 'DESPUES interes_alto=' || (pg_get_functiondef('public.submit_capture(jsonb)'::regprocedure) ~* 'high') || ' v_task=' || (pg_get_functiondef('public.submit_capture(jsonb)'::regprocedure) ~ 'v_task') || ' no_task=' || (pg_get_functiondef('public.submit_capture(jsonb)'::regprocedure) ~ 'no_task');")
