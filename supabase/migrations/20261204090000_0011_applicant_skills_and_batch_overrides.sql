create table public.application_skills (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  skill text not null check (char_length(btrim(skill)) between 2 and 60),
  created_at timestamptz not null default now()
);

create unique index application_skills_application_skill_idx
  on public.application_skills (application_id, lower(btrim(skill)));
create index application_skills_application_id_idx
  on public.application_skills (application_id);

alter table public.application_skills enable row level security;
revoke all on public.application_skills from anon, authenticated;
grant select on public.application_skills to authenticated;

create policy application_skills_select on public.application_skills
for select to authenticated
using (
  exists (
    select 1
    from public.applications a
    where a.id = application_id
      and (
        a.applicant_id = auth.uid()
        or public.current_role() in ('verification_officer', 'admin', 'super_admin')
      )
  )
);

create function public.replace_application_skills(
  p_application_id uuid,
  p_skills text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  application_status public.application_status;
begin
  if auth.uid() is null or public.current_role() is distinct from 'applicant' then
    raise exception using errcode = '42501', message = 'An applicant role is required';
  end if;

  select a.status into application_status
  from public.applications a
  where a.id = p_application_id
    and a.applicant_id = auth.uid()
  for update;
  if not found or application_status not in ('registered', 'needs_correction') then
    raise exception using errcode = '42501', message = 'This application is not editable by this applicant';
  end if;

  if coalesce(array_length(p_skills, 1), 0) > 30
    or exists (
      select 1 from unnest(coalesce(p_skills, array[]::text[])) as item(skill)
      where item.skill is null or char_length(btrim(item.skill)) not between 2 and 60
    )
    or exists (
      select 1
      from unnest(coalesce(p_skills, array[]::text[])) as item(skill)
      group by lower(btrim(item.skill))
      having count(*) > 1
    ) then
    raise exception using errcode = '22023', message = 'Skills must be unique values between 2 and 60 characters, with at most 30 entries';
  end if;

  if application_status = 'needs_correction'
    and not exists (
      select 1 from public.application_corrections c
      where c.application_id = p_application_id
        and c.item_key = 'personal.skills'
        and c.resolved_at is null
    ) then
    raise exception using errcode = '42501', message = 'Skills were not flagged for correction';
  end if;

  delete from public.application_skills where application_id = p_application_id;
  insert into public.application_skills (application_id, skill)
  select p_application_id, btrim(item.skill)
  from unnest(coalesce(p_skills, array[]::text[])) as item(skill);

  if application_status = 'needs_correction' then
    perform public.resolve_application_correction(p_application_id, 'personal.skills');
  end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (
    auth.uid(),
    'application.skills_saved',
    'application',
    p_application_id,
    jsonb_build_object('count', coalesce(array_length(p_skills, 1), 0))
  );
end;
$$;

revoke all on function public.replace_application_skills(uuid, text[]) from public, anon;
grant execute on function public.replace_application_skills(uuid, text[]) to authenticated;

create function public.admin_assign_application_batch_with_pdf(
  p_application_id uuid,
  p_batch_id uuid,
  p_pdf_path text,
  p_override_reason text
)
returns void
language plpgsql
security definer
set search_path = public, storage, pg_temp
as $$
declare
  member_profile_id uuid;
  batch_capacity integer;
  batch_state public.batch_status;
  assigned_count integer;
  active_card_id uuid;
  override_applied boolean;
  normalized_reason text;
begin
  if auth.uid() is null or public.current_role() not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'An administrator role is required';
  end if;

  normalized_reason := nullif(btrim(p_override_reason), '');
  if length(normalized_reason) > 500 then
    raise exception using errcode = '22023', message = 'The capacity override reason must be 500 characters or fewer';
  end if;

  select e.member_id into member_profile_id
  from public.enrollments e
  join public.applications a on a.id = e.application_id
  where a.id = p_application_id
    and a.status = 'id_generated'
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

  select count(*) into assigned_count
  from public.batch_members where batch_id = p_batch_id;
  override_applied := batch_capacity is not null and assigned_count >= batch_capacity;
  if override_applied and normalized_reason is null then
    raise exception using errcode = '23514', message = 'The selected batch is at capacity; an authorized administrator must provide an override reason';
  end if;
  if not override_applied and normalized_reason is not null then
    raise exception using errcode = '22023', message = 'A capacity override reason is only accepted when the batch is full';
  end if;

  select id into active_card_id
  from public.id_cards
  where member_id = member_profile_id and status = 'active'
  for update;
  if not found
    or p_pdf_path !~ (
      '^' || member_profile_id::text || '/' || p_application_id::text || '/'
      || active_card_id::text || '/[0-9a-f-]{36}\.pdf$'
    )
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'id-cards' and o.name = p_pdf_path
    ) then
    raise exception using errcode = '23503', message = 'A valid private ID card PDF is required for batch assignment';
  end if;

  insert into public.batch_members (batch_id, member_id)
  values (p_batch_id, member_profile_id);
  update public.id_cards set pdf_path = p_pdf_path where id = active_card_id;
  perform public.transition_application_status(
    p_application_id,
    'active_in_batch',
    'Assigned to batch ' || p_batch_id::text
  );
  if override_applied then
    insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
    values (
      auth.uid(),
      'application.batch_capacity_override',
      'application',
      p_application_id,
      jsonb_build_object(
        'batch_id', p_batch_id,
        'member_id', member_profile_id,
        'capacity', batch_capacity,
        'assigned_before_override', assigned_count,
        'reason', normalized_reason
      )
    );
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (
    auth.uid(),
    'application.batch_assigned',
    'application',
    p_application_id,
    jsonb_build_object(
      'batch_id', p_batch_id,
      'member_id', member_profile_id,
      'id_card_id', active_card_id,
      'capacity_override', override_applied
    )
  );
end;
$$;

revoke all on function public.admin_assign_application_batch_with_pdf(uuid, uuid, text, text)
  from public, anon;
grant execute on function public.admin_assign_application_batch_with_pdf(uuid, uuid, text, text)
  to authenticated;
revoke all on function public.admin_assign_application_batch_with_pdf(uuid, uuid, text)
  from authenticated;
