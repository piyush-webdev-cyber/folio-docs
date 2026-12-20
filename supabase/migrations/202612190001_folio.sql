begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);
create unique index profiles_email_lower_idx on public.profiles (lower(email));

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled document' check (char_length(title) between 1 and 200),
  content jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  is_deleted boolean not null default false,
  version bigint not null default 0,
  y_state text,
  collaboration_enabled boolean generated always as (y_state is not null) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_owner_updated_idx on public.documents(owner_id, updated_at desc);
create table public.document_collaborators (
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  permission text not null check (permission in ('viewer', 'editor')),
  created_at timestamptz not null default now(),
  primary key (document_id, user_id)
);
create index collaborators_user_idx on public.document_collaborators(user_id, document_id);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, email, full_name, avatar_url)
  values (new.id, coalesce(new.email, ''), new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'avatar_url');
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();
insert into public.profiles(id, email, full_name, avatar_url)
select id, coalesce(email, ''), raw_user_meta_data->>'full_name', raw_user_meta_data->>'avatar_url'
from auth.users on conflict (id) do nothing;

create function public.document_role(doc_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when d.owner_id = (select auth.uid()) then 'owner'
    else (select c.permission from public.document_collaborators c
          where c.document_id = d.id and c.user_id = (select auth.uid()) and not d.is_deleted)
    end
  from public.documents d where d.id = doc_id;
$$;
create function public.active_document_role(doc_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select public.document_role(d.id) from public.documents d where d.id = doc_id and not d.is_deleted;
$$;
create function public.touch_document() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.title is distinct from old.title or new.content is distinct from old.content
     or new.is_deleted is distinct from old.is_deleted or new.version is distinct from old.version then
    new.updated_at = now();
  else
    new.updated_at = old.updated_at;
  end if;
  return new;
end;
$$;
create trigger document_updated before update on public.documents
for each row execute function public.touch_document();

alter table public.profiles enable row level security;
alter table public.documents enable row level security;
alter table public.document_collaborators enable row level security;
create policy profile_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy document_read on public.documents for select to authenticated
using (owner_id = (select auth.uid()) or public.document_role(id) is not null);
create policy document_create on public.documents for insert to authenticated
with check (owner_id = (select auth.uid()) and not is_deleted and version = 0 and y_state is null);
create policy document_rename on public.documents for update to authenticated
using (not is_deleted and public.document_role(id) in ('owner', 'editor'))
with check (not is_deleted and public.document_role(id) in ('owner', 'editor'));
create policy collaborator_read on public.document_collaborators for select to authenticated
using (public.document_role(document_id) = 'owner' or user_id = (select auth.uid()));

revoke all on public.profiles, public.documents, public.document_collaborators from anon, authenticated;
grant select on public.profiles, public.document_collaborators to authenticated;
grant select (id, title, content, owner_id, is_deleted, version, collaboration_enabled, created_at, updated_at)
  on public.documents to authenticated;
grant insert (title, owner_id, content) on public.documents to authenticated;
grant update (title) on public.documents to authenticated;
grant all on public.profiles, public.documents, public.document_collaborators to service_role;

create function public.save_document(doc_id uuid, body jsonb, expected_version bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare next_version bigint;
begin
  if public.document_role(doc_id) not in ('owner', 'editor') or public.document_role(doc_id) is null then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if body->>'type' is distinct from 'doc' or octet_length(body::text) > 5000000 then
    raise exception 'Invalid document';
  end if;
  update public.documents set content = body, version = version + 1
  where id = doc_id and not is_deleted and version = expected_version and y_state is null
  returning version into next_version;
  if next_version is null then raise exception 'Document changed or requires collaboration server'; end if;
  return next_version;
end;
$$;
create function public.set_document_deleted(doc_id uuid, deleted boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.document_role(doc_id) is distinct from 'owner' then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  update public.documents set is_deleted = deleted where id = doc_id;
end;
$$;
create function public.share_document(doc_id uuid, invite_email text, access_level text) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if public.document_role(doc_id) is distinct from 'owner' or
     exists (select 1 from public.documents where id = doc_id and is_deleted) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if access_level not in ('viewer', 'editor') or access_level is null then raise exception 'Invalid permission'; end if;
  select id into target from public.profiles where lower(email) = lower(trim(invite_email));
  if target is null then raise exception 'No registered user with that email'; end if;
  if target = (select auth.uid()) then raise exception 'You already own this document'; end if;
  insert into public.document_collaborators(document_id, user_id, permission) values (doc_id, target, access_level)
  on conflict (document_id, user_id) do update set permission = excluded.permission;
end;
$$;
create function public.remove_document_collaborator(doc_id uuid, target_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.document_role(doc_id) is distinct from 'owner' then raise exception 'Access denied' using errcode = '42501'; end if;
  delete from public.document_collaborators where document_id = doc_id and user_id = target_id;
end;
$$;
create function public.list_document_collaborators(doc_id uuid)
returns table(user_id uuid, email text, full_name text, permission text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.document_role(doc_id) is null then raise exception 'Access denied' using errcode = '42501'; end if;
  return query select p.id, p.email, p.full_name, c.permission
  from public.document_collaborators c join public.profiles p on p.id = c.user_id
  where c.document_id = doc_id;
end;
$$;
create function public.document_owner_names()
returns table(document_id uuid, owner_name text)
language sql stable security definer set search_path = '' as $$
  select d.id, coalesce(nullif(p.full_name, ''), p.email)
  from public.documents d join public.profiles p on p.id = d.owner_id
  where public.document_role(d.id) is not null;
$$;
revoke all on function public.document_owner_names() from public, anon;
grant execute on function public.document_owner_names() to authenticated;
revoke all on function public.document_role(uuid), public.save_document(uuid,jsonb,bigint),
  public.set_document_deleted(uuid,boolean), public.share_document(uuid,text,text),
  public.remove_document_collaborator(uuid,uuid), public.list_document_collaborators(uuid) from public, anon;
grant execute on function public.document_role(uuid), public.save_document(uuid,jsonb,bigint),
  public.set_document_deleted(uuid,boolean), public.share_document(uuid,text,text),
  public.remove_document_collaborator(uuid,uuid), public.list_document_collaborators(uuid) to authenticated;
revoke all on function public.active_document_role(uuid) from public, anon;
grant execute on function public.active_document_role(uuid) to authenticated;

create function public.store_collaborative_document(doc_id uuid, body jsonb, state text)
returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare saved_at timestamptz;
begin
  update public.documents set content = body, y_state = state, version = version + 1
  where id = doc_id and not is_deleted and y_state is not null
  returning updated_at into saved_at;
  if saved_at is null then raise exception 'Document unavailable'; end if;
  return saved_at;
end;
$$;
revoke all on function public.store_collaborative_document(uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.store_collaborative_document(uuid,jsonb,text) to service_role;

-- Attachments are private and scoped to the uploader's folder.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('document-imports', 'document-imports', false, 2097152, array['text/plain','text/markdown'])
on conflict (id) do nothing;
create policy import_upload on storage.objects for insert to authenticated
with check (bucket_id = 'document-imports' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy import_read on storage.objects for select to authenticated
using (bucket_id = 'document-imports' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy import_delete on storage.objects for delete to authenticated
using (bucket_id = 'document-imports' and (storage.foldername(name))[1] = (select auth.uid())::text);
commit;
