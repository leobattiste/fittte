-- Applied to production as migration 20261219030906 "sandbox_webhook_secrets" (exported from supabase_migrations.schema_migrations).
create table if not exists private.stripe_webhook_secrets (
  destination_id text primary key,
  name text not null,
  url_host text not null,
  signing_secret text not null,
  livemode boolean not null default false,
  created_at timestamptz not null default now()
);
alter table private.stripe_webhook_secrets enable row level security;

CREATE OR REPLACE FUNCTION public.server_webhook_secrets(p_secret text, p_livemode boolean)
 RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  return coalesce((select array_agg(signing_secret) from private.stripe_webhook_secrets where livemode = p_livemode), '{}');
end $function$;

CREATE OR REPLACE FUNCTION public.server_save_webhook_secret(p_secret text, p_destination text, p_name text, p_host text, p_signing_secret text, p_livemode boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  if p_livemode then raise exception 'Live secrets belong in environment variables'; end if;
  insert into private.stripe_webhook_secrets (destination_id, name, url_host, signing_secret, livemode)
  values (p_destination, p_name, p_host, p_signing_secret, p_livemode)
  on conflict (destination_id) do update set signing_secret = excluded.signing_secret, name = excluded.name, url_host = excluded.url_host;
end $function$;

CREATE OR REPLACE FUNCTION public.server_webhook_destinations(p_secret text, p_host text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('id', destination_id, 'name', name)) from private.stripe_webhook_secrets where url_host = p_host and not livemode), '[]');
end $function$;

CREATE OR REPLACE FUNCTION public.server_recent_events(p_secret text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'type', type, 'at', processed_at) order by processed_at desc)
    from (select * from private.stripe_events order by processed_at desc limit 20) e), '[]');
end $function$;
