begin;

-- INSERT ... RETURNING must be able to read the new row before a table
-- lookup in the stable role function can see it.
drop policy if exists document_read on public.documents;
create policy document_read on public.documents for select to authenticated
using (owner_id = (select auth.uid()) or public.document_role(id) is not null);

drop policy if exists document_create on public.documents;
create policy document_create on public.documents for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and not is_deleted
  and version = 0
  and y_state is null
);

commit;
