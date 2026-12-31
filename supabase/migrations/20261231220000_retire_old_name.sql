-- The product is Haircutte. This takes its first name out of the functions, settings and tables that still carry it, and nothing else:
-- the support address people see when suspended, the header on notification emails, two internal settings and two tables.
-- Deploy the website first: it has to know the new header before the database sends it.
alter table private.fittte_checkouts rename to haircutte_checkouts;
alter index private.fittte_checkouts_pkey rename to haircutte_checkouts_pkey;
alter index private.fittte_checkouts_session_id_key rename to haircutte_checkouts_session_id_key;
alter table private.fittte_reversed_fees rename to haircutte_reversed_fees;
alter index private.fittte_reversed_fees_pkey rename to haircutte_reversed_fees_pkey;
alter table public.app_settings alter column site_url set default 'https://www.haircutte.com';

do $$
declare f record;
begin
  -- Replacing a function in place keeps its owner and who may call it.
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.prokind = 'f' and p.prosrc like '%fittte%' loop
    execute replace(pg_get_functiondef(f.oid), 'fittte', 'haircutte');
  end loop;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.prosrc ilike '%fittte%') then raise exception 'The old name is still in a function'; end if;
end $$;
