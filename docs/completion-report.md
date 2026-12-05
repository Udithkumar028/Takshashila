# Takshasila Application Completion Report

**Assessment date:** 2026-12-04  
**Scope:** Current worktree (including uncommitted work), source and documentation review plus the local commands below. This is not a production certification.

## Summary

| Item | Status | Evidence files | Tests | Gaps |
|---|---|---|---|---|
| UC1 applicant | **Built, runtime-unverified** | `src/app/(auth)/signup/page.tsx`; `src/app/api/auth/route.ts`; `src/app/(applicant)/application/actions.ts`; `src/app/(applicant)/application/page.tsx`; `src/components/application/DocumentBar.tsx`; `src/app/(applicant)/application/submitted/page.tsx`; `src/server/crypto.ts`; migration `20261204090000_0011_applicant_skills_and_batch_overrides.sql` | `tests/e2e/auth.spec.ts` and `tests/e2e/uc1-uc2-flow.spec.ts` (**not run**); `tests/unit/validators.test.ts` — PAN/IFSC/passport, Aadhaar checksum and document signatures (**passed**) | Intake now captures education and up to 30 unique skills through the validated `replace_application_skills` RPC. Identity values are encrypted and masked; `savePersonalDetails` now rejects malformed PAN, Aadhaar and passport values server-side. End-to-end behavior is still unverified. |
| UC2 admin | **Built, runtime-unverified** | `src/app/(admin)/admin/verification/page.tsx`; `src/app/(admin)/admin/verification/actions.ts`; `src/lib/verification-checklist.ts`; `src/app/(admin)/admin/enrollment/actions.ts`; `src/app/(admin)/admin/enrollment/page.tsx`; `src/app/(member)/member/page.tsx`; migrations `20261127202503_0004_enrollment_id_batches.sql`, `20261130100000_0007_applicant_review_workflows.sql`, `20261130140000_0009_id_card_pdf_and_consent_ip.sql`, `20261204090000_0011_applicant_skills_and_batch_overrides.sql` | `tests/e2e/uc1-uc2-flow.spec.ts` (**not run**); `tests/unit/authorization.test.ts` (**passed**); `tests/unit/id-card-token.test.ts` (**passed**) | Queue, guided checklist, reason checks, internal notes, re-authenticated/audited reveal, self-review guard, enrollment, physical checklist, ID/PDF/QR, signed download and member dashboard have code evidence. A full batch can now be exceeded only by an admin/super admin with a required reason; the override is audited and row locking serializes assignment. Successful reveal and the complete lifecycle remain unverified at runtime. |
| Security | **Partly verified** | `supabase/migrations/20261127202505_0006_rls_and_helpers.sql`; `20261130100000_0007_applicant_review_workflows.sql`; `20261130123000_0008_application_column_grants.sql`; `20261201125500_0010_auth_rate_limits_and_signup_phone.sql`; `20261204090000_0011_applicant_skills_and_batch_overrides.sql`; `src/server/supabase.ts`; `src/lib/auth/rate-limit.ts`; `src/app/api/applications/[applicationId]/documents/route.ts` | `tests/unit/authorization.test.ts` and `tests/unit/crypto.test.ts` (**passed**); `tests/rls/policies.test.sql`, `tests/rls/permissions_matrix.test.sql`, `tests/rls/auth_rate_limits.test.sql` (**not executed: local DB not running**) | RLS, column grants and status-write revocation are present; transitions go through `transition_application_status()`. Rate limiting now covers auth flows plus application mutations, document upload and document delete. Runtime RLS enforcement and applied-migration state are still unverified. |
| Auth setup | **Built, runtime-unverified** | `src/app/api/auth/route.ts`; `src/app/auth/callback/route.ts`; `src/components/auth/turnstile-captcha.tsx`; `src/lib/schemas/auth.ts`; `src/lib/auth/rate-limit.ts`; `docs/auth-setup.md`; `.env.example`; `scripts/test-smtp.mjs` | `tests/unit/auth.test.ts` — schemas, CAPTCHA requirement, rate-limit rules and same-origin checks (**passed**); `tests/e2e/auth.spec.ts` — four mocked browser flows (**not run**) | Signup, email verification, password login, email-code login, recovery, reset and email OTP have code evidence. Redirect guidance and SMTP diagnostics are documented. Supabase Dashboard SMTP/CAPTCHA settings and the real redirect allowlist were not verified. |
| Deployment readiness | **Partly verified** | `package.json`; `.env.example`; `.env.test.example`; `.gitignore`; `docs/auth-setup.md`; `docs/run-local.md`; eleven migration files; `scripts/check-bundle-secrets.mjs` | `npm run build` (**passed**); `npm run check:bundle` (**passed**); `tests/unit/env.test.ts` (**passed**) | Build, environment-name documentation, env-file ignores and the browser bundle scan pass. The local Supabase stack is not running, so no applied-migration matrix exists. Production environment, mail/CAPTCHA configuration and deployment redirects remain unverified. |

### Completion score

- **Fully built and tested:** 0 / 5 top-level items.
- **Fully built but untested:** 3 / 5 top-level items (UC1, UC2, Auth setup).
- **Partly verified:** 2 / 5 top-level items (Security, Deployment readiness).

The conservative score counts only groups with runtime coverage as "built and tested". Passing unit tests, lint, typecheck, build and the bundle check do not replace RLS and browser runs.

## Commands run and results

Commands were run from the project root.

| Command | Result |
|---|---|
| `npm run lint` | **PASS**, exit 0; 0 errors, 8 warnings. Warnings: six internal `window.location.href` navigation warnings and two `<img>` optimization warnings. |
| `npm run typecheck` | **PASS**, exit 0; TypeScript completed with no reported errors. |
| `npm test` | **PASS**, exit 0; 7 test files passed, 31 tests passed, 0 failed. |
| `npm run build` | **PASS**, exit 0; Next.js 16.4.6 production build compiled, typechecked and generated all 20 routes. |
| `npm run check:bundle` | **PASS**, exit 0; 28 client files scanned, no service-role/encryption-key leakage detected. |
| `npm run format:check` | **FAIL**, exit 1; 76 files reported as unstyled. Most are flagged because the Windows checkout uses CRLF while Prettier expects LF; several long JSX lines are also not Prettier-formatted. Pre-existing style debt, not a runtime failure. |
| `npx supabase status` | **FAIL**, exit 1; no local stack. Error: `failed to inspect container health: No such container: supabase_db_takshasila`. |
| `npm run test:rls` | **NOT RUN**; local Postgres/containers are not running. |
| Playwright suites | **NOT RUN**; `.env.test.local` is absent and the local stack is not running. |

## Environment and migration evidence

Only variable names and validation status are reported; no values are included.

- `.env.example` names: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_LOCAL_CAPTCHA_BYPASS`, `SUPABASE_SERVICE_ROLE_KEY`, `DATA_ENCRYPTION_KEY`, `SIGNED_URL_TTL_SECONDS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`.
- `.env.test.example` names include the local Supabase values, `E2E_APPLICANT_PASSWORD`, `TEST_APPLICANT_B_PASSWORD`, `TEST_VERIFICATION_OFFICER_PASSWORD` and `TEST_ADMIN_PASSWORD`.
- `.env.local` exists but its `NEXT_PUBLIC_SUPABASE_URL` points at a remote Supabase project, not the local stack. `.env.test.local` does not exist. Do not use the remote project for test users, fixtures or browser tests.
- `NEXT_PUBLIC_LOCAL_CAPTCHA_BYPASS` is accepted only in development mode with a localhost Supabase URL; it is ineffective in production builds.
- `.gitignore` ignores `.env` and `.env.*`, permits `.env.example`, and ignores `.seed-local-credentials.json`.
- Migration files present (eleven): `20261127202500_0001_enums_and_extensions.sql`; `20261127202501_0002_core_tables.sql`; `20261127202502_0003_pipeline_tables.sql`; `20261127202503_0004_enrollment_id_batches.sql`; `20261127202504_0005_phase2_to_4_and_privacy.sql`; `20261127202505_0006_rls_and_helpers.sql`; `20261130100000_0007_applicant_review_workflows.sql`; `20261130123000_0008_application_column_grants.sql`; `20261130140000_0009_id_card_pdf_and_consent_ip.sql`; `20261201125500_0010_auth_rate_limits_and_signup_phone.sql`; `20261204090000_0011_applicant_skills_and_batch_overrides.sql`.
- Applied migration status: **unknown**. The local stack was not started and no remote database command was run.

## Changes made during this pass

- `src/lib/auth/rate-limit.ts`: replaced the runtime `authActions` array, used only to derive a type, with an explicit `AuthRateLimitAction` union (lint warning removed).
- `scripts/seed-local.mjs`: removed the unused `applicantClient` parameter and argument from `prepareSubmission` (lint warning removed).
- This report updated to match the current worktree. No application behavior was otherwise changed.

## Top blockers and readiness gaps

1. **RLS not runtime-validated:** the local Supabase containers are not running, so the policy/permission/rate-limit suites did not execute.
2. **End-to-end workflows unverified:** Playwright cannot start without `.env.test.local` and a running local stack.
3. **Applied migrations unknown:** eleven repository migrations exist, but no local or production applied-state evidence was established.
4. **Auth infrastructure unverified:** local and production SMTP, Turnstile/CAPTCHA and redirect allowlists are external settings that were not checked.
5. **Formatting is not enforced cleanly:** `npm run format:check` fails across the repository, largely because of CRLF checkouts on Windows.
6. **Local-only config is committed:** `next.config.ts` contains `allowedDevOrigins: ["192.168.1.23"]`, a machine-specific LAN address. It does not affect production builds but should be made environment-specific or removed.
7. **Identity validation is partial:** PAN, Aadhaar and passport formats are now enforced on save; the existing IFSC validator is not yet applied in `savePersonalDetails`.
8. **Production redirect allowlist unverified:** callback guidance exists, but the actual production host and Supabase redirect URLs are unknown.
9. **LAN HTTP risk:** `docs/run-local.md` correctly warns that plain HTTP on a LAN exposes applicant data; HTTPS is required before real data is entered.

## Assumptions, deviations and unverified items

- The current worktree was treated as the source of truth, including pre-existing modified and untracked files. Features were credited only where source, migration, test or documentation evidence exists.
- A test file existing is not evidence that it passed; Playwright and RLS were not run successfully.
- Environment validation was shape-only. No credential values, tokens, passwords, personal information or database IDs are reproduced here.
- No migration, linked/remote database operation, or remote fallback was run. `npx supabase status` reported the linked project but only inspected local containers.
- The production build regenerated normal ignored `.next` artifacts. Only the two lint-cleanup edits and this report were written in this pass.
