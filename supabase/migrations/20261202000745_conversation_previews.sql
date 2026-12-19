-- Applied to production as migration 20261202000745 "conversation_previews" (exported from supabase_migrations.schema_migrations).
drop function public.my_conversations();
create function public.my_conversations()
returns table (id uuid, role text, peer_id uuid, peer_name text, peer_photo text, unread int,
               last_at timestamptz, last_body text, last_sender text)
language sql stable security definer set search_path = public as $$
  select c.id,
    case when c.member_id = auth.uid() then 'member' else 'fellow' end,
    case when c.member_id = auth.uid() then c.fellow_id else c.member_id end,
    display_name(case when c.member_id = auth.uid() then c.fellow_id else c.member_id end),
    case when c.member_id = auth.uid() then (select photo_url from fellows where id = c.fellow_id) end,
    (select count(*) from messages m where m.conversation_id = c.id and m.read_at is null
       and m.sender_id is distinct from auth.uid() and m.sender_id is not null)::int,
    l.created_at, l.body,
    case when l.sender_id is null then 'system' when l.sender_id = auth.uid() then 'me' else 'them' end
  from conversations c
  left join lateral (select m.body, m.created_at, m.sender_id from messages m
                     where m.conversation_id = c.id order by m.created_at desc limit 1) l on true
  where auth.uid() in (c.member_id, c.fellow_id)
  order by l.created_at desc nulls last;
$$;
revoke execute on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;
