# Local test environment

Use only the Supabase stack defined by this repository. Do not link this project or use `--linked`/`--remote` for tests, fixtures, migrations, or end-to-end tests. Test-user and seed scripts refuse Supabase URLs that are not local.

## Start the isolated local stack

1. Start Docker Desktop with the Linux container engine enabled.
2. From the repository root, run `npx supabase start`.
3. Run `node scripts/setup-local-env.mjs`. It verifies that `supabase status` returns the local API, preserves any existing environment files as ignored backups, and creates `.env.local` and `.env.test.local` with a fresh encryption key and fake test passwords without printing key values.
4. Apply the repository migrations and fake base data to the local database with `npx supabase db reset`. This command is for the local stack only; do not add `--linked` or `--remote`.
5. Local Auth email confirmation remains enabled; inspect email messages at `http://127.0.0.1:54324`. The app's local CAPTCHA bypass is restricted to development mode and a localhost Supabase URL.
6. Run `npm run seed:local` for fake applicant workflow states, staff roles, document types, checklist sets, and two batches.

`.env.test.local` is ignored by git. Do not copy production keys into it. The user-seeding script checks that the Supabase URL is `localhost`/`127.0.0.1`/`::1` on port `54321` before it creates or updates accounts.

## Run tests

- Unit tests: `npm test`
- RLS and pgTAP tests against local Postgres: `npm run test:rls`
- Seed or refresh the fake role accounts: `npm run test:users`
- Seed test staff accounts: `npm run test:users`; load `.env.test.local` into the PowerShell process and run `npx playwright test` for the integrated Chromium flow.
- Typecheck and lint: `npm run typecheck`, `npm run lint`
- Production compilation: `npm run build`

The Playwright server runs at `http://127.0.0.1:3101` and uses only the local test environment. Playwright test discovery is restricted to `tests/e2e/**/*.spec.ts`; Vitest unit tests are not loaded by Playwright.
