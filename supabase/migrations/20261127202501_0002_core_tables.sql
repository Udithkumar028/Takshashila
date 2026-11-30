create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'applicant',
  full_name text not null,
  phone text,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.profiles (id),
  status public.application_status not null default 'registered',
  full_name text not null,
  dob date not null,
  gender text,
  address jsonb not null,
  photo_path text,
  pan_encrypted bytea,
  pan_last4 text,
  bank_account_encrypted bytea,
  bank_last4 text,
  aadhaar_encrypted bytea,
  aadhaar_last4 text,
  passport_encrypted bytea,
  passport_last4 text,
  bank_ifsc text,
  emergency_contact_name text,
  emergency_contact_phone text,
  submitted_at timestamptz,
  closed_at timestamptz,
  close_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint applications_dob_not_future check (dob <= current_date),
  constraint applications_pan_last4_length check (pan_last4 is null or char_length(pan_last4) = 4),
  constraint applications_bank_last4_length check (
    bank_last4 is null or char_length(bank_last4) = 4
  ),
  constraint applications_aadhaar_last4_length check (
    aadhaar_last4 is null or char_length(aadhaar_last4) = 4
  ),
  constraint applications_passport_last4_length check (
    passport_last4 is null or char_length(passport_last4) = 4
  ),
  constraint applications_close_dates_ordered check (
    closed_at is null or submitted_at is null or closed_at >= submitted_at
  ),
  constraint one_open_application unique (applicant_id) deferrable initially deferred
);

create table public.application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  doc_type public.doc_type not null,
  storage_path text not null,
  status public.doc_status not null default 'pending',
  consent_id uuid,
  uploaded_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  application_id uuid references public.applications (id) on delete cascade,
  doc_type public.doc_type,
  consent_text_version text not null,
  consent_text text not null,
  accepted_at timestamptz not null default now(),
  ip_address inet,
  updated_at timestamptz not null default now()
);

alter table public.application_documents
  add constraint application_documents_consent_fk
  foreign key (consent_id) references public.consents (id);

create index applications_status_idx on public.applications (status);
create index applications_applicant_id_idx on public.applications (applicant_id);
create index application_documents_application_id_idx
  on public.application_documents (application_id);
