create table public.auth_rate_limit_buckets (
  scope text not null,
  subject_hash text not null check (subject_hash ~ '^[a-f0-9]{64}$'),
  window_start timestamptz not null,
  attempts integer not null check (attempts > 0),
  primary key (scope, subject_hash, window_start)
);

alter table public.auth_rate_limit_buckets enable row level security;
revoke all on public.auth_rate_limit_buckets from public, anon, authenticated;
grant all on public.auth_rate_limit_buckets to service_role;

create index auth_rate_limit_buckets_window_start_idx
  on public.auth_rate_limit_buckets (window_start);

create function public.consume_auth_rate_limit(
  p_scope text,
  p_subject_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_attempts integer;
begin
  if p_scope is null or p_scope !~ '^[a-z0-9:_-]{1,64}$'
    or p_subject_hash is null or p_subject_hash !~ '^[a-f0-9]{64}$'
    or p_limit is null or p_limit < 1 or p_limit > 1000
    or p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception using errcode = '22023', message = 'Invalid auth rate limit parameters';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  insert into public.auth_rate_limit_buckets (scope, subject_hash, window_start, attempts)
  values (p_scope, p_subject_hash, v_window_start, 1)
  on conflict (scope, subject_hash, window_start)
  do update set attempts = least(public.auth_rate_limit_buckets.attempts + 1, p_limit + 1)
  returning attempts into v_attempts;

  delete from public.auth_rate_limit_buckets
  where window_start < v_now - interval '24 hours';

  return query
  select
    v_attempts <= p_limit,
    greatest(
      1,
      ceil(extract(epoch from (v_window_start + make_interval(secs => p_window_seconds) - v_now)))::integer
    );
end;
$$;

revoke all on function public.consume_auth_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_auth_rate_limit(text, text, integer, integer)
  to service_role;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  insert into public.profiles (id, role, full_name, phone)
  values (
    new.id,
    'applicant',
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Applicant'
    ),
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'phone', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
