begin;

-- Private Realtime topics are named folio:<document UUID>.
-- active_document_role checks the caller's current document access.
create function public.folio_realtime_role(topic text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when topic ~ '^folio:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.active_document_role(substring(topic from 7)::uuid)
    else null
  end;
$$;
revoke all on function public.folio_realtime_role(text) from public, anon;
grant execute on function public.folio_realtime_role(text) to authenticated;

create policy folio_broadcast_read on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and public.folio_realtime_role((select realtime.topic())) in ('owner', 'editor', 'viewer')
);
create policy folio_broadcast_write on realtime.messages for insert to authenticated
with check (
  extension = 'broadcast'
  and public.folio_realtime_role((select realtime.topic())) in ('owner', 'editor')
);

commit;
