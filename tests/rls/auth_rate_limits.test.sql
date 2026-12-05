create extension if not exists pgtap with schema extensions;

begin;

select plan(11);

select ok(
  (select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'auth_rate_limit_buckets'),
  'auth rate-limit buckets have RLS enabled'
);

select ok(
  not has_table_privilege('anon', 'public.auth_rate_limit_buckets', 'select'),
  'anonymous users cannot read rate-limit buckets'
);

select ok(
  not has_table_privilege('authenticated', 'public.auth_rate_limit_buckets', 'select'),
  'authenticated users cannot read rate-limit buckets'
);

select ok(
  not has_function_privilege('anon', 'public.consume_auth_rate_limit(text,text,integer,integer)', 'execute'),
  'anonymous users cannot consume rate-limit buckets'
);

select ok(
  not has_function_privilege('authenticated', 'public.consume_auth_rate_limit(text,text,integer,integer)', 'execute'),
  'authenticated users cannot consume rate-limit buckets'
);

select ok(
  has_function_privilege('service_role', 'public.consume_auth_rate_limit(text,text,integer,integer)', 'execute'),
  'only the service role can call the rate-limit function'
);

select ok(
  (select allowed from public.consume_auth_rate_limit('unit-test', repeat('a', 64), 1, 900)),
  'the first request in a rate-limit window is allowed'
);

select ok(
  not (select allowed from public.consume_auth_rate_limit('unit-test', repeat('a', 64), 1, 900)),
  'requests above the configured limit are denied'
);

select ok(
  (select retry_after_seconds > 0 from public.consume_auth_rate_limit('unit-test', repeat('a', 64), 1, 900)),
  'a denied request receives a positive retry delay'
);

select throws_ok(
  $$ select * from public.consume_auth_rate_limit('unit-test', repeat('a', 64), 1, 10) $$,
  '22023',
  'Invalid auth rate limit parameters',
  'invalid rate-limit window settings are rejected'
);

select throws_ok(
  $$ select * from public.consume_auth_rate_limit(null, repeat('a', 64), 1, 900) $$,
  '22023',
  'Invalid auth rate limit parameters',
  'null rate-limit parameters are rejected'
);

select * from finish();

rollback;
