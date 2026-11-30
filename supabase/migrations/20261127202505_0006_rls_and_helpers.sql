create function public.current_role()
returns public.app_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.role
  from public.profiles as p
  where p.id = auth.uid()
  limit 1
$$;

create function public.is_staff_like()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    public.current_role() in ('staff', 'verification_officer', 'admin', 'super_admin'),
    false
  )
$$;

create function public.is_verifier()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    public.current_role() in ('verification_officer', 'admin', 'super_admin'),
    false
  )
$$;

revoke all on function public.current_role() from public, anon;
revoke all on function public.is_staff_like() from public, anon;
revoke all on function public.is_verifier() from public, anon;
grant execute on function public.current_role() to authenticated;
grant execute on function public.is_staff_like() to authenticated;
grant execute on function public.is_verifier() to authenticated;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles',
    'applications',
    'application_documents',
    'consents',
    'verification_reviews',
    'internal_notes',
    'enrollments',
    'physical_verifications',
    'batches',
    'id_cards',
    'attendance_sessions',
    'attendance_records',
    'staff_profiles',
    'skill_profiles',
    'companies',
    'consultant_links',
    'payroll_entries',
    'rooms',
    'room_assignments',
    'maintenance_requests',
    'data_requests',
    'feature_flags',
    'required_identity_fields',
    'verification_set_labels'
  ]
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      table_name
    );
  end loop;
end;
$$;

create function public.prevent_profile_role_self_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.role is distinct from old.role and auth.uid() = old.id then
    raise exception using
      errcode = '42501',
      message = 'Users cannot change their own role';
  end if;
  return new;
end;
$$;

create trigger prevent_profile_role_self_change
before update of role on public.profiles
for each row execute function public.prevent_profile_role_self_change();

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, role, full_name)
  values (
    new.id,
    'applicant',
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Applicant'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

create function public.guard_application_document_update()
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
  return new;
end;
$$;

create trigger application_documents_update_guard
before update on public.application_documents
for each row execute function public.guard_application_document_update();

create function public.reject_append_only_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception using
    errcode = '55000',
    message = format('%s is append-only; UPDATE and DELETE are forbidden', tg_table_name);
end;
$$;

create trigger status_transitions_append_only
before update or delete on public.status_transitions
for each row execute function public.reject_append_only_mutation();

create trigger audit_logs_append_only
before update or delete on public.audit_logs
for each row execute function public.reject_append_only_mutation();

revoke update, delete on public.status_transitions, public.audit_logs
  from public, anon, authenticated;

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
  actor_id uuid := auth.uid();
  actor_role public.app_role;
  old_status public.application_status;
  transition_allowed boolean := false;
begin
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  actor_role := public.current_role();
  if actor_role is null then
    raise exception using errcode = '42501', message = 'A profile is required to transition an application';
  end if;

  select a.status
  into old_status
  from public.applications as a
  where a.id = app
    and (a.applicant_id = actor_id or actor_role in (
      'verification_officer', 'admin', 'super_admin'
    ))
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Application not found or access denied';
  end if;

  if old_status in ('rejected', 'closed') then
    raise exception using
      errcode = 'P0001',
      message = format('Application status %s is terminal', old_status);
  end if;

  if target in ('closed', 'rejected') then
    if target = 'closed'
      and actor_role not in ('admin', 'super_admin') then
      raise exception using errcode = '42501', message = 'Only administrators may close an application';
    end if;
    if target = 'rejected'
      and old_status = 'under_review'
      and actor_role not in ('verification_officer', 'admin', 'super_admin') then
      raise exception using errcode = '42501', message = 'Only verifiers or administrators may reject an application under review';
    end if;
    if target = 'rejected'
      and old_status <> 'under_review'
      and actor_role not in ('admin', 'super_admin') then
      raise exception using errcode = '42501', message = 'Only administrators may reject an application outside review';
    end if;
    if nullif(btrim(note), '') is null then
      raise exception using errcode = '23514', message = 'A reason is required to close or reject an application';
    end if;
    transition_allowed := true;
  else
    transition_allowed := case
      when old_status = 'registered'
        and target = 'application_submitted'
        and actor_role = 'applicant'
        then exists (
          select 1 from public.applications a
          where a.id = app and a.applicant_id = actor_id
        )
      when old_status = 'application_submitted'
        and target = 'under_review'
        then actor_role in ('verification_officer', 'admin', 'super_admin')
      when old_status = 'under_review'
        and target in ('waiting', 'needs_correction')
        then actor_role in ('verification_officer', 'admin', 'super_admin')
      when old_status = 'needs_correction'
        and target = 'under_review'
        then actor_role = 'applicant'
          and exists (
            select 1 from public.applications a
            where a.id = app and a.applicant_id = actor_id
          )
      when old_status = 'waiting'
        and target = 'manually_verified'
        then actor_role in ('verification_officer', 'admin', 'super_admin')
          and exists (
            select 1
            from public.verification_reviews vr
            where vr.application_id = app
              and vr.decision = 'approved'
              and jsonb_typeof(vr.checklist) = 'object'
              and vr.checklist <> '{}'::jsonb
              and not exists (
                select 1
                from jsonb_each(vr.checklist) as item(key, value)
                where item.value <> 'true'::jsonb
              )
          )
      when old_status = 'manually_verified'
        and target = 'enrolled'
        then actor_role in ('admin', 'super_admin')
          and exists (
            select 1 from public.enrollments e
            where e.application_id = app
          )
      when old_status = 'enrolled'
        and target = 'physically_verified'
        then actor_role in ('admin', 'super_admin')
          and exists (
            select 1
            from public.enrollments e
            join public.physical_verifications pv on pv.enrollment_id = e.id
            where e.application_id = app
              and nullif(btrim(pv.photo_path), '') is not null
              and cardinality(pv.file_paths) > 0
              and (
                select count(*) = 3
                  and bool_and(coalesce(pv.sets_checklist ->> vsl.label = 'true', false))
                from public.verification_set_labels vsl
              )
          )
      when old_status = 'physically_verified'
        and target = 'id_generated'
        then actor_role in ('admin', 'super_admin')
          and exists (
            select 1
            from public.enrollments e
            join public.physical_verifications pv on pv.enrollment_id = e.id
            where e.application_id = app
              and nullif(btrim(pv.photo_path), '') is not null
              and cardinality(pv.file_paths) > 0
              and (
                select count(*) = 3
                  and bool_and(coalesce(pv.sets_checklist ->> vsl.label = 'true', false))
                from public.verification_set_labels vsl
              )
          )
          and exists (
            select 1 from public.id_cards ic
            where ic.enrollment_id in (
              select e.id from public.enrollments e where e.application_id = app
            )
              and ic.status = 'active'
          )
      when old_status = 'id_generated'
        and target = 'active_in_batch'
        then actor_role in ('admin', 'super_admin')
          and exists (
            select 1
            from public.enrollments e
            join public.batch_members bm on bm.member_id = e.member_id
            where e.application_id = app
          )
      else false
    end;
  end if;

  if not transition_allowed then
    raise exception using
      errcode = 'P0001',
      message = format('Illegal application status transition: %s -> %s', old_status, target);
  end if;

  update public.applications
  set status = target,
      submitted_at = case
        when target = 'application_submitted' then coalesce(submitted_at, now())
        else submitted_at
      end,
      closed_at = case when target = 'closed' then now() else closed_at end,
      close_reason = case when target in ('closed', 'rejected') then btrim(note) else close_reason end
  where id = app;

  insert into public.status_transitions (entity, entity_id, from_status, to_status, actor_id, note)
  values ('application', app, old_status, target, actor_id, nullif(btrim(note), ''));

  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (
    actor_id,
    'application.status_transition',
    'application',
    app,
    jsonb_build_object('from_status', old_status, 'to_status', target, 'note', note)
  );

  return target;
end;
$$;

revoke all on function public.transition_application_status(uuid, public.application_status, text)
  from public, anon;
grant execute on function public.transition_application_status(uuid, public.application_status, text)
  to authenticated;

grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from public, anon, authenticated;

grant update, delete on public.profiles to authenticated;
grant insert on public.profiles to authenticated;
grant insert, select, update, delete on public.application_documents to authenticated;
grant insert on public.consents to authenticated;
grant insert, update, delete on public.verification_reviews to authenticated;
grant insert, update, delete on public.internal_notes to authenticated;
grant insert, update, delete on public.enrollments to authenticated;
grant insert, update, delete on public.physical_verifications to authenticated;
grant insert, update, delete on public.batches to authenticated;
grant insert, update, delete on public.batch_members to authenticated;
grant insert, update, delete on public.id_cards to authenticated;
grant insert, update, delete on public.consultant_links to authenticated;
grant insert, update, delete on public.data_requests to authenticated;
grant insert, update, delete on public.attendance_sessions to authenticated;
grant insert, update, delete on public.attendance_records to authenticated;
grant insert, update, delete on public.staff_profiles to authenticated;
grant insert, update, delete on public.skill_profiles to authenticated;
grant insert, update, delete on public.companies to authenticated;
grant insert, update, delete on public.payroll_entries to authenticated;
grant insert, update, delete on public.rooms to authenticated;
grant insert, update, delete on public.room_assignments to authenticated;
grant insert, update, delete on public.maintenance_requests to authenticated;
grant insert, update, delete on public.feature_flags to authenticated;
grant insert, update, delete on public.required_identity_fields to authenticated;
grant insert, update, delete on public.verification_set_labels to authenticated;

grant insert (
  applicant_id,
  full_name,
  dob,
  gender,
  address,
  photo_path,
  pan_encrypted,
  pan_last4,
  bank_account_encrypted,
  bank_last4,
  aadhaar_encrypted,
  aadhaar_last4,
  passport_encrypted,
  passport_last4,
  bank_ifsc,
  emergency_contact_name,
  emergency_contact_phone
) on public.applications to authenticated;

grant update (
  full_name,
  dob,
  gender,
  address,
  photo_path,
  pan_encrypted,
  pan_last4,
  bank_account_encrypted,
  bank_last4,
  aadhaar_encrypted,
  aadhaar_last4,
  passport_encrypted,
  passport_last4,
  bank_ifsc,
  emergency_contact_name,
  emergency_contact_phone
) on public.applications to authenticated;

grant update (status, storage_path, doc_type, consent_id, application_id)
  on public.application_documents to authenticated;

alter table public.profiles enable row level security;
alter table public.applications enable row level security;
alter table public.application_documents enable row level security;
alter table public.consents enable row level security;
alter table public.status_transitions enable row level security;
alter table public.audit_logs enable row level security;
alter table public.verification_reviews enable row level security;
alter table public.internal_notes enable row level security;
alter table public.enrollments enable row level security;
alter table public.physical_verifications enable row level security;
alter table public.batches enable row level security;
alter table public.id_cards enable row level security;
alter table public.batch_members enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.skill_profiles enable row level security;
alter table public.companies enable row level security;
alter table public.consultant_links enable row level security;
alter table public.payroll_entries enable row level security;
alter table public.rooms enable row level security;
alter table public.room_assignments enable row level security;
alter table public.maintenance_requests enable row level security;
alter table public.data_requests enable row level security;
alter table public.feature_flags enable row level security;
alter table public.required_identity_fields enable row level security;
alter table public.verification_set_labels enable row level security;

create policy profiles_select on public.profiles
for select to authenticated
using (
  id = auth.uid()
  or public.current_role() in ('verification_officer', 'admin', 'super_admin')
  or (
    public.current_role() = 'staff'
    and exists (select 1 from public.staff_profiles sp where sp.id = profiles.id)
  )
  or exists (
    select 1
    from public.consultant_links cl
    join public.consents c on c.id = cl.consent_id
    where cl.consultant_id = auth.uid()
      and cl.member_id = profiles.id
      and c.user_id = cl.member_id
  )
);

create policy profiles_update_self on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy profiles_admin_update on public.profiles
for update to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy profiles_super_admin_insert on public.profiles
for insert to authenticated
with check (public.current_role() = 'super_admin');

create policy profiles_super_admin_delete on public.profiles
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy applications_select on public.applications
for select to authenticated
using (
  applicant_id = auth.uid()
  or public.current_role() in ('verification_officer', 'admin', 'super_admin')
);

create policy applications_insert_own on public.applications
for insert to authenticated
with check (
  applicant_id = auth.uid()
  and public.current_role() = 'applicant'
  and status = 'registered'
);

create policy applications_update_own on public.applications
for update to authenticated
using (
  applicant_id = auth.uid()
  and public.current_role() = 'applicant'
  and status in ('registered', 'needs_correction')
)
with check (
  applicant_id = auth.uid()
  and public.current_role() = 'applicant'
  and status in ('registered', 'needs_correction')
);

create policy application_documents_select on public.application_documents
for select to authenticated
using (
  exists (
    select 1 from public.applications a
    where a.id = application_documents.application_id
      and a.applicant_id = auth.uid()
  )
  or public.is_verifier()
);

create policy application_documents_insert_own on public.application_documents
for insert to authenticated
with check (
  exists (
    select 1 from public.applications a
    where a.id = application_documents.application_id
      and a.applicant_id = auth.uid()
      and a.status in ('registered', 'needs_correction')
  )
);

create policy application_documents_verify on public.application_documents
for update to authenticated
using (public.current_role() = 'verification_officer')
with check (public.current_role() = 'verification_officer');

create policy application_documents_super_admin_update on public.application_documents
for update to authenticated
using (public.current_role() = 'super_admin')
with check (public.current_role() = 'super_admin');

create policy application_documents_super_admin_delete on public.application_documents
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy consents_select on public.consents
for select to authenticated
using (
  user_id = auth.uid()
  or public.current_role() in ('verification_officer', 'admin', 'super_admin')
);

create policy consents_insert_own on public.consents
for insert to authenticated
with check (user_id = auth.uid());

create policy status_transitions_select on public.status_transitions
for select to authenticated
using (
  public.current_role() in ('verification_officer', 'admin', 'super_admin')
  or exists (
    select 1 from public.applications a
    where a.id = status_transitions.entity_id
      and a.applicant_id = auth.uid()
  )
);

create policy audit_logs_select on public.audit_logs
for select to authenticated
using (public.current_role() in ('verification_officer', 'admin', 'super_admin'));

create policy verification_reviews_select on public.verification_reviews
for select to authenticated
using (
  reviewer_id = auth.uid()
  or public.current_role() in ('admin', 'super_admin')
);

create policy verification_reviews_insert on public.verification_reviews
for insert to authenticated
with check (
  reviewer_id = auth.uid()
  and public.current_role() in ('verification_officer', 'super_admin')
);

create policy verification_reviews_super_admin_update on public.verification_reviews
for update to authenticated
using (public.current_role() = 'super_admin')
with check (public.current_role() = 'super_admin');

create policy verification_reviews_super_admin_delete on public.verification_reviews
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy internal_notes_select on public.internal_notes
for select to authenticated
using (public.current_role() in ('verification_officer', 'admin', 'super_admin'));

create policy internal_notes_insert on public.internal_notes
for insert to authenticated
with check (
  author_id = auth.uid()
  and public.current_role() in ('verification_officer', 'admin', 'super_admin')
);

create policy internal_notes_super_admin_update on public.internal_notes
for update to authenticated
using (public.current_role() = 'super_admin')
with check (public.current_role() = 'super_admin');

create policy internal_notes_super_admin_delete on public.internal_notes
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy enrollments_select on public.enrollments
for select to authenticated
using (
  member_id = auth.uid()
  or public.current_role() in ('verification_officer', 'admin', 'super_admin')
);

create policy enrollments_insert on public.enrollments
for insert to authenticated
with check (
  (
    public.current_role() = 'verification_officer'
    and exists (
      select 1 from public.applications a
      where a.id = enrollments.application_id
        and a.applicant_id = enrollments.member_id
        and a.status = 'manually_verified'
    )
  )
  or public.current_role() in ('admin', 'super_admin')
);

create policy enrollments_admin_update on public.enrollments
for update to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy enrollments_admin_delete on public.enrollments
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy physical_verifications_select on public.physical_verifications
for select to authenticated
using (
  exists (
    select 1
    from public.enrollments e
    where e.id = physical_verifications.enrollment_id
      and e.member_id = auth.uid()
  )
  or public.current_role() in ('verification_officer', 'admin', 'super_admin')
);

create policy physical_verifications_insert on public.physical_verifications
for insert to authenticated
with check (
  verified_by = auth.uid()
  and public.current_role() in ('verification_officer', 'admin', 'super_admin')
);

create policy physical_verifications_admin_update on public.physical_verifications
for update to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy physical_verifications_admin_delete on public.physical_verifications
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy batches_select on public.batches
for select to authenticated
using (
  public.is_staff_like()
  or exists (
    select 1 from public.batch_members bm
    where bm.batch_id = batches.id and bm.member_id = auth.uid()
  )
);

create policy batches_admin_insert on public.batches
for insert to authenticated
with check (public.current_role() in ('admin', 'super_admin'));

create policy batches_admin_update on public.batches
for update to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy batches_admin_delete on public.batches
for delete to authenticated
using (public.current_role() in ('admin', 'super_admin'));

create policy batch_members_select on public.batch_members
for select to authenticated
using (
  member_id = auth.uid()
  or public.is_staff_like()
);

create policy batch_members_admin_insert on public.batch_members
for insert to authenticated
with check (public.current_role() in ('admin', 'super_admin'));

create policy batch_members_admin_update on public.batch_members
for update to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy batch_members_admin_delete on public.batch_members
for delete to authenticated
using (public.current_role() in ('admin', 'super_admin'));

create policy id_cards_select on public.id_cards
for select to authenticated
using (
  member_id = auth.uid()
  or public.current_role() in ('admin', 'super_admin')
);

create policy id_cards_admin_insert on public.id_cards
for insert to authenticated
with check (
  public.current_role() in ('admin', 'super_admin')
  and status = 'active'
  and issued_by = auth.uid()
);

create policy id_cards_super_admin_update on public.id_cards
for update to authenticated
using (public.current_role() = 'super_admin')
with check (public.current_role() = 'super_admin');

create policy id_cards_super_admin_delete on public.id_cards
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy data_requests_select_own on public.data_requests
for select to authenticated
using (
  user_id = auth.uid()
  or public.current_role() in ('admin', 'super_admin')
);

create policy data_requests_insert_own on public.data_requests
for insert to authenticated
with check (
  user_id = auth.uid()
  and public.current_role() in ('applicant', 'student', 'intern', 'contract_member', 'staff')
);

create policy data_requests_admin_update on public.data_requests
for update to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy data_requests_super_admin_delete on public.data_requests
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy attendance_sessions_owner_read on public.attendance_sessions
for select to authenticated
using (
  public.current_role() in ('admin', 'super_admin', 'verification_officer', 'staff')
  or exists (
    select 1 from public.batch_members bm
    where bm.batch_id = attendance_sessions.batch_id and bm.member_id = auth.uid()
  )
);

create policy attendance_sessions_admin_access on public.attendance_sessions
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy attendance_records_owner_read on public.attendance_records
for select to authenticated
using (
  member_id = auth.uid()
  or public.current_role() in ('admin', 'super_admin', 'verification_officer', 'staff')
);

create policy attendance_records_admin_access on public.attendance_records
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy staff_profiles_owner_read on public.staff_profiles
for select to authenticated
using (id = auth.uid() or public.current_role() in ('admin', 'super_admin'));

create policy staff_profiles_admin_access on public.staff_profiles
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy skill_profiles_owner_read on public.skill_profiles
for select to authenticated
using (
  member_id = auth.uid()
  or public.current_role() in ('verification_officer', 'admin', 'super_admin')
);

create policy skill_profiles_admin_access on public.skill_profiles
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy companies_admin_access on public.companies
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy consultant_links_select on public.consultant_links
for select to authenticated
using (
  consultant_id = auth.uid()
  or member_id = auth.uid()
  or public.current_role() in ('admin', 'super_admin')
);

create policy consultant_links_insert on public.consultant_links
for insert to authenticated
with check (
  consultant_id = auth.uid()
  and public.current_role() = 'consultant'
  and exists (
    select 1 from public.consents c
    where c.id = consultant_links.consent_id
      and c.user_id = consultant_links.member_id
  )
);

create policy consultant_links_admin_access on public.consultant_links
for all to authenticated
using (public.current_role() = 'super_admin')
with check (public.current_role() = 'super_admin');

create policy payroll_entries_owner_read on public.payroll_entries
for select to authenticated
using (payee_id = auth.uid() or public.current_role() in ('admin', 'super_admin'));

create policy payroll_entries_admin_access on public.payroll_entries
for insert to authenticated
with check (public.current_role() in ('admin', 'super_admin'));

create policy payroll_entries_admin_update on public.payroll_entries
for update to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy payroll_entries_super_admin_delete on public.payroll_entries
for delete to authenticated
using (public.current_role() = 'super_admin');

create policy rooms_owner_read on public.rooms
for select to authenticated
using (
  public.current_role() in ('admin', 'super_admin')
  or exists (
    select 1 from public.room_assignments ra
    where ra.room_id = rooms.id and ra.member_id = auth.uid()
  )
);

create policy rooms_admin_access on public.rooms
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy room_assignments_owner_read on public.room_assignments
for select to authenticated
using (member_id = auth.uid() or public.current_role() in ('admin', 'super_admin'));

create policy room_assignments_admin_access on public.room_assignments
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy maintenance_requests_owner_read on public.maintenance_requests
for select to authenticated
using (
  raised_by = auth.uid()
  or (public.current_role() = 'staff' and assigned_to = auth.uid())
  or public.current_role() in ('admin', 'super_admin')
);

create policy maintenance_requests_owner_insert on public.maintenance_requests
for insert to authenticated
with check (
  raised_by = auth.uid()
  and (
    assigned_to is null
    or public.current_role() in ('admin', 'super_admin')
  )
);

create policy maintenance_requests_staff_update on public.maintenance_requests
for update to authenticated
using (public.current_role() = 'staff' and assigned_to = auth.uid())
with check (public.current_role() = 'staff' and assigned_to = auth.uid());

create policy maintenance_requests_admin_access on public.maintenance_requests
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy feature_flags_admin_access on public.feature_flags
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy required_identity_fields_admin_access on public.required_identity_fields
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy verification_set_labels_admin_access on public.verification_set_labels
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

do $$
declare
  public_table record;
begin
  for public_table in
    select tablename
    from pg_tables
    where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', public_table.tablename);
  end loop;
end;
$$;

insert into storage.buckets (id, name, public)
values
  ('application-docs', 'application-docs', false),
  ('id-cards', 'id-cards', false)
on conflict (id) do update set public = false;

create policy application_docs_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'application-docs'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy application_docs_owner_read on storage.objects
for select to authenticated
using (
  bucket_id = 'application-docs'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_verifier()
  )
);

create policy id_cards_owner_read on storage.objects
for select to authenticated
using (
  bucket_id = 'id-cards'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.current_role() in ('admin', 'super_admin')
  )
);

create policy id_cards_admin_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'id-cards'
  and public.current_role() in ('admin', 'super_admin')
  and exists (
    select 1
    from public.profiles p
    where p.id::text = (storage.foldername(name))[1]
  )
);

create policy id_cards_super_admin_update on storage.objects
for update to authenticated
using (
  bucket_id = 'id-cards'
  and public.current_role() = 'super_admin'
)
with check (
  bucket_id = 'id-cards'
  and public.current_role() = 'super_admin'
);

create policy id_cards_super_admin_delete on storage.objects
for delete to authenticated
using (bucket_id = 'id-cards' and public.current_role() = 'super_admin');
