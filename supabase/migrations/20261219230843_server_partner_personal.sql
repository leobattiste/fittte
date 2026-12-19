-- Personal details from the partner application, used only to prefill the partner's Stripe account
-- so onboarding asks for less. Server-only (service_role + server secret).
create or replace function public.server_partner_personal(p_secret text, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object(
      'fullName', a.draft->'personal'->>'fullName',
      'birthdate', a.draft->'personal'->>'birthdate',
      'phone', a.draft->'personal'->>'phone',
      'city', a.draft->'personal'->>'city',
      'state', a.draft->'personal'->>'state')
    from private.partner_applications a where a.user_id = p_user);
end $$;
revoke all on function public.server_partner_personal(text, uuid) from public, anon, authenticated;
grant execute on function public.server_partner_personal(text, uuid) to service_role;
