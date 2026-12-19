-- Applied to production as migration 20261217181712 "school_email_no_longer_grants_partner" (exported from supabase_migrations.schema_migrations).
CREATE OR REPLACE FUNCTION public.verify_school_code(p_code text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private' AS $function$
declare me uuid := auth.uid(); r private.school_codes;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select * into r from private.school_codes where user_id = me;
  if r is null then raise exception 'Request a code first'; end if;
  if r.expires_at < now() then raise exception 'That code expired. Request a new one.'; end if;
  if r.attempts >= 5 then raise exception 'Too many tries. Request a new code.'; end if;
  if encode(extensions.digest(trim(p_code) || me::text, 'sha256'), 'hex') <> r.code_hash then
    update private.school_codes set attempts = attempts + 1 where user_id = me;
    return false;
  end if;
  update profiles set school_email = r.email where id = me;
  delete from private.school_codes where user_id = me;
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.on_email_confirmed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and lower(new.email) ~ '^[^@\s]+@([a-z0-9-]+\.)+edu$' then
    update profiles set school_email = lower(new.email)
    where id = new.id and not exists (select 1 from profiles o where o.school_email = lower(new.email) and o.id <> new.id);
  end if;
  return new;
end $function$;
