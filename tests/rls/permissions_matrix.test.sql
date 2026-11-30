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

insert into permission_contract values
  ('profiles', 'RU', 'RU', 'RU', 'RU', 'R', 'R', 'R', 'RU', 'CRUD'),
  ('applications', 'CR', 'R', 'R', 'R', '', '', 'R', 'R', 'R'),
  ('application_documents', 'CR', 'R', 'R', 'R', '', '', 'RU', 'R', 'CRUD'),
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

select plan(((select count(*) from permission_contract) * 9 * 5 + 1)::integer);

select is(
  (select count(*) from permission_contract),
  23::bigint,
  'permission contract covers every table listed in docs/permissions.md'
);

do $$
declare
  access_row record;
  operation_row record;
  table_has_rls boolean;
  guarded_policy_exists boolean;
  unguarded_policy_exists boolean;
  operation_code text;
begin
  for access_row in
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
    ) as role_access(role_name, operations)
  loop
    select c.relrowsecurity into table_has_rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = access_row.table_name;
    perform ok(
      coalesce(table_has_rls, false),
      format('%s has RLS for role %s', access_row.table_name, access_row.role_name)
    );

    for operation_row in
      select * from (values
        ('SELECT', 'R'),
        ('INSERT', 'C'),
        ('UPDATE', 'U'),
        ('DELETE', 'D')
      ) as ops(operation_name, operation_code)
    loop
      operation_code := operation_row.operation_code;
      if position(operation_code in access_row.operations) > 0 then
        select exists (
          select 1
          from pg_policies p
          where p.schemaname = 'public'
            and p.tablename = access_row.table_name
            and p.cmd in (operation_row.operation_name, 'ALL')
            and p.roles @> array['authenticated']::name[]
            and case operation_row.operation_name
              when 'SELECT' then p.qual is not null
              when 'INSERT' then p.with_check is not null
              when 'UPDATE' then p.qual is not null and p.with_check is not null
              when 'DELETE' then p.qual is not null
            end
        ) into guarded_policy_exists;
        perform ok(
          coalesce(guarded_policy_exists, false),
          format('%s.%s has a guarded %s policy for documented role %s',
            access_row.table_name, operation_row.operation_name, operation_row.operation_name, access_row.role_name)
        );
      else
        select exists (
          select 1
          from pg_policies p
          where p.schemaname = 'public'
            and p.tablename = access_row.table_name
            and p.cmd in (operation_row.operation_name, 'ALL')
            and p.roles @> array['authenticated']::name[]
            and case operation_row.operation_name
              when 'SELECT' then coalesce(trim(p.qual), '') in ('true', '(true)')
              when 'INSERT' then coalesce(trim(p.with_check), '') in ('true', '(true)')
              when 'UPDATE' then coalesce(trim(p.qual), '') in ('true', '(true)')
                or coalesce(trim(p.with_check), '') in ('true', '(true)')
              when 'DELETE' then coalesce(trim(p.qual), '') in ('true', '(true)')
            end
        ) into unguarded_policy_exists;
        perform ok(
          not coalesce(unguarded_policy_exists, false),
          format('%s.%s has no unguarded %s policy for denied role %s',
            access_row.table_name, operation_row.operation_name, operation_row.operation_name, access_row.role_name)
        );
      end if;
    end loop;
  end loop;
end;
$$;

select * from finish();
rollback;
