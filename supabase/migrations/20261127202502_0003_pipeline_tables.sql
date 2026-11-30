create table public.status_transitions (
  id bigint generated always as identity primary key,
  entity text not null default 'application',
  entity_id uuid not null,
  from_status public.application_status,
  to_status public.application_status not null,
  actor_id uuid not null references public.profiles (id),
  note text,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id),
  action text not null,
  entity text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.verification_reviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id),
  checklist jsonb not null default '{}'::jsonb,
  decision public.review_decision not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.internal_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index status_transitions_entity_id_idx on public.status_transitions (entity_id);
create index audit_logs_entity_entity_id_idx on public.audit_logs (entity, entity_id);
create index verification_reviews_application_id_idx
  on public.verification_reviews (application_id);
create index internal_notes_application_id_idx on public.internal_notes (application_id);
