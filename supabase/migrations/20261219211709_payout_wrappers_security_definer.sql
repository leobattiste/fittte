-- These wrappers call private.stripe_* helpers. They ran as the caller, which worked only while the
-- public roles could reach the helpers. Run them as the owner; execute stays limited to service_role.
alter function public.server_payout_account(text, uuid, boolean) security definer;
alter function public.server_set_payout_account(text, uuid, text, boolean, boolean) security definer;
alter function public.server_payout_owner(text, text, boolean) security definer;
alter function public.server_update_account_status(text, text, boolean, boolean) security definer;
revoke all on function private.stripe_payout_account(text, uuid, boolean) from public, anon, authenticated;
revoke all on function private.stripe_set_payout_account(text, uuid, text, boolean, boolean) from public, anon, authenticated;
revoke all on function private.stripe_payout_owner(text, text, boolean) from public, anon, authenticated;
revoke all on function private.stripe_update_account_status(text, text, boolean, boolean) from public, anon, authenticated;
