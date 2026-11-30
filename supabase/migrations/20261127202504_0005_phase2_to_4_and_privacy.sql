create table public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id),
  session_date date not null,
  opened_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (batch_id, session_date)
);

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.attendance_sessions (id) on delete cascade,
  member_id uuid not null references public.profiles (id),
  method text not null default 'qr',
  scanned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, member_id)
);

create table public.staff_profiles (
  id uuid primary key references public.profiles (id) on delete cascade,
  designation text not null,
  joined_on date not null default current_date,
  updated_at timestamptz not null default now()
);

create table public.skill_profiles (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  skills text[] not null default '{}',
  resume_path text,
  updated_at timestamptz not null default now()
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_email text,
  contact_phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.consultant_links (
  id uuid primary key default gen_random_uuid(),
  consultant_id uuid not null references public.profiles (id),
  member_id uuid not null references public.profiles (id),
  company_id uuid references public.companies (id),
  consent_id uuid not null references public.consents (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (consultant_id, member_id)
);

create table public.payroll_entries (
  id uuid primary key default gen_random_uuid(),
  payee_id uuid not null references public.profiles (id),
  kind public.payroll_kind not null,
  period daterange not null,
  amount numeric(12, 2) not null check (amount >= 0),
  status public.payroll_status not null default 'draft',
  approved_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payroll_period_ordered check (
    not isempty(period) and not lower_inf(period) and not upper_inf(period)
    and lower(period) < upper(period)
  )
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  capacity integer not null default 1,
  status public.room_status not null default 'available',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rooms_capacity_positive check (capacity > 0)
);

create table public.room_assignments (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id),
  member_id uuid not null references public.profiles (id),
  from_date date not null,
  to_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint room_assignments_dates_ordered check (to_date is null or to_date >= from_date)
);

create table public.maintenance_requests (
  id uuid primary key default gen_random_uuid(),
  raised_by uuid not null references public.profiles (id),
  assigned_to uuid references public.profiles (id),
  category text not null,
  description text not null,
  photo_path text,
  status public.maintenance_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  kind public.data_request_kind not null,
  payload jsonb not null default '{}'::jsonb,
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint data_requests_resolution_ordered check (
    (resolved_at is null and resolved_by is null)
    or (resolved_at is not null and resolved_by is not null)
  )
);

create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.required_identity_fields (
  field_key text primary key,
  required boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.verification_set_labels (
  label text primary key,
  sort_order integer not null unique,
  updated_at timestamptz not null default now(),
  constraint verification_set_labels_order_nonnegative check (sort_order > 0)
);

create index consultant_links_member_id_idx on public.consultant_links (member_id);
create index attendance_records_member_id_idx on public.attendance_records (member_id);
create index room_assignments_member_id_idx on public.room_assignments (member_id);
create index payroll_entries_payee_id_idx on public.payroll_entries (payee_id);
create index maintenance_requests_assigned_to_idx on public.maintenance_requests (assigned_to);

insert into public.feature_flags (key, enabled) values
  ('attendance_sessions', true),
  ('attendance_records', true),
  ('staff_profiles', true),
  ('skill_profiles', true),
  ('companies', true),
  ('consultant_links', true),
  ('payroll_entries', true),
  ('rooms', true),
  ('room_assignments', true),
  ('maintenance_requests', true)
on conflict (key) do update set enabled = excluded.enabled;

insert into public.required_identity_fields (field_key, required) values
  ('pan', false),
  ('bank_account', false),
  ('aadhaar', false),
  ('passport', false)
on conflict (field_key) do update set required = excluded.required;

insert into public.verification_set_labels (label, sort_order) values
  ('Set 1', 1),
  ('Set 2', 2),
  ('Set 3', 3)
on conflict (label) do update set sort_order = excluded.sort_order;
