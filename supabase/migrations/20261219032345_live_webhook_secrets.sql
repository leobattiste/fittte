-- Applied to production as migration 20261219032345 "live_webhook_secrets" (exported from supabase_migrations.schema_migrations).
CREATE OR REPLACE FUNCTION public.server_save_webhook_secret(p_secret text, p_destination text, p_name text, p_host text, p_signing_secret text, p_livemode boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  insert into private.stripe_webhook_secrets (destination_id, name, url_host, signing_secret, livemode)
  values (p_destination, p_name, p_host, p_signing_secret, p_livemode)
  on conflict (destination_id) do update set signing_secret = excluded.signing_secret, name = excluded.name, url_host = excluded.url_host, livemode = excluded.livemode;
end $function$;

DROP FUNCTION IF EXISTS public.server_webhook_destinations(text, text);
CREATE OR REPLACE FUNCTION public.server_webhook_destinations(p_secret text, p_host text, p_livemode boolean)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('id', destination_id, 'name', name)) from private.stripe_webhook_secrets where url_host = p_host and livemode = p_livemode), '[]');
end $function$;
