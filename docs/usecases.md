# UC1 — Applicant application flow

## UC1.1 Register

1. **Actor:** Applicant. **Trigger:** The applicant opens Create account.
2. The applicant enters an email address and password, submits, and follows the email verification link before signing in.
3. **Status before:** No application. **Status after:** `registered`.
4. **Data created:** Auth account and applicant profile; the application record is created on the first personal-details save.
5. **Errors:** Invalid email or password, duplicate account, missing profile, or unverified email prevents continuing; the form shows the error and does not create an application.

## UC1.2 Personal details

1. **Actor:** Applicant. **Trigger:** The signed-in applicant opens Personal in the application stepper.
2. The applicant enters name, date of birth, gender, address, emergency contact, and mobile. Sensitive identity numbers are encrypted at rest; the applicant can see only masked values after saving.
3. **Status before and after:** `registered` remains `registered`; a correction application remains `needs_correction` until resubmitted.
4. **Data created:** Application personal fields, encrypted identity values and last-four indexes, profile mobile, and saved step progress.
5. **Errors:** Invalid or incomplete fields, a future date of birth, an unauthorized application, or a database error prevents saving and is shown beside the form.

Identity saves validate Aadhaar checksum and PAN/passport formats server-side before encryption. Education and up to 30 unique applicant skills are collected separately; staff can read the saved skills during guided verification.

## UC1.3 Documents

1. **Actor:** Applicant. **Trigger:** The applicant opens Documents.
2. Every configured required and optional document appears at once. The applicant selects, drops, or replaces files independently. Each row displays its upload progress, file, verification state, and any actionable error or reviewer comment. A failed transfer creates no document row and can be retried.
3. **Status before and after:** `registered` or `needs_correction` remains unchanged.
4. **Data created:** A private object at `<user_id>/<application_id>/<doc_key>/<random>.<ext>` and one active document row per document key. Replaced rows become `superseded`.
5. **Errors:** Unsupported MIME or file signature, a file over the configured limit (maximum 5 MB), an unreadable file, an upload failure, or a database failure leaves no active row; any object uploaded before a database failure is removed.

## UC1.4 Review and consent

1. **Actor:** Applicant. **Trigger:** All required documents have uploaded and the applicant opens Review & Consent.
2. The applicant checks the summary of all personal details and documents, accepts the versioned per-document and whole-application consent text `v1.0`, and submits consent.
3. **Status before and after:** `registered` or `needs_correction` remains unchanged.
4. **Data created:** Consent records with text version, accepted text, timestamp, request IP when valid, and an explicit `ip_capture_status` of `unavailable` when no valid IP is available; saved review-step progress.
5. **Errors:** Missing consent, a changed application, or a failed save prevents submission; the applicant remains on the review step and receives a clear error.

## UC1.5 Submit

1. **Actor:** Applicant. **Trigger:** The applicant presses Submit on the consented review step.
2. The server verifies ownership, role, required documents, and consent, then calls `transition_application_status(registered -> application_submitted)`. It shows confirmation and the application tracker.
3. **Status before and after:** `registered` -> `application_submitted`.
4. **Data created:** Status transition and audit entries from the database transition function; submission timestamp.
5. **Errors:** Missing required documents or consent, invalid ownership/role, or a refused transition leaves the application unchanged and displays the reason.

## UC1.6 Correction loop

1. **Actor:** Applicant. **Trigger:** The applicant receives a `needs_correction` decision.
2. The applicant sees only the fields and documents flagged by the reviewer, reads each reason, corrects the flagged items, and resubmits.
3. **Status before and after:** `needs_correction` -> `under_review`.
4. **Data created:** Corrected fields or superseding document rows, resubmission transition and audit entries.
5. **Errors:** A flagged item remains unresolved, a file fails validation, or the database refuses the transition; the application remains in `needs_correction` and the error is displayed.

# UC2 — Admin verification and enrollment flow

## UC2.1 Pick-up

1. **Actor:** Verification officer. **Trigger:** A new submission appears at the top of the oldest-first queue.
2. The officer opens an eligible application and selects Pick up.
3. **Status before and after:** `application_submitted` -> `under_review`.
4. **Data created:** Status transition and audit entries from `transition_application_status()`.
5. **Errors:** A non-officer, an owner reviewing their own application, or an already-picked-up application is refused with an authorization or conflict message.

## UC2.2 Verification

1. **Actor:** Verification officer. **Trigger:** The officer opens an application in `under_review`.
2. The officer follows the eight guided tabs in order: (1) completeness, (2) identity data against documents, (3) cross-document consistency, (4) automatic format hints, (5) education, (6) duplicate and fraud signals, (7) bank proof, and (8) decision. Each checklist item records a result; every failure requires a reason. Automatic format checks are hints, not decisions.
3. **Status before and after:** `under_review` remains `under_review` during review.
4. **Data created:** Versioned verification review with per-item results, reasons, reviewer, timestamp, internal notes, and audited document-view events. Applicant-visible correction comments are kept separate from staff-only notes.
5. **Errors:** Missing checklist results, a failure without a reason, unauthorized reveal, a self-review, or a failed write blocks the affected action and displays the error.

## UC2.3 Decision

1. **Actor:** Verification officer. **Trigger:** The officer chooses a final decision in tab 8.
2. Approve only when the checklist is complete; request correction by selecting fields/documents and entering an applicant-visible reason; or reject with a reason. Approval of an officer's own application is prohibited. If the two-person feature flag is enabled, a second reviewer must approve.
3. **Status before and after:** `under_review` -> `waiting` (approve), `needs_correction` (request correction), or `rejected` (reject).
4. **Data created:** Review and decision reason; database status transition and audit entries.
5. **Errors:** A missing reason, incomplete checklist, self-approval, missing second reviewer when required, or an illegal transition refuses the decision without changing status.

## UC2.4 Manual verification pass, enrollment, and batch assignment

1. **Actor:** Verification officer, then administrator. **Trigger:** An approved application enters `waiting`.
2. An authorized officer records a complete manual verification pass (`waiting` -> `manually_verified`). An administrator enrolls the applicant and sets their member role at enrollment (`manually_verified` -> `enrolled`), records physical verification of originals against the three configured sets (`enrolled` -> `physically_verified`), generates an ID (`physically_verified` -> `id_generated`), then assigns a batch (`id_generated` -> `active_in_batch`).
3. **Status before and after:** `waiting` -> `manually_verified` -> `enrolled` -> `physically_verified` -> `id_generated` -> `active_in_batch`.
4. **Data created:** Manual verification review, enrollment with role, physical verification record, ID card, batch membership, and database status/audit transitions.
5. **Errors:** Incomplete review or physical set, missing enrollment/ID/batch data, invalid role, insufficient permissions, or an illegal transition blocks that stage and leaves the prior status unchanged. A full batch can be exceeded only by an administrator/super administrator with a required, audited reason; assignment is serialized against concurrent requests.
