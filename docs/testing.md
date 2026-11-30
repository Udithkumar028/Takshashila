# Local test environment

The Supabase project linked to this workspace is labeled `production`. Do not use it for test users, fixtures, migrations, or end-to-end tests. The test scripts refuse Supabase URLs that are not local.

## Start the isolated local stack

1. Start Docker Desktop with the Linux container engine enabled.
2. From the repository root, run `npx supabase start`.
3. Run `npx supabase status` locally and copy the local API URL, anon key, and service-role key into `.env.test.local`. Never paste or commit those keys.
4. Copy `.env.test.example` to `.env.test.local`. Set the local API URL, local keys, a valid 32-byte base64 `DATA_ENCRYPTION_KEY`, and distinct fake passwords for each `TEST_*_PASSWORD` and `E2E_APPLICANT_PASSWORD`.
5. Apply the repository migrations and fake seed data to the local database with `npx supabase db reset`. This command is for the local stack only; do not add `--linked` or `--remote`.
6. Set local Supabase Auth email confirmation off in `supabase/config.jsonc`; local signup can then continue without a real email provider.

`.env.test.local` is ignored by git. Do not copy production keys into it. The user-seeding script checks that the Supabase URL is `localhost`/`127.0.0.1`/`::1` on port `54321` before it creates or updates accounts.

## Run tests

- Unit tests: `npm test`
- RLS and pgTAP tests: `npm run test:rls`
- Seed or refresh the fake role accounts: `npm run test:users`
- Seed accounts and run Playwright Chromium tests: `npm run test:e2e`
- Typecheck and lint: `npm run typecheck`, `npm run lint`
- Production compilation: `npm run build`

The Playwright server runs at `http://127.0.0.1:3101` and uses only the local test environment. Playwright test discovery is restricted to `tests/e2e/**/*.spec.ts`; Vitest unit tests are not loaded by Playwright.
