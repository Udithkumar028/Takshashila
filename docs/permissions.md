# Role-Permission Matrix

Enforced by RLS; Server Actions re-check.

Legend: C = create, R = read, U = update, D = delete. "own" = own rows only. "-" = denied. "R*" = masked fields only (last 4). "RPC" = only through the database function.

| Table | applicant | student / intern / contract_member | staff | consultant | verification_officer | admin | super_admin |
|---|---|---|---|---|---|---|---|
| profiles | RU own | RU own | R staff directory | R linked | R all | RU all | CRUD all |
| applications | CR own (no status writes) | R own | - | - | R all | R all | R all |
| applications (status) | - | - | - | - | via RPC | via RPC | via RPC |
| application_documents | CR own (writes via RPC) | R own | - | - | R all + verify status (RPC) | R all | R all |
| application_skills | CR own (validated RPC) | R own | - | - | R all | R all | R all |
| consents | C own, R own | R own | - | C (share) | R all | R all | R all |
| verification_reviews | - | - | - | - | CR own | R all | R all |
| internal_notes | - | - | - | - | CR | CR | CRUD |
| enrollments | - | R own | - | - | C after verify | CRU | CRUD |
| physical_verifications | - | R own | - | - | C | CRU | CRUD |
| id_cards | - | R own | - | - | - | C (generate) | CRUD |
| batches / batch_members | - | R own batch | R | - | R | CRUD | CRUD |
| attendance_* | - | R own, C via QR scan | R | - | R | CRU | CRUD |
| staff_profiles / payroll_* | - | R own (pay) | R own | - | - | CRU | CRUD |
| rooms / room_assignments | - | R own | - | - | - | CRUD | CRUD |
| maintenance_requests | - | CR own | CRU assigned | - | R | CRUD | CRUD |
| skill_profiles / resumes | - | CRU own | - | R* shared with consent | R | R | CRUD |
| consultant_links | - | R own | - | CR own | - | R | CRUD |
| status_transitions | R own transitions | R own transitions | - | - | R | R | R (append-only: nobody gets I, U or D) |
| audit_logs | - | - | - | - | R | R | R (append-only: nobody gets U or D) |
| data_requests | CR own | CR own | CR own | - | R | RU | CRUD |
| PAN / bank full reveal | - | - | - | - | re-auth + audit | - | re-auth + audit |

## Notes
- Consultants see only members linked to them through a consent-backed consultant_links row.
- Full sensitive values (PAN, bank account) are never returned by normal queries; only the reveal action returns them, after password re-authentication, and it writes an audit row.
- Applicants cannot change their own role or application status.
- Applicants manage application-specific skills only through the validated `replace_application_skills` RPC; reviewers can read but not write them.
- Application document rows and the storage paths they reference are written only through `register_application_document`, `supersede_application_document` and `review_application_document`; direct table writes are denied.
- Batch capacity overrides are limited to administrators and super administrators, require a reason, and are audited by the database function.
