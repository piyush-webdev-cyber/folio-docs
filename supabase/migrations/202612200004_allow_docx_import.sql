begin;

update storage.buckets
set allowed_mime_types = array[
  'text/plain',
  'text/markdown',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]
where id = 'document-imports';

commit;
