begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000001', 'owner@example.test', '{}'),
 ('00000000-0000-4000-8000-000000000002', 'viewer@example.test', '{}'),
 ('00000000-0000-4000-8000-000000000003', 'editor@example.test', '{}'),
 ('00000000-0000-4000-8000-000000000004', 'other@example.test', '{}');
insert into public.documents(id, owner_id, title)
values ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Test');
insert into public.document_collaborators(document_id, user_id, permission) values
 ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'viewer'),
 ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'editor');
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000002';
select is((select count(*) from public.documents), 1::bigint, 'viewer can read');
select throws_ok($$select public.save_document('10000000-0000-4000-8000-000000000001', '{"type":"doc"}', 0)$$, '42501', 'Access denied', 'viewer cannot save');
select throws_ok($$select public.share_document('10000000-0000-4000-8000-000000000001', 'other@example.test', 'editor')$$, '42501', 'Access denied', 'viewer cannot share');
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000003';
select is(public.save_document('10000000-0000-4000-8000-000000000001', '{"type":"doc","content":[{"type":"paragraph"}]}', 0), 1::bigint, 'editor can save');
select throws_ok($$select public.save_document('10000000-0000-4000-8000-000000000001', '{"type":"doc"}', 0)$$, 'P0001', 'Document changed or requires collaboration server', 'stale save rejected');
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000004';
select is((select count(*) from public.documents), 0::bigint, 'outsider cannot read');
select throws_ok($$select public.save_document('10000000-0000-4000-8000-000000000001', '{"type":"doc"}', 1)$$, '42501', 'Access denied', 'outsider cannot save');
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000001';
select lives_ok($$select public.share_document('10000000-0000-4000-8000-000000000001', 'other@example.test', 'viewer')$$, 'owner can share');
select lives_ok($$insert into public.documents(owner_id, title)
  values ('00000000-0000-4000-8000-000000000001', 'New document') returning id$$, 'owner can create and return a document');
select throws_ok($$select public.permanently_delete_document('10000000-0000-4000-8000-000000000001')$$,
  '42501', 'Only the owner can permanently delete a document in Trash', 'active document cannot be permanently deleted');
select public.set_document_deleted('10000000-0000-4000-8000-000000000001', true);
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000003';
select throws_ok($$select public.permanently_delete_document('10000000-0000-4000-8000-000000000001')$$,
  '42501', 'Only the owner can permanently delete a document in Trash', 'editor cannot permanently delete');
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000001';
select lives_ok($$select public.permanently_delete_document('10000000-0000-4000-8000-000000000001')$$, 'owner can permanently delete trashed document');
select is((select count(*) from public.documents where id = '10000000-0000-4000-8000-000000000001'), 0::bigint, 'document is gone');
select is((select count(*) from public.document_collaborators where document_id = '10000000-0000-4000-8000-000000000001'), 0::bigint, 'collaborator access is gone');
select * from finish();
rollback;
