alter table public.consents
  add column ip_capture_status text not null default 'unavailable';

update public.consents
set ip_capture_status = case when ip_address is null then 'unavailable' else 'available' end;

alter table public.consents
  add constraint consents_ip_capture_status_check
  check (ip_capture_status in ('available', 'unavailable'));

insert into storage.buckets (id, name, public)
values ('id-cards', 'id-cards', false)
on conflict (id) do update set public = false;

create function public.admin_issue_application_id(
  p_application_id uuid,
  p_card_id uuid,
  p_id_number text,
  p_qr_token uuid,
  p_pdf_path text,
  p_reissue boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, storage, pg_temp
as $$
declare
  enrollment_row public.enrollments%rowtype;
  applicant_id uuid;
  application_status public.application_status;
  previous_card_id uuid;
  result_id uuid;
begin
  if auth.uid() is null or public.current_role() not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'An administrator role is required';
  end if;

  select a.applicant_id, a.status into applicant_id, application_status
  from public.applications a
  where a.id = p_application_id and a.applicant_id <> auth.uid()
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'Application not found or access denied';
  end if;

  select e.* into enrollment_row
  from public.enrollments e
  where e.application_id = p_application_id
  for update;
  if not found then
    raise exception using errcode = '23514', message = 'Enrollment is required before ID issuance';
  end if;

  if p_id_number !~ '^TAK-[0-9]{4}-[0-9]{4}$'
    or p_pdf_path !~ (
      '^' || applicant_id::text || '/' || p_application_id::text || '/'
      || p_card_id::text || '/[0-9a-f-]{36}\.pdf$'
    ) then
    raise exception using errcode = '23514', message = 'ID card metadata is invalid';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'id-cards' and o.name = p_pdf_path
  ) then
    raise exception using errcode = '23503', message = 'The private ID card PDF was not uploaded';
  end if;

  if p_reissue then
    if application_status not in ('id_generated', 'active_in_batch') then
      raise exception using errcode = '23514', message = 'An active ID is required before reissue';
    end if;
    update public.id_cards
    set status = 'replaced', revoked_at = now()
    where member_id = applicant_id and status = 'active'
    returning id into previous_card_id;
    if not found then
      raise exception using errcode = '23514', message = 'No active ID card is available to replace';
    end if;
  elsif application_status <> 'physically_verified' then
    raise exception using errcode = '23514', message = 'Physical verification is required before ID issuance';
  end if;

  insert into public.id_cards (
    id, member_id, enrollment_id, id_number, qr_token, pdf_path, issued_by
  )
  values (
    p_card_id, enrollment_row.member_id, enrollment_row.id, p_id_number,
    p_qr_token, p_pdf_path, auth.uid()
  )
  returning id into result_id;

  if previous_card_id is not null then
    update public.id_cards set replaced_by = result_id where id = previous_card_id;
  else
    perform public.transition_application_status(
      p_application_id,
      'id_generated',
      'Member ID generated'
    );
  end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (
    auth.uid(),
    case when p_reissue then 'id_card.reissued' else 'application.id_generated' end,
    'application',
    p_application_id,
    jsonb_build_object('id_card_id', result_id, 'reissued', p_reissue)
  );
  return result_id;
end;
$$;

revoke all on function public.admin_issue_application_id(uuid, uuid, text, uuid, text, boolean)
  from public, anon;
grant execute on function public.admin_issue_application_id(uuid, uuid, text, uuid, text, boolean)
  to authenticated;

revoke execute on function public.admin_generate_application_id(uuid) from authenticated;

create function public.admin_assign_application_batch_with_pdf(
  p_application_id uuid,
  p_batch_id uuid,
  p_pdf_path text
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
begin
  if auth.uid() is null or public.current_role() not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'An administrator role is required';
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
  if batch_capacity is not null and assigned_count >= batch_capacity then
    raise exception using errcode = '23514', message = 'The selected batch is at capacity';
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
  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (
    auth.uid(),
    'application.batch_assigned',
    'application',
    p_application_id,
    jsonb_build_object('batch_id', p_batch_id, 'member_id', member_profile_id, 'id_card_id', active_card_id)
  );
end;
$$;

revoke all on function public.admin_assign_application_batch_with_pdf(uuid, uuid, text)
  from public, anon;
grant execute on function public.admin_assign_application_batch_with_pdf(uuid, uuid, text)
  to authenticated;

revoke execute on function public.admin_assign_application_batch(uuid, uuid) from authenticated;

create function public.audit_id_card_download(p_card_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  card_row public.id_cards%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Sign in to download an ID card';
  end if;

  select * into card_row
  from public.id_cards
  where id = p_card_id and status = 'active' and pdf_path is not null;
  if not found then
    raise exception using errcode = 'P0002', message = 'Active ID card not found';
  end if;

  if not (
    (card_row.member_id = auth.uid()
      and public.current_role() in ('student', 'intern', 'contract_member', 'staff', 'consultant'))
    or (card_row.member_id <> auth.uid()
      and public.current_role() in ('admin', 'super_admin'))
  ) then
    raise exception using errcode = '42501', message = 'ID card download is not authorized';
  end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, metadata)
  values (
    auth.uid(),
    'id_card.download',
    'id_card',
    card_row.id,
    jsonb_build_object('member_id', card_row.member_id)
  );
end;
$$;

revoke all on function public.audit_id_card_download(uuid) from public, anon;
grant execute on function public.audit_id_card_download(uuid) to authenticated;
