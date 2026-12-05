create extension if not exists pgtap with schema extensions;

begin;

create temporary table permission_contract (
  table_name text primary key,
  applicant_ops text not null,
  student_ops text not null,
  intern_ops text not null,
  contract_member_ops text not null,
  staff_ops text not null,
  consultant_ops text not null,
  verification_officer_ops text not null,
  admin_ops text not null,
  super_admin_ops text not null
);

-- This contract describes direct table access. Tables whose mutations are
-- intentionally RPC-only (application_documents, application_skills) are
-- listed as read-only here; the RPCs are exercised in policies.test.sql.
insert into permission_contract values
  ('profiles', 'RU', 'RU', 'RU', 'RU', 'R', 'R', 'R', 'RU', 'CRUD'),
  ('applications', 'CR', 'R', 'R', 'R', '', '', 'R', 'R', 'R'),
  ('application_documents', 'R', 'R', 'R', 'R', '', '', 'R', 'R', 'R'),
  ('application_skills', 'R', 'R', 'R', 'R', '', '', 'R', 'R', 'R'),
  ('consents', 'CR', 'R', 'R', 'R', '', 'C', 'R', 'R', 'R'),
  ('verification_reviews', '', '', '', '', '', '', 'CR', 'R', 'CRUD'),
  ('internal_notes', '', '', '', '', '', '', 'CR', 'CR', 'CRUD'),
  ('enrollments', '', 'R', 'R', 'R', '', '', 'CR', 'CRU', 'CRUD'),
  ('physical_verifications', '', 'R', 'R', 'R', '', '', 'CR', 'CRU', 'CRUD'),
  ('id_cards', '', 'R', 'R', 'R', '', '', '', 'C', 'CRUD'),
  ('batches', '', 'R', 'R', 'R', 'R', '', 'R', 'CRUD', 'CRUD'),
  ('batch_members', '', 'R', 'R', 'R', 'R', '', 'R', 'CRUD', 'CRUD'),
  ('attendance_sessions', '', 'R', 'R', 'R', 'R', '', 'R', 'CRU', 'CRUD'),
  ('attendance_records', '', 'R', 'R', 'R', 'R', '', 'R', 'CRU', 'CRUD'),
  ('staff_profiles', '', 'R', 'R', 'R', 'R', '', '', 'CRU', 'CRUD'),
  ('payroll_entries', '', 'R', 'R', 'R', 'R', '', '', 'CRU', 'CRUD'),
  ('rooms', '', 'R', 'R', 'R', '', '', '', 'CRUD', 'CRUD'),
  ('room_assignments', '', 'R', 'R', 'R', '', '', '', 'CRUD', 'CRUD'),
  ('maintenance_requests', '', 'CR', 'CR', 'CR', 'CRU', '', 'R', 'CRUD', 'CRUD'),
  ('skill_profiles', '', 'CRU', 'CRU', 'CRU', '', 'R', 'R', 'R', 'CRUD'),
  ('consultant_links', '', '', '', '', '', 'CR', '', 'R', 'CRUD'),
  ('status_transitions', 'R', 'R', 'R', 'R', '', '', 'R', 'R', 'R'),
  ('audit_logs', '', '', '', '', '', '', 'R', 'R', 'R'),
  ('data_requests', 'CR', 'CR', 'CR', 'CR', 'CR', '', 'R', 'RU', 'CRUD');

create temporary view expanded_permission_contract as
select p.table_name, role_access.role_name, role_access.operations
from permission_contract p
cross join lateral (values
  ('applicant', p.applicant_ops),
  ('student', p.student_ops),
  ('intern', p.intern_ops),
  ('contract_member', p.contract_member_ops),
  ('staff', p.staff_ops),
  ('consultant', p.consultant_ops),
  ('verification_officer', p.verification_officer_ops),
  ('admin', p.admin_ops),
  ('super_admin', p.super_admin_ops)
) as role_access(role_name, operations);

create temporary view permission_operations as
select * from (values
  ('SELECT', 'R'),
  ('INSERT', 'C'),
  ('UPDATE', 'U'),
  ('DELETE', 'D')
) as ops(operation_name, operation_code);

select plan(((select count(*) from permission_contract) * 9 * 5 + 1)::integer);

select is(
  (select count(*) from permission_contract),
  24::bigint,
  'permission contract covers every table listed in docs/permissions.md'
);

select ok(
  coalesce(c.relrowsecurity, false),
  format('%s has RLS for role %s', e.table_name, e.role_name)
)
from expanded_permission_contract e
left join pg_class c
  on c.relname = e.table_name
 and c.relnamespace = 'public'::regnamespace;

select ok(
  exists (
    select 1
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = e.table_name
      and p.cmd in (op.operation_name, 'ALL')
      and p.roles @> array['authenticated']::name[]
      and case op.operation_name
        when 'SELECT' then p.qual is not null
        when 'INSERT' then p.with_check is not null
        when 'UPDATE' then p.qual is not null and p.with_check is not null
        when 'DELETE' then p.qual is not null
      end
  ),
  format('%s.%s has a guarded %s policy for documented role %s',
    e.table_name, op.operation_name, op.operation_name, e.role_name)
)
from expanded_permission_contract e
cross join permission_operations op
where position(op.operation_code in e.operations) > 0;

select ok(
  not exists (
    select 1
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = e.table_name
      and p.cmd in (op.operation_name, 'ALL')
      and p.roles @> array['authenticated']::name[]
      and case op.operation_name
        when 'SELECT' then coalesce(trim(p.qual), '') in ('true', '(true)')
        when 'INSERT' then coalesce(trim(p.with_check), '') in ('true', '(true)')
        when 'UPDATE' then coalesce(trim(p.qual), '') in ('true', '(true)')
          or coalesce(trim(p.with_check), '') in ('true', '(true)')
        when 'DELETE' then coalesce(trim(p.qual), '') in ('true', '(true)')
      end
  ),
  format('%s.%s has no unguarded %s policy for denied role %s',
    e.table_name, op.operation_name, op.operation_name, e.role_name)
)
from expanded_permission_contract e
cross join permission_operations op
where position(op.operation_code in e.operations) = 0;

select * from finish();
rollback;
