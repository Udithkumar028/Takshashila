insert into public.batches (name, sequence, capacity, status)
values
  ('Batch 1', 1, 30, 'forming'),
  ('Batch 2', 2, 30, 'forming'),
  ('Batch 3', 3, 30, 'forming')
on conflict (sequence) do update
set name = excluded.name,
    capacity = excluded.capacity,
    status = excluded.status;

insert into public.required_identity_fields (field_key, required)
values
  ('pan', false),
  ('bank_account', false),
  ('aadhaar', false),
  ('passport', false)
on conflict (field_key) do update set required = excluded.required;

insert into public.verification_set_labels (label, sort_order)
values
  ('Set 1', 1),
  ('Set 2', 2),
  ('Set 3', 3)
on conflict (label) do update set sort_order = excluded.sort_order;

insert into public.feature_flags (key, enabled)
values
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
