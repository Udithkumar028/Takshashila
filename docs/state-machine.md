# Application Status State Machine

Statuses (12): registered, application_submitted, under_review, waiting, needs_correction, manually_verified, enrolled, physically_verified, id_generated, active_in_batch, rejected, closed.

## Transitions

registered
  -> submit (applicant) -> application_submitted
application_submitted
  -> assign / pick up (verification_officer) -> under_review
under_review
  -> approve (verification_officer) -> waiting
  -> request correction (verification_officer) -> needs_correction
  -> reject (verification_officer or admin) -> rejected (terminal)
needs_correction
  -> resubmit (owning applicant only) -> under_review (loop; each pass is logged)
waiting
  -> manual verification passed (verification_officer, checklist complete) -> manually_verified
manually_verified
  -> enroll (admin) -> enrolled
enrolled
  -> physical verification (admin; photo + files + all 3 sets) -> physically_verified
physically_verified
  -> issue ID (admin; PDF + QR) -> id_generated
id_generated
  -> assign batch (admin) -> active_in_batch

Any non-terminal state -> closed or rejected (admin, with a reason).
rejected and closed are terminal. Reopening is a super_admin-only function and is audited.

## Guards (enforced in the database function transition_application_status(), never only on the client)
- The actor's role is checked for every edge.
- needs_correction -> under_review is allowed only for the owning applicant.
- waiting -> manually_verified requires a completed verification_reviews.checklist.
- physically_verified -> id_generated requires a physical_verifications row with all 3 sets ticked.
- id_generated -> active_in_batch requires a batch_members row.
- Batch assignment serializes on the selected batch row. A full batch may be exceeded only by an administrator or super administrator providing a reason; the override is audited.
- Every transition writes status_transitions and audit_logs in the same transaction.
- Direct UPDATE of applications.status is forbidden by RLS.
