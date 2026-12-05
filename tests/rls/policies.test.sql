create extension if not exists pgtap with schema extensions;

begin;

select plan(19);

select is(
  (
    select count(*)
    from pg_tables
    where schemaname = 'public'
      and not rowsecurity
  ),
  0::bigint,
  'every public table has row-level security enabled'
);

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data
)
values
  (
    '00000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'applicant-a@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Test Applicant A"}'
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'applicant-b@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Test Applicant B"}'
  );

insert into public.applications (id, applicant_id, full_name, dob, address)
values
  (
    '10000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000001',
    'Test Applicant A',
    date '2000-01-01',
    '{}'::jsonb
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000002',
    'Test Applicant B',
    date '2000-01-02',
    '{}'::jsonb
  );

insert into public.application_skills (application_id, skill)
values ('10000000-0000-4000-8000-000000000001', 'Test Skill');

update public.applications
set progress = '{"personal":true,"review":true}'::jsonb
where id = '10000000-0000-4000-8000-000000000001';

insert into public.application_documents (application_id, doc_type, storage_path, doc_key)
select
  '10000000-0000-4000-8000-000000000001',
  case
    when key = 'photo' then 'photo'::public.doc_type
    when key = 'aadhaar' then 'aadhaar'::public.doc_type
    when key = 'pan' then 'pan'::public.doc_type
    when key = 'passport' then 'passport'::public.doc_type
    when key = 'bank_proof' then 'bank_proof'::public.doc_type
    else 'education'::public.doc_type
  end,
  'test/' || key || '.pdf',
  key
from public.required_documents
where required;

insert into public.consents (user_id, application_id, consent_text_version, consent_text)
values (
  '00000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'v1.0',
  'I consent to the processing and verification of this application and confirm the submitted information is accurate.'
);

insert into public.consents (user_id, application_id, consent_text_version, consent_text)
select
  '00000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'v1.0',
  'I consent to the processing and verification of my ' || replace(key, '_', ' ') || ' document.'
from public.required_documents
where required;

insert into storage.objects (bucket_id, name)
values (
  'application-docs',
  '00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/aadhaar/fake.pdf'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);

select is(
  (select count(*) from public.applications where id = '10000000-0000-4000-8000-000000000002'),
  0::bigint,
  'applicant A cannot read applicant B application'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);

select is(
  (select count(*) from public.application_documents
   where application_id = '10000000-0000-4000-8000-000000000001'),
  0::bigint,
  'applicant B cannot read applicant A document rows'
);

select is(
  (select count(*) from public.application_skills
   where application_id = '10000000-0000-4000-8000-000000000001'),
  0::bigint,
  'applicant B cannot read applicant A skills'
);

select is(
  (select count(*) from storage.objects
   where bucket_id = 'application-docs'
     and name like '00000000-0000-4000-8000-000000000001/%'),
  0::bigint,
  'applicant B cannot read applicant A private storage objects'
);

select throws_ok(
  $$select public.audit_sensitive_reveal('10000000-0000-4000-8000-000000000001')$$,
  '42501',
  'Sensitive data reveal is not authorized',
  'applicant cannot reveal another application sensitive values'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
update public.profiles
set role = 'admin'
where id = '00000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);

select throws_ok(
  $$select public.audit_sensitive_reveal('10000000-0000-4000-8000-000000000001')$$,
  '42501',
  'Sensitive data reveal is not authorized',
  'plain admin cannot reveal sensitive values'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);

select throws_ok(
  $$insert into public.application_skills (application_id, skill)
    values ('10000000-0000-4000-8000-000000000001', 'Uncontrolled Skill')$$,
  '42501',
  'permission denied for table application_skills',
  'applicant cannot bypass the validated skills RPC'
);

select lives_ok(
  $$select public.replace_application_skills(
    '10000000-0000-4000-8000-000000000001',
    array['Communication', 'TypeScript']
  )$$,
  'applicant can save skills on their own editable application'
);

select is(
  (select count(*) from public.application_skills
   where application_id = '10000000-0000-4000-8000-000000000001'),
  2::bigint,
  'skills replacement is applied atomically'
);

reset role;
update public.profiles set role = 'applicant'
where id = '00000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);

select throws_ok(
  $$select public.replace_application_skills(
    '10000000-0000-4000-8000-000000000001',
    array['Unauthorized Skill']
  )$$,
  '42501',
  'This application is not editable by this applicant',
  'applicant cannot replace another applicant skills'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);

select throws_ok(
  $$update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-000000000001'$$,
  '42501',
  'Users cannot change their own role',
  'applicant cannot change their own role'
);

select throws_ok(
  $$update public.applications set status = 'application_submitted'
    where id = '10000000-0000-4000-8000-000000000001'$$,
  '42501',
  'permission denied for table applications',
  'applicant cannot update application status directly'
);

select throws_ok(
  $$select public.transition_application_status(
    '10000000-0000-4000-8000-000000000001',
    'waiting',
    'illegal transition test'
  )$$,
  'P0001',
  'Illegal application status transition: registered -> waiting',
  'transition function rejects an illegal edge'
);

select is(
  public.transition_application_status(
    '10000000-0000-4000-8000-000000000001',
    'application_submitted',
    null
  ),
  'application_submitted'::public.application_status,
  'owning applicant can make the legal submit transition'
);

reset role;

select throws_ok(
  $$update public.audit_logs set action = 'tampered'
    where entity_id = '10000000-0000-4000-8000-000000000001'$$,
  '55000',
  'audit_logs is append-only; UPDATE and DELETE are forbidden',
  'audit log updates are rejected'
);

select throws_ok(
  $$delete from public.audit_logs
    where entity_id = '10000000-0000-4000-8000-000000000001'$$,
  '55000',
  'audit_logs is append-only; UPDATE and DELETE are forbidden',
  'audit log deletes are rejected'
);

set local role anon;
select set_config('request.jwt.claim.sub', '', true);

select is(
  (select count(*) from public.profiles),
  0::bigint,
  'anon cannot read profiles'
);

select is(
  (select count(*) from public.applications),
  0::bigint,
  'anon cannot read applications'
);

reset role;

select * from finish();
rollback;
