# ADR-004: Schema corrections for migrations

Status: accepted

## Context

The initial ERD described the Phase 1–4 schema but had an inconsistent ID-card
cardinality and omitted database constraints, indexes, configuration, and identity
privacy requirements needed by the migrations.

## Decisions and changes

1. **ID-card history:** removed the global unique constraint on `id_cards.member_id`;
   added `id_card_status`, `replaced_by`, `issued_at`, and `revoked_at`; added a partial
   unique index allowing one `active` card per member while retaining replaced/revoked
   cards as history. Each card retains its own immutable ID number and QR token.
2. **Update timestamps:** added `updated_at` to mutable tables that lacked it:
   `application_documents`, `consents`, `verification_reviews`, `internal_notes`,
   `enrollments`, `physical_verifications`, `batches`, `id_cards`, `attendance_sessions`,
   `attendance_records`, `staff_profiles`, `companies`, `consultant_links`,
   `payroll_entries`, `rooms`, `room_assignments`, `maintenance_requests`,
   `data_requests`, `feature_flags`, `required_identity_fields`, and
   `verification_set_labels`. Existing `profiles`, `applications`, and `skill_profiles`
   timestamps are maintained by the same `set_updated_at()` trigger function. Immutable
   audit and status-history rows intentionally have no update timestamp.
   Added `created_at` to `attendance_sessions`, `batches`, and `companies` so these
   mutable records retain a consistent creation time.
3. **Indexes:** added indexes for application status/applicant, batch member,
   application documents, status-transition entity, audit entity/entity ID, consultant
   member, and supporting foreign-key lookups used by row policies.
4. **Constraints:** added four-character last-four checks for PAN, bank account, Aadhaar,
   and passport; TAK ID-number format validation; positive batch/room capacities;
   non-future DOB; ordered close, payroll-period, room-assignment, and request-resolution
   dates; a JSON-object physical-verification checklist; and ID-card status timestamp
   consistency.
5. **Append-only history:** added rejecting UPDATE/DELETE triggers to `audit_logs` and
   `status_transitions`, and revoked UPDATE/DELETE privileges from application roles.
6. **Configuration:** added `required_identity_fields(field_key, required)` and
   `verification_set_labels(label, sort_order)`. Seed values are optional identity
   fields and the ordered labels Set 1, Set 2, Set 3.
7. **Identity privacy:** added `aadhaar_encrypted` and `passport_encrypted` bytea fields
   plus last-four fields on applications; no full Aadhaar/passport number is stored as
   plaintext. Added `aadhaar` and `passport` to `doc_type`.
8. **Feature gating:** added `feature_flags(key, enabled)` and seeded each Phase 2–4
   table feature as disabled.
9. **Concurrency-safe ID numbers:** added a per-year PostgreSQL sequence, serialized
   creation of each yearly sequence with an advisory transaction lock, and
   `generate_id_number()` to produce `TAK-<year>-<four digits>` without duplicate
   sequence values under concurrent calls.
10. **Assigned maintenance requests:** added nullable `assigned_to` so staff read/update
    access can be limited to maintenance requests explicitly assigned to them, as required
    by the permissions matrix.
11. **QR-token uniqueness:** made `id_cards.qr_token` unique so an ID-card QR identifier
    cannot be reused by another card.

## Assumptions

- PAN, bank, Aadhaar, and passport identity fields are optional by default; operators
  may enable requirements through `required_identity_fields`.
- Seed batches 1–3 use a capacity of 30 and remain in the forming state.
- ID numbers are unique per year and the per-year sequence stops rather than wraps at
  9,999, preserving the four-digit format.
- `id_cards.status = 'active'` denotes the current card; a replaced/revoked card must
  record `revoked_at`. The old card's `replaced_by` points to its replacement.
- Verification checklists are JSON objects whose top-level values must all be `true`;
  physical verification must have one `true` value for each configured Set 1–3 label.
