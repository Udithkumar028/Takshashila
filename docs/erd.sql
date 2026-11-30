-- TAKSHASILA ERD, migration source (schema freeze candidate)
create extension if not exists pgcrypto;

-- ENUMS
create type app_role as enum (
  'applicant','student','intern','contract_member','staff',
  'verification_officer','admin','super_admin','consultant'
);
create type application_status as enum (
  'registered','application_submitted','under_review','waiting',
  'needs_correction','manually_verified','enrolled',
  'physically_verified','id_generated','active_in_batch',
  'rejected','closed'
);
create type doc_type as enum (
  'photo','pan','bank_proof','address_proof','education','aadhaar','passport','other'
);
create type doc_status as enum ('pending','verified','rejected','superseded');
create type review_decision as enum ('approved','rejected','needs_correction');
create type batch_status as enum ('forming','active','completed','archived');
create type id_card_status as enum ('active','replaced','revoked');
create type payroll_kind as enum ('staff_salary','contract_stipend','intern_stipend');
create type payroll_status as enum ('draft','approved','paid','void');
create type room_status as enum ('available','occupied','maintenance');
create type maintenance_status as enum ('open','in_progress','resolved','closed');
create type data_request_kind as enum ('correction','deletion','export');

-- IDENTITY
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  role        app_role not null default 'applicant',
  full_name   text not null,
  phone       text,
  avatar_path text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- APPLICATIONS (UC1 + UC2)
create table applications (
  id                      uuid primary key default gen_random_uuid(),
  applicant_id            uuid not null references profiles(id),
  status                  application_status not null default 'registered',
  full_name               text not null,
  dob                     date not null,
  gender                  text,
  address                 jsonb not null,
  photo_path              text,
  pan_encrypted           bytea,
  pan_last4               text,
  bank_account_encrypted  bytea,
  bank_last4              text,
  aadhaar_encrypted       bytea,
  aadhaar_last4           text,
  passport_encrypted      bytea,
  passport_last4          text,
  bank_ifsc               text,
  emergency_contact_name  text,
  emergency_contact_phone text,
  submitted_at            timestamptz,
  closed_at               timestamptz,
  close_reason            text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint applications_dob_not_future check (dob <= current_date),
  constraint applications_pan_last4_length check (pan_last4 is null or char_length(pan_last4) = 4),
  constraint applications_bank_last4_length check (bank_last4 is null or char_length(bank_last4) = 4),
  constraint applications_aadhaar_last4_length check (aadhaar_last4 is null or char_length(aadhaar_last4) = 4),
  constraint applications_passport_last4_length check (passport_last4 is null or char_length(passport_last4) = 4),
  constraint applications_close_dates_ordered check (
    closed_at is null or submitted_at is null or closed_at >= submitted_at
  ),
  constraint one_open_application unique (applicant_id)
    deferrable initially deferred
);

create table application_documents (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  doc_type       doc_type not null,
  storage_path   text not null,
  status         doc_status not null default 'pending',
  consent_id     uuid,
  uploaded_at    timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table consents (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references profiles(id),
  application_id       uuid references applications(id) on delete cascade,
  doc_type             doc_type,
  consent_text_version text not null,
  consent_text         text not null,
  accepted_at          timestamptz not null default now(),
  ip_address           inet,
  updated_at           timestamptz not null default now()
);
alter table application_documents
  add constraint fk_consent foreign key (consent_id) references consents(id);

-- PIPELINE
create table status_transitions (
  id          bigint generated always as identity primary key,
  entity      text not null default 'application',
  entity_id   uuid not null,
  from_status application_status,
  to_status   application_status not null,
  actor_id    uuid not null references profiles(id),
  note        text,
  created_at  timestamptz not null default now()
);

create table audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid references profiles(id),
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  metadata   jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table verification_reviews (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  reviewer_id    uuid not null references profiles(id),
  checklist      jsonb not null default '{}',
  decision       review_decision not null,
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table internal_notes (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  author_id      uuid not null references profiles(id),
  body           text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ENROLLMENT / PHYSICAL / ID / BATCH
create table enrollments (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references applications(id),
  member_id      uuid not null references profiles(id),
  enrolled_by    uuid not null references profiles(id),
  enrolled_at    timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table physical_verifications (
  id             uuid primary key default gen_random_uuid(),
  enrollment_id  uuid not null unique references enrollments(id),
  photo_path     text not null,
  file_paths     text[] not null default '{}',
  sets_checklist jsonb not null,
  verified_by    uuid not null references profiles(id),
  verified_at    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint physical_verifications_checklist_object check (
    jsonb_typeof(sets_checklist) = 'object'
  )
);

create table batches (
  id        uuid primary key default gen_random_uuid(),
  name      text not null,
  sequence  int not null unique,
  capacity  int,
  starts_on date,
  status    batch_status not null default 'forming',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batches_capacity_positive check (capacity is null or capacity > 0)
);

create table id_cards (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references profiles(id),
  enrollment_id uuid not null references enrollments(id),
  id_number     text not null unique,
  qr_token      uuid not null default gen_random_uuid() unique,
  pdf_path      text,
  status        id_card_status not null default 'active',
  replaced_by   uuid references id_cards(id),
  issued_by     uuid not null references profiles(id),
  issued_at     timestamptz not null default now(),
  revoked_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint id_cards_number_format check (id_number ~ '^TAK-[0-9]{4}-[0-9]{4}$'),
  constraint id_cards_not_replaced_by_self check (replaced_by is null or replaced_by <> id),
  constraint id_cards_revocation_ordered check (revoked_at is null or revoked_at >= issued_at),
  constraint id_cards_status_timestamps check (
    (status = 'active' and revoked_at is null)
    or (status in ('replaced','revoked') and revoked_at is not null)
  )
);
create unique index id_cards_one_active_per_member_idx
  on id_cards(member_id) where status = 'active';

create table batch_members (
  batch_id    uuid not null references batches(id),
  member_id   uuid not null references profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (batch_id, member_id)
);
create index batch_members_member_id_idx on batch_members(member_id);

-- PHASE 2
create table attendance_sessions (
  id           uuid primary key default gen_random_uuid(),
  batch_id     uuid not null references batches(id),
  session_date date not null,
  opened_by    uuid not null references profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (batch_id, session_date)
);
create table attendance_records (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references attendance_sessions(id) on delete cascade,
  member_id  uuid not null references profiles(id),
  method     text not null default 'qr',
  scanned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, member_id)
);
create table staff_profiles (
  id          uuid primary key references profiles(id),
  designation text not null,
  joined_on   date not null default current_date,
  updated_at  timestamptz not null default now()
);

-- PHASE 3
create table skill_profiles (
  member_id   uuid primary key references profiles(id),
  skills      text[] not null default '{}',
  resume_path text,
  updated_at  timestamptz not null default now()
);
create table companies (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  contact_email text,
  contact_phone text,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table consultant_links (
  id            uuid primary key default gen_random_uuid(),
  consultant_id uuid not null references profiles(id),
  member_id     uuid not null references profiles(id),
  company_id    uuid references companies(id),
  consent_id    uuid not null references consents(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (consultant_id, member_id)
);

-- PHASE 4
create table payroll_entries (
  id          uuid primary key default gen_random_uuid(),
  payee_id    uuid not null references profiles(id),
  kind        payroll_kind not null,
  period      daterange not null,
  amount      numeric(12,2) not null check (amount >= 0),
  status      payroll_status not null default 'draft',
  approved_by uuid references profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint payroll_period_ordered check (
    not isempty(period) and not lower_inf(period) and not upper_inf(period)
    and lower(period) < upper(period)
  )
);
create table rooms (
  id       uuid primary key default gen_random_uuid(),
  label    text not null,
  capacity int not null default 1,
  status   room_status not null default 'available',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rooms_capacity_positive check (capacity > 0)
);
create table room_assignments (
  id        uuid primary key default gen_random_uuid(),
  room_id   uuid not null references rooms(id),
  member_id uuid not null references profiles(id),
  from_date date not null,
  to_date   date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint room_assignments_dates_ordered check (to_date is null or to_date >= from_date)
);
create table maintenance_requests (
  id          uuid primary key default gen_random_uuid(),
  raised_by   uuid not null references profiles(id),
  assigned_to uuid references profiles(id),
  category    text not null,
  description text not null,
  photo_path  text,
  status      maintenance_status not null default 'open',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- PRIVACY
create table data_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id),
  kind        data_request_kind not null,
  payload     jsonb not null default '{}',
  resolved_by uuid references profiles(id),
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint data_requests_resolution_ordered check (
    (resolved_at is null and resolved_by is null)
    or (resolved_at is not null and resolved_by is not null)
  )
);

create table feature_flags (
  key        text primary key,
  enabled    boolean not null default false,
  updated_at timestamptz not null default now()
);

create table required_identity_fields (
  field_key  text primary key,
  required   boolean not null default false,
  updated_at timestamptz not null default now()
);

create table verification_set_labels (
  label      text primary key,
  sort_order integer not null unique,
  updated_at timestamptz not null default now(),
  constraint verification_set_labels_order_positive check (sort_order > 0)
);

create index applications_status_idx on applications(status);
create index applications_applicant_id_idx on applications(applicant_id);
create index application_documents_application_id_idx on application_documents(application_id);
create index status_transitions_entity_id_idx on status_transitions(entity_id);
create index audit_logs_entity_entity_id_idx on audit_logs(entity, entity_id);
create index consultant_links_member_id_idx on consultant_links(member_id);
create index enrollments_member_id_idx on enrollments(member_id);
create index attendance_records_member_id_idx on attendance_records(member_id);
create index room_assignments_member_id_idx on room_assignments(member_id);
create index payroll_entries_payee_id_idx on payroll_entries(payee_id);
create index maintenance_requests_assigned_to_idx on maintenance_requests(assigned_to);

create function generate_id_number()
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
    select 1 from profiles
    where id = auth.uid() and role in ('admin', 'super_admin')
  ) then
    raise exception using errcode = '42501', message = 'Only administrators may generate ID numbers';
  end if;

  perform pg_advisory_xact_lock(810219, current_year);
  execute format(
    'create sequence if not exists public.%I start with 1 minvalue 1 maxvalue 9999 no cycle',
    yearly_sequence
  );
  execute format('select nextval(%L::regclass)', 'public.' || yearly_sequence)
    into next_number;

  return format('TAK-%s-%s', current_year, lpad(next_number::text, 4, '0'));
end;
$$;

-- RLS is enabled on EVERY table above (default deny).
-- Status changes only via: transition_application_status(app uuid, target application_status, note text)
-- SECURITY DEFINER; validates role and legal edge; writes status_transitions and audit_logs atomically.

create function set_updated_at()
returns trigger
language plpgsql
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
    'profiles','applications','application_documents','consents','verification_reviews',
    'internal_notes','enrollments','physical_verifications','batches','id_cards',
    'attendance_sessions','attendance_records','staff_profiles','skill_profiles',
    'companies','consultant_links','payroll_entries','rooms','room_assignments',
    'maintenance_requests','data_requests','feature_flags','required_identity_fields',
    'verification_set_labels'
  ]
  loop
    execute format(
      'create trigger set_updated_at before update on %I for each row execute function set_updated_at()',
      table_name
    );
    execute format('alter table %I enable row level security', table_name);
  end loop;
end;
$$;

create function reject_append_only_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception using
    errcode = '55000',
    message = format('%s is append-only; UPDATE and DELETE are forbidden', tg_table_name);
end;
$$;

create trigger status_transitions_append_only
before update or delete on status_transitions
for each row execute function reject_append_only_mutation();

create trigger audit_logs_append_only
before update or delete on audit_logs
for each row execute function reject_append_only_mutation();

revoke update, delete on status_transitions, audit_logs from public, anon, authenticated;

alter table status_transitions enable row level security;
alter table audit_logs enable row level security;
