create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications (id),
  member_id uuid not null references public.profiles (id),
  enrolled_by uuid not null references public.profiles (id),
  enrolled_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.physical_verifications (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null unique references public.enrollments (id),
  photo_path text not null,
  file_paths text[] not null default '{}',
  sets_checklist jsonb not null,
  verified_by uuid not null references public.profiles (id),
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint physical_verifications_checklist_object check (
    jsonb_typeof(sets_checklist) = 'object'
  )
);

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sequence integer not null unique,
  capacity integer,
  starts_on date,
  status public.batch_status not null default 'forming',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batches_capacity_positive check (capacity is null or capacity > 0)
);

create table public.id_cards (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles (id),
  enrollment_id uuid not null references public.enrollments (id),
  id_number text not null unique,
  qr_token uuid not null default gen_random_uuid() unique,
  pdf_path text,
  status public.id_card_status not null default 'active',
  replaced_by uuid references public.id_cards (id),
  issued_by uuid not null references public.profiles (id),
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint id_cards_number_format check (id_number ~ '^TAK-[0-9]{4}-[0-9]{4}$'),
  constraint id_cards_not_replaced_by_self check (replaced_by is null or replaced_by <> id),
  constraint id_cards_revocation_ordered check (revoked_at is null or revoked_at >= issued_at),
  constraint id_cards_status_timestamps check (
    (status = 'active' and revoked_at is null)
    or (status in ('replaced', 'revoked') and revoked_at is not null)
  )
);

create unique index id_cards_one_active_per_member_idx
  on public.id_cards (member_id) where status = 'active';

create table public.batch_members (
  batch_id uuid not null references public.batches (id),
  member_id uuid not null references public.profiles (id),
  assigned_at timestamptz not null default now(),
  primary key (batch_id, member_id)
);

create index batch_members_member_id_idx on public.batch_members (member_id);

create function public.generate_id_number()
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  current_year integer := extract(year from current_date)::integer;
  yearly_sequence text := format('id_card_number_%s_seq', extract(year from current_date)::integer);
  next_number bigint;
begin
  if not exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('admin', 'super_admin')
  ) then
    raise exception using
      errcode = '42501',
      message = 'Only administrators may generate ID numbers';
  end if;

  perform pg_advisory_xact_lock(810219, current_year);
  execute format(
    'create sequence if not exists public.%I start with 1 minvalue 1 maxvalue 9999 no cycle',
    yearly_sequence
  );
  execute format(
    'revoke all on sequence public.%I from public, anon, authenticated',
    yearly_sequence
  );
  execute format('select nextval(%L::regclass)', 'public.' || yearly_sequence)
    into next_number;

  return format('TAK-%s-%s', current_year, lpad(next_number::text, 4, '0'));
end;
$$;

revoke all on function public.generate_id_number() from public, anon;
grant execute on function public.generate_id_number() to authenticated;

create index enrollments_member_id_idx on public.enrollments (member_id);
create index physical_verifications_enrollment_id_idx
  on public.physical_verifications (enrollment_id);
