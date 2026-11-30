create table public.required_documents (
  key text primary key,
  label text not null,
  accepted_types text[] not null,
  max_size_bytes integer not null default 5242880,
  required boolean not null default true,
  sort_order integer not null unique,
  constraint required_documents_key_format check (key ~ '^[a-z][a-z0-9_]*$'),
  constraint required_documents_size_positive check (max_size_bytes between 1 and 5242880),
  constraint required_documents_types_nonempty check (cardinality(accepted_types) > 0)
);

alter table public.required_documents enable row level security;
create policy required_documents_select_authenticated on public.required_documents
for select to authenticated using (true);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'applications'
  ) then
    alter publication supabase_realtime add table public.applications;
  end if;
end;
$$;

insert into public.required_documents (key, label, accepted_types, max_size_bytes, required, sort_order)
values
  ('photo', 'Passport-size photo', array['image/jpeg', 'image/png'], 5242880, true, 1),
  ('aadhaar', 'Aadhaar card', array['application/pdf', 'image/jpeg', 'image/png'], 5242880, true, 2),
  ('pan', 'PAN card', array['application/pdf', 'image/jpeg', 'image/png'], 5242880, true, 3),
  ('passport', 'Passport', array['application/pdf', 'image/jpeg', 'image/png'], 5242880, false, 4),
  ('bank_proof', 'Bank proof', array['application/pdf', 'image/jpeg', 'image/png'], 5242880, true, 5),
  ('tenth_certificate', '10th certificate', array['application/pdf', 'image/jpeg', 'image/png'], 5242880, true, 6),
  ('twelfth_certificate', '12th certificate', array['application/pdf', 'image/jpeg', 'image/png'], 5242880, true, 7),
  ('graduation_certificate', 'Graduation certificate', array['application/pdf', 'image/jpeg', 'image/png'], 5242880, false, 8),
  ('resume', 'Resume', array['application/pdf'], 5242880, false, 9)
on conflict (key) do update
set label = excluded.label,
    accepted_types = excluded.accepted_types,
    max_size_bytes = excluded.max_size_bytes,
    required = excluded.required,
    sort_order = excluded.sort_order;

alter table public.applications
  add column progress jsonb not null default '{"personal":false,"review":false}'::jsonb,
  add column passport_expiry date;

alter table public.application_documents
  add column doc_key text,
  add column original_name text,
  add column content_type text,
  add column byte_size bigint,
  add column file_sha256 text,
  add column reviewer_comment text;

alter table public.application_documents
  add constraint application_documents_doc_key_fk
  foreign key (doc_key) references public.required_documents(key);
alter table public.application_documents
  add constraint application_documents_byte_size_positive
  check (byte_size is null or byte_size between 1 and 5242880);
alter table public.application_documents
  add constraint application_documents_sha256_format
  check (file_sha256 is null or file_sha256 ~ '^[a-f0-9]{64}$');

create unique index application_documents_one_active_key_idx
  on public.application_documents (application_id, doc_key)
  where doc_key is not null and status <> 'superseded';

drop policy application_documents_insert_own on public.application_documents;
drop policy application_documents_verify on public.application_documents;
drop policy application_documents_super_admin_update on public.application_documents;
drop policy application_documents_super_admin_delete on public.application_documents;

create or replace function public.guard_application_document_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if public.current_role() = 'verification_officer'
    and (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception using
      errcode = '42501',
      message = 'Verification officers may only update document status';
  end if;
  if public.current_role() = 'applicant'
    and (
      new.status <> 'superseded'
      or old.status = 'superseded'
      or new.application_id <> old.application_id
      or new.doc_type <> old.doc_type
      or new.storage_path <> old.storage_path
      or new.doc_key is distinct from old.doc_key
      or new.original_name is distinct from old.original_name
      or new.content_type is distinct from old.content_type
      or new.byte_size is distinct from old.byte_size
      or new.file_sha256 is distinct from old.file_sha256
      or new.reviewer_comment is distinct from old.reviewer_comment
      or new.consent_id is distinct from old.consent_id
      or new.uploaded_at <> old.uploaded_at
    ) then
    raise exception using errcode = '42501', message = 'Applicants may only supersede their own document rows';
  end if;
  return new;
end;
$$;

drop policy application_docs_owner_insert on storage.objects;
drop policy application_docs_owner_read on storage.objects;

create function public.register_application_document(
  p_application_id uuid,
  p_document_key text,
  p_object_path text,
  p_upload_name text,
  p_upload_type text,
  p_upload_size bigint,
  p_upload_sha256 text
)
returns uuid
language plpgsql
security definer
set search_path = public, storage, pg_temp
as $$
declare
  actor_id uuid := auth.uid();
  document_kind public.doc_type;
  document_id uuid;
begin
  if actor_id is null or public.current_role() <> 'applicant' then
    raise exception using errcode = '42501', message = 'Applicant authentication is required';
  end if;
  if not exists (
    select 1 from public.applications a
    where a.id = p_application_id
      and a.applicant_id = actor_id
      and a.status in ('registered', 'needs_correction')
  ) then
    raise exception using errcode = '42501', message = 'Application is not editable by this applicant';
  end if;
  if not exists (
    select 1 from public.required_documents rd
    where rd.key = p_document_key
      and p_upload_type = any(rd.accepted_types)
      and p_upload_size between 1 and rd.max_size_bytes
  ) then
    raise exception using errcode = '23514', message = 'File does not meet the configured document requirements';
  end if;
  if p_object_path !~ ('^' || actor_id::text || '/' || p_application_id::text || '/' || p_document_key || '/[0-9a-f-]{36}\.(pdf|jpg|png)$')
    or p_upload_sha256 !~ '^[a-f0-9]{64}$'
    or nullif(btrim(p_upload_name), '') is null then
    raise exception using errcode = '23514', message = 'Document metadata is invalid';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'application-docs'
      and o.name = p_object_path
  ) then
    raise exception using errcode = '23503', message = 'Uploaded document object was not found';
  end if;

  document_kind := case p_document_key
    when 'photo' then 'photo'::public.doc_type
    when 'aadhaar' then 'aadhaar'::public.doc_type
    when 'pan' then 'pan'::public.doc_type
    when 'passport' then 'passport'::public.doc_type
    when 'bank_proof' then 'bank_proof'::public.doc_type
    else 'education'::public.doc_type
  end;

  update public.application_documents
  set status = 'superseded'
  where application_id = p_application_id
    and doc_key = p_document_key
    and status <> 'superseded';

  insert into public.application_documents (
    application_id, doc_type, storage_path, doc_key, original_name,
    content_type, byte_size, file_sha256, status
  )
  values (
    p_application_id, document_kind, p_object_path, p_document_key, p_upload_name,
    p_upload_type, p_upload_size, p_upload_sha256, 'pending'
  )
  returning id into document_id;
  update public.application_corrections
  set resolved_at = now()
  where application_id = p_application_id
    and item_key = 'document.' || p_document_key
    and resolved_at is null;
  return document_id;
end;
$$;
revoke all on function public.register_application_document(uuid, text, text, text, text, bigint, text)
  from public, anon;
grant execute on function public.register_application_document(uuid, text, text, text, text, bigint, text)
  to authenticated;

create function public.admin_enroll_application(
  p_application_id uuid,
  p_member_role public.app_role
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  applicant_id uuid;
  enrollment_id uuid;
begin
  if auth.uid() is null or public.current_role() not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'An administrator role is required';
  end if;
  if p_member_role not in ('student', 'intern', 'contract_member', 'staff', 'consultant') then
    raise exception using errcode = '23514', message = 'The selected enrollment role is not permitted';
  end if;
  select a.applicant_id into applicant_id
  from public.applications a
  where a.id = p_application_id
    and a.status = 'manually_verified'
    and a.applicant_id <> auth.uid()
  for update;
  if not found then
    raise exception using errcode = '23514', message = 'Only manually verified applications can be enrolled';
  end if;
  insert into public.enrollments (application_id, member_id, enrolled_by)
  values (p_application_id, applicant_id, auth.uid())
  returning id into enrollment_id;
  update public.profiles set role = p_member_role where id = applicant_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Applicant profile was not found';
  end if;
  perform public.transition_application_status(
    p_application_id,
    'enrolled',
    'Applicant enrolled with role ' || p_member_role::text
  );
  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'application.enrolled', 'application', p_application_id,
    jsonb_build_object('member_id', applicant_id, 'role', p_member_role));
  return enrollment_id;
end;
$$;
revoke all on function public.admin_enroll_application(uuid, public.app_role) from public, anon;
grant execute on function public.admin_enroll_application(uuid, public.app_role) to authenticated;

create function public.admin_record_physical_verification(
  p_application_id uuid,
  p_sets_checklist jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  enrollment_id uuid;
  photo_storage_path text;
  document_storage_paths text[];
  verification_id uuid;
  configured_count integer;
begin
  if auth.uid() is null or public.current_role() not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'An administrator role is required';
  end if;
  select e.id into enrollment_id
  from public.enrollments e
  join public.applications a on a.id = e.application_id
  where a.id = p_application_id and a.status = 'enrolled'
    and a.applicant_id <> auth.uid()
  for update of e;
  if not found then
    raise exception using errcode = '23514', message = 'Only enrolled applicants can receive physical verification';
  end if;
  select count(*) into configured_count from public.verification_set_labels;
  if coalesce(jsonb_typeof(p_sets_checklist), '') <> 'object' then
    raise exception using errcode = '23514', message = 'Physical verification results must be an object';
  end if;
  if configured_count <> 3
    or (select count(*) from jsonb_object_keys(p_sets_checklist)) <> configured_count
    or not (p_sets_checklist ?& array(select label from public.verification_set_labels))
    or exists (
      select 1 from jsonb_each(p_sets_checklist) as item(key, value)
      where item.value <> 'true'::jsonb
    ) then
    raise exception using errcode = '23514', message = 'All three configured physical verification sets must pass';
  end if;
  select d.storage_path into photo_storage_path
  from public.application_documents d
  where d.application_id = p_application_id
    and d.doc_key = 'photo'
    and d.status <> 'superseded'
  order by d.uploaded_at desc
  limit 1;
  if photo_storage_path is null then
    raise exception using errcode = '23514', message = 'The applicant photo is required for physical verification';
  end if;
  select array_agg(d.storage_path order by d.uploaded_at)
  into document_storage_paths
  from public.application_documents d
  where d.application_id = p_application_id and d.status <> 'superseded';
  if coalesce(cardinality(document_storage_paths), 0) = 0 then
    raise exception using errcode = '23514', message = 'At least one applicant document is required for physical verification';
  end if;
  insert into public.physical_verifications (
    enrollment_id, photo_path, file_paths, sets_checklist, verified_by
  )
  values (
    enrollment_id, photo_storage_path, document_storage_paths, p_sets_checklist, auth.uid()
  )
  returning id into verification_id;
  perform public.transition_application_status(
    p_application_id,
    'physically_verified',
    'Physical verification of originals passed'
  );
  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'application.physical_verification', 'application', p_application_id,
    jsonb_build_object('verification_id', verification_id, 'sets_checklist', p_sets_checklist));
  return verification_id;
end;
$$;
revoke all on function public.admin_record_physical_verification(uuid, jsonb) from public, anon;
grant execute on function public.admin_record_physical_verification(uuid, jsonb) to authenticated;

create function public.admin_generate_application_id(p_application_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  enrollment_row public.enrollments%rowtype;
  card_id uuid;
begin
  if auth.uid() is null or public.current_role() not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'An administrator role is required';
  end if;
  select e.* into enrollment_row
  from public.enrollments e
  join public.applications a on a.id = e.application_id
  where a.id = p_application_id and a.status = 'physically_verified'
    and a.applicant_id <> auth.uid()
  for update of e;
  if not found then
    raise exception using errcode = '23514', message = 'Only physically verified applicants can receive an ID';
  end if;
  insert into public.id_cards (member_id, enrollment_id, id_number, issued_by)
  values (enrollment_row.member_id, enrollment_row.id, public.generate_id_number(), auth.uid())
  returning id into card_id;
  perform public.transition_application_status(
    p_application_id,
    'id_generated',
    'Member ID generated'
  );
  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'application.id_generated', 'application', p_application_id,
    jsonb_build_object('id_card_id', card_id));
  return card_id;
end;
$$;
revoke all on function public.admin_generate_application_id(uuid) from public, anon;
grant execute on function public.admin_generate_application_id(uuid) to authenticated;

create function public.admin_assign_application_batch(
  p_application_id uuid,
  p_batch_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  member_profile_id uuid;
  batch_capacity integer;
  batch_state public.batch_status;
  assigned_count integer;
begin
  if auth.uid() is null or public.current_role() not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'An administrator role is required';
  end if;
  select e.member_id into member_profile_id
  from public.enrollments e
  join public.applications a on a.id = e.application_id
  where a.id = p_application_id and a.status = 'id_generated'
    and a.applicant_id <> auth.uid()
  for update of e;
  if not found then
    raise exception using errcode = '23514', message = 'Only members with a generated ID can be assigned to a batch';
  end if;
  select b.capacity, b.status into batch_capacity, batch_state
  from public.batches b where b.id = p_batch_id for update;
  if not found or batch_state not in ('forming', 'active') then
    raise exception using errcode = '23514', message = 'The selected batch is unavailable';
  end if;
  select count(*) into assigned_count from public.batch_members where batch_id = p_batch_id;
  if batch_capacity is not null and assigned_count >= batch_capacity then
    raise exception using errcode = '23514', message = 'The selected batch is at capacity';
  end if;
  insert into public.batch_members (batch_id, member_id)
  values (p_batch_id, member_profile_id);
  perform public.transition_application_status(
    p_application_id,
    'active_in_batch',
    'Assigned to batch ' || p_batch_id::text
  );
  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'application.batch_assigned', 'application', p_application_id,
    jsonb_build_object('batch_id', p_batch_id, 'member_id', member_profile_id));
end;
$$;
revoke all on function public.admin_assign_application_batch(uuid, uuid) from public, anon;
grant execute on function public.admin_assign_application_batch(uuid, uuid) to authenticated;

create function public.supersede_application_document(document_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  document_path text;
begin
  update public.application_documents d
  set status = 'superseded'
  from public.applications a
  where d.id = document_id
    and a.id = d.application_id
    and a.applicant_id = auth.uid()
    and public.current_role() = 'applicant'
    and a.status in ('registered', 'needs_correction')
    and d.status <> 'superseded'
    and left(d.storage_path, length(auth.uid()::text || '/' || a.id::text || '/' || d.doc_key || '/'))
      = auth.uid()::text || '/' || a.id::text || '/' || d.doc_key || '/'
  returning d.storage_path into document_path;
  if not found then
    raise exception using errcode = '42501', message = 'Document cannot be removed';
  end if;
  return document_path;
end;
$$;
revoke all on function public.supersede_application_document(uuid) from public, anon;
grant execute on function public.supersede_application_document(uuid) to authenticated;

alter table public.verification_reviews
  add column checklist_results jsonb not null default '{}'::jsonb,
  add column checklist_reasons jsonb not null default '{}'::jsonb,
  add column correction_items jsonb not null default '[]'::jsonb,
  add column is_draft boolean not null default false;
drop policy verification_reviews_select on public.verification_reviews;
create policy verification_reviews_select on public.verification_reviews
for select to authenticated
using (
  reviewer_id = auth.uid()
  or (
    public.current_role() in ('verification_officer', 'admin', 'super_admin')
    and exists (
      select 1 from public.applications a
      where a.id = application_id and a.applicant_id <> auth.uid()
    )
  )
);
drop policy verification_reviews_insert on public.verification_reviews;
create policy verification_reviews_insert on public.verification_reviews
for insert to authenticated
with check (
  reviewer_id = auth.uid()
  and public.current_role() in ('verification_officer', 'admin', 'super_admin')
  and exists (
    select 1 from public.applications a
    where a.id = application_id
      and a.status = 'under_review'
      and a.applicant_id <> auth.uid()
  )
);

create table public.application_corrections (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  item_key text not null,
  applicant_comment text not null,
  reviewer_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint application_corrections_key_format check (item_key ~ '^(personal\.[a-z_]+|document\.[a-z][a-z0-9_]*)$'),
  constraint application_corrections_comment_nonempty check (length(btrim(applicant_comment)) > 0)
);
create index application_corrections_application_id_idx on public.application_corrections(application_id);
create unique index application_corrections_unresolved_item_idx
  on public.application_corrections(application_id, item_key)
  where resolved_at is null;
alter table public.application_corrections enable row level security;
create policy application_corrections_select on public.application_corrections
for select to authenticated
using (
  exists (
    select 1 from public.applications a
    where a.id = application_id
      and (a.applicant_id = auth.uid() or public.current_role() in ('verification_officer', 'admin', 'super_admin'))
  )
);
create policy application_corrections_insert_staff on public.application_corrections
for insert to authenticated
with check (
  reviewer_id = auth.uid()
  and public.current_role() in ('verification_officer', 'admin', 'super_admin')
  and exists (
    select 1 from public.applications a
    where a.id = application_id
      and a.status = 'under_review'
      and a.applicant_id <> auth.uid()
  )
);

create function public.resolve_application_correction(p_application_id uuid, p_item_key text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.applications a
    where a.id = p_application_id
      and a.applicant_id = auth.uid()
      and a.status = 'needs_correction'
      and public.current_role() = 'applicant'
  ) then
    raise exception using errcode = '42501', message = 'Application corrections cannot be resolved by this user';
  end if;
  update public.application_corrections
  set resolved_at = now()
  where application_id = p_application_id
    and item_key = p_item_key
    and resolved_at is null;
end;
$$;
revoke all on function public.resolve_application_correction(uuid, text) from public, anon;
grant execute on function public.resolve_application_correction(uuid, text) to authenticated;

create function public.review_application_document(
  p_document_id uuid,
  p_result public.doc_status,
  p_comment text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  app_id uuid;
  app_owner uuid;
  document_key text;
begin
  if auth.uid() is null or public.current_role() not in ('verification_officer', 'admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'A verification role is required';
  end if;
  if p_result not in ('verified', 'rejected') then
    raise exception using errcode = '23514', message = 'Unsupported document verification result';
  end if;
  if p_result = 'rejected' and nullif(btrim(p_comment), '') is null then
    raise exception using errcode = '23514', message = 'A reason is required for a document failure';
  end if;

  select d.application_id, a.applicant_id, d.doc_key
  into app_id, app_owner, document_key
  from public.application_documents d
  join public.applications a on a.id = d.application_id
  where d.id = p_document_id
    and d.status <> 'superseded'
  for update of d;
  if not found or app_owner = auth.uid() then
    raise exception using errcode = '42501', message = 'Document review is not authorized';
  end if;
  if not exists (
    select 1 from public.applications a
    where a.id = app_id and a.status = 'under_review'
  ) then
    raise exception using errcode = '23514', message = 'Only applications under review may have document decisions';
  end if;

  update public.application_documents
  set status = p_result,
      reviewer_comment = nullif(btrim(p_comment), '')
  where id = p_document_id;
  if p_result = 'rejected' then
    insert into public.application_corrections (application_id, item_key, applicant_comment, reviewer_id)
    values (app_id, 'document.' || document_key, btrim(p_comment), auth.uid())
    on conflict (application_id, item_key) where resolved_at is null
    do update set applicant_comment = excluded.applicant_comment,
      reviewer_id = excluded.reviewer_id,
      created_at = now();
  else
    update public.application_corrections
    set resolved_at = now()
    where application_id = app_id
      and item_key = 'document.' || document_key
      and resolved_at is null;
  end if;
end;
$$;
revoke all on function public.review_application_document(uuid, public.doc_status, text) from public, anon;
grant execute on function public.review_application_document(uuid, public.doc_status, text) to authenticated;

create table public.application_education (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  institution text not null,
  qualification text not null,
  completion_year integer not null,
  percentage numeric(5,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint application_education_year_range check (completion_year between 1950 and 2100),
  constraint application_education_percentage_range check (percentage is null or percentage between 0 and 100)
);
create index application_education_application_id_idx on public.application_education(application_id);
create trigger set_updated_at before update on public.application_education
for each row execute function public.set_updated_at();
alter table public.application_education enable row level security;
create policy application_education_select on public.application_education
for select to authenticated
using (
  exists (
    select 1 from public.applications a
    where a.id = application_id
      and (a.applicant_id = auth.uid() or public.is_verifier())
  )
);
create policy application_education_insert_own on public.application_education
for insert to authenticated
with check (
  exists (
    select 1 from public.applications a
    where a.id = application_id
      and a.applicant_id = auth.uid()
      and a.status in ('registered', 'needs_correction')
  )
);
create policy application_education_update_own on public.application_education
for update to authenticated
using (
  exists (
    select 1 from public.applications a
    where a.id = application_id
      and a.applicant_id = auth.uid()
      and a.status in ('registered', 'needs_correction')
  )
)
with check (
  exists (
    select 1 from public.applications a
    where a.id = application_id
      and a.applicant_id = auth.uid()
      and a.status in ('registered', 'needs_correction')
  )
);
create policy application_education_delete_own on public.application_education
for delete to authenticated
using (
  exists (
    select 1 from public.applications a
    where a.id = application_id
      and a.applicant_id = auth.uid()
      and a.status in ('registered', 'needs_correction')
  )
);
create policy application_education_admin_update on public.application_education
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

insert into public.feature_flags (key, enabled)
values ('verification_two_person_approval', false)
on conflict (key) do nothing;

create function public.verification_checklist_is_complete(checklist jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when coalesce(jsonb_typeof(checklist), '') <> 'object' then false
    else (select count(*) from jsonb_object_keys(checklist)) = 22
      and checklist ?& array[
        'required_documents_present',
        'files_readable',
        'images_unobstructed',
        'passport_expiry_checked',
        'no_duplicate_documents',
        'identity_name_matches',
        'identity_dob_matches',
        'identity_numbers_match',
        'cross_document_names',
        'cross_document_dob',
        'cross_document_photo',
        'format_hints_reviewed',
        'education_institutions',
        'education_years_percentages',
        'education_gaps',
        'duplicate_id_signal_reviewed',
        'duplicate_bank_signal_reviewed',
        'duplicate_contact_signal_reviewed',
        'duplicate_file_signal_reviewed',
        'bank_holder_matches',
        'bank_ifsc_matches',
        'decision_review_complete'
      ]
      and not exists (
        select 1 from jsonb_each(checklist) as item(key, value)
        where item.value not in ('true'::jsonb, '"pass"'::jsonb, '"not_applicable"'::jsonb)
      )
  end;
$$;
revoke all on function public.verification_checklist_is_complete(jsonb) from public, anon, authenticated;

create function public.audit_application_document_view(document_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  document_application uuid;
  document_owner uuid;
  actor_id uuid := auth.uid();
begin
  select d.application_id, a.applicant_id
  into document_application, document_owner
  from public.application_documents d
  join public.applications a on a.id = d.application_id
  where d.id = document_id;

  if not found or actor_id is null or (
    actor_id <> document_owner
    and public.current_role() not in ('verification_officer', 'admin', 'super_admin')
  ) then
    raise exception using errcode = '42501', message = 'Document view is not authorized';
  end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (actor_id, 'document_view', 'application_document', document_id,
    jsonb_build_object('application_id', document_application));
end;
$$;
revoke all on function public.audit_application_document_view(uuid) from public, anon;
grant execute on function public.audit_application_document_view(uuid) to authenticated;

create function public.audit_sensitive_reveal(application_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  owner_id uuid;
  actor_id uuid := auth.uid();
begin
  select applicant_id into owner_id
  from public.applications where id = application_id;

  if not found or actor_id is null or owner_id = actor_id
    or public.current_role() not in ('verification_officer', 'super_admin') then
    raise exception using errcode = '42501', message = 'Sensitive data reveal is not authorized';
  end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (actor_id, 'sensitive_data_reveal', 'application', application_id, '{}'::jsonb);
end;
$$;
revoke all on function public.audit_sensitive_reveal(uuid) from public, anon;
grant execute on function public.audit_sensitive_reveal(uuid) to authenticated;

create function public.application_duplicate_signals(p_application_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth, pg_temp
as $$
declare
  subject public.applications%rowtype;
  subject_email text;
  subject_phone text;
begin
  if auth.uid() is null or public.current_role() not in ('verification_officer', 'admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'A verification role is required';
  end if;
  select * into subject from public.applications where id = p_application_id;
  if not found or subject.applicant_id = auth.uid() then
    raise exception using errcode = '42501', message = 'Application signal access is not authorized';
  end if;
  select u.email, p.phone into subject_email, subject_phone
  from auth.users u join public.profiles p on p.id = u.id
  where u.id = subject.applicant_id;

  return jsonb_build_object(
    'same_id_and_name', exists (
      select 1 from public.applications other
      where other.id <> subject.id
        and other.full_name = subject.full_name
        and (
          (subject.pan_last4 is not null and other.pan_last4 = subject.pan_last4)
          or (subject.aadhaar_last4 is not null and other.aadhaar_last4 = subject.aadhaar_last4)
          or (subject.passport_last4 is not null and other.passport_last4 = subject.passport_last4)
        )
    ),
    'same_bank_and_name', subject.bank_last4 is not null and exists (
      select 1 from public.applications other
      where other.id <> subject.id
        and other.full_name = subject.full_name
        and other.bank_last4 = subject.bank_last4
    ),
    'same_phone', subject_phone is not null and exists (
      select 1 from public.profiles other
      where other.id <> subject.applicant_id and other.phone = subject_phone
    ),
    'same_email', subject_email is not null and exists (
      select 1 from auth.users other
      where other.id <> subject.applicant_id and lower(other.email) = lower(subject_email)
    ),
    'reused_document_file', exists (
      select 1 from public.application_documents document
      join public.application_documents other
        on other.file_sha256 = document.file_sha256
       and other.application_id <> document.application_id
      where document.application_id = subject.id
        and document.file_sha256 is not null
        and document.status <> 'superseded'
        and other.status <> 'superseded'
    )
  );
end;
$$;
revoke all on function public.application_duplicate_signals(uuid) from public, anon;
grant execute on function public.application_duplicate_signals(uuid) to authenticated;

alter function public.transition_application_status(uuid, public.application_status, text)
  rename to transition_application_status_legacy;
revoke all on function public.transition_application_status_legacy(uuid, public.application_status, text)
  from public, anon, authenticated;

create function public.guard_application_status_decision()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  transition_note text := current_setting('takshasila.transition_note', true);
begin
  if old.status = 'under_review' and new.status = 'waiting'
    and not exists (
      select 1 from public.verification_reviews vr
      where vr.application_id = old.id
        and vr.reviewer_id = auth.uid()
        and vr.decision = 'approved'
        and not vr.is_draft
        and public.verification_checklist_is_complete(vr.checklist)
        and public.verification_checklist_is_complete(vr.checklist_results)
    ) then
    raise exception using errcode = '23514', message = 'A complete approved verification checklist is required';
  end if;
  if old.status = 'under_review' and new.status in ('waiting', 'needs_correction', 'rejected') then
    if nullif(btrim(transition_note), '') is null then
      raise exception using errcode = '23514', message = 'A decision reason is required';
    end if;
    if old.applicant_id = auth.uid() then
      raise exception using errcode = '42501', message = 'Reviewers cannot decide their own application';
    end if;
    if new.status = 'waiting'
      and coalesce((select enabled from public.feature_flags where key = 'verification_two_person_approval'), false)
      and not exists (
        select 1 from public.verification_reviews vr
        where vr.application_id = old.id
          and vr.decision = 'approved'
          and vr.reviewer_id <> auth.uid()
          and not vr.is_draft
          and public.verification_checklist_is_complete(vr.checklist)
          and public.verification_checklist_is_complete(vr.checklist_results)
      ) then
      raise exception using errcode = '23514', message = 'A second reviewer approval is required';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_application_status_decision
before update of status on public.applications
for each row execute function public.guard_application_status_decision();

create function public.transition_application_status(
  app uuid,
  target public.application_status,
  note text
)
returns public.application_status
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_status public.application_status;
  owner_id uuid;
  actor_id uuid := auth.uid();
  actor_role public.app_role := public.current_role();
begin
  if actor_id is null or actor_role is null then
    raise exception using errcode = '42501', message = 'Authentication and profile are required';
  end if;

  select a.status, a.applicant_id into current_status, owner_id
  from public.applications a
  where a.id = app
    and (a.applicant_id = actor_id or actor_role in ('verification_officer', 'admin', 'super_admin'));
  if not found then
    raise exception using errcode = 'P0002', message = 'Application not found or access denied';
  end if;

  if current_status in ('registered', 'needs_correction')
    and target in ('application_submitted', 'under_review') then
    if not exists (
      select 1 from public.applications a
      where a.id = app
        and a.progress ->> 'personal' = 'true'
        and a.progress ->> 'review' = 'true'
    ) then
      raise exception using errcode = '23514', message = 'Personal details and application review must be complete';
    end if;
    if exists (
      select 1 from public.required_documents rd
      where rd.required
        and not exists (
          select 1 from public.application_documents d
          where d.application_id = app
            and d.doc_key = rd.key
            and d.status not in ('rejected', 'superseded')
        )
    ) then
      raise exception using errcode = '23514', message = 'All required documents must be uploaded';
    end if;
    if not exists (
      select 1 from public.consents c
      where c.user_id = owner_id
        and c.application_id = app
        and c.doc_type is null
        and c.consent_text_version = 'v1.0'
        and c.consent_text = 'I consent to the processing and verification of this application and confirm the submitted information is accurate.'
    ) then
      raise exception using errcode = '23514', message = 'Whole-application consent v1.0 is required';
    end if;
    if exists (
      select 1 from public.application_documents d
      where d.application_id = app
        and d.status not in ('rejected', 'superseded')
        and d.doc_key is not null
        and not exists (
          select 1 from public.consents c
          where c.user_id = owner_id
            and c.application_id = app
            and c.consent_text_version = 'v1.0'
            and c.consent_text = 'I consent to the processing and verification of my '
              || replace(d.doc_key, '_', ' ') || ' document.'
        )
    ) then
      raise exception using errcode = '23514', message = 'Per-document consent v1.0 is required for every uploaded document';
    end if;
  end if;
  if current_status = 'waiting' and target = 'manually_verified'
    and not exists (
      select 1 from public.verification_reviews vr
      where vr.application_id = app
        and vr.decision = 'approved'
        and not vr.is_draft
        and public.verification_checklist_is_complete(vr.checklist)
        and public.verification_checklist_is_complete(vr.checklist_results)
    ) then
    raise exception using errcode = '23514', message = 'A complete approved verification checklist is required before manual verification';
  end if;
  if current_status = 'needs_correction' and target = 'under_review'
    and exists (
      select 1 from public.application_corrections c
      where c.application_id = app and c.resolved_at is null
    ) then
    raise exception using errcode = '23514', message = 'Every reviewer-flagged correction must be resolved';
  end if;

  perform set_config('takshasila.transition_note', coalesce(note, ''), true);
  return public.transition_application_status_legacy(app, target, note);
end;
$$;
revoke all on function public.transition_application_status(uuid, public.application_status, text) from public, anon;
grant execute on function public.transition_application_status(uuid, public.application_status, text) to authenticated;
