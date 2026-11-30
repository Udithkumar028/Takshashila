create extension if not exists pgcrypto with schema extensions;

create type public.app_role as enum (
  'applicant',
  'student',
  'intern',
  'contract_member',
  'staff',
  'verification_officer',
  'admin',
  'super_admin',
  'consultant'
);

create type public.application_status as enum (
  'registered',
  'application_submitted',
  'under_review',
  'waiting',
  'needs_correction',
  'manually_verified',
  'enrolled',
  'physically_verified',
  'id_generated',
  'active_in_batch',
  'rejected',
  'closed'
);

create type public.doc_type as enum (
  'photo',
  'pan',
  'bank_proof',
  'address_proof',
  'education',
  'aadhaar',
  'passport',
  'other'
);

create type public.doc_status as enum ('pending', 'verified', 'rejected', 'superseded');
create type public.review_decision as enum ('approved', 'rejected', 'needs_correction');
create type public.batch_status as enum ('forming', 'active', 'completed', 'archived');
create type public.id_card_status as enum ('active', 'replaced', 'revoked');
create type public.payroll_kind as enum ('staff_salary', 'contract_stipend', 'intern_stipend');
create type public.payroll_status as enum ('draft', 'approved', 'paid', 'void');
create type public.room_status as enum ('available', 'occupied', 'maintenance');
create type public.maintenance_status as enum ('open', 'in_progress', 'resolved', 'closed');
create type public.data_request_kind as enum ('correction', 'deletion', 'export');
