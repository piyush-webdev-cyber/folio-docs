begin;

create or replace function public.permanently_delete_document(doc_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.documents
  where id = doc_id and owner_id = (select auth.uid()) and is_deleted;
  if not found then
    raise exception 'Only the owner can permanently delete a document in Trash'
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.permanently_delete_document(uuid) from public, anon;
grant execute on function public.permanently_delete_document(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
