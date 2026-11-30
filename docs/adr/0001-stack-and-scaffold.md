# ADR 0001: Stack, versions and scaffold conventions

Status: accepted (Step 1)

## Context

Takshasila is a private, role-based organization platform that must run on free tiers only
(Vercel Hobby, Supabase Free, GitHub Actions). A future Expo app should be able to reuse the
business logic.

## Decisions

1. **Single Next.js repo** (App Router, TypeScript strict). Route groups `(auth)`, `(applicant)`,
   `(admin)`, `(staff)` are created as the features arrive.
2. **Exact version pinning** in `package.json` (no `^`). Upgrades are deliberate PRs.
3. **TypeScript 6.0.x, not 7.x.** `typescript-eslint` (required by `eslint-config-next`) declares a
   peer range of `<6.1.0`. Revisit when it supports 7.
4. **ESLint 9.x, not 10.x.** `eslint-plugin-import` and `eslint-plugin-jsx-a11y`, both pulled in by
   `eslint-config-next`, declare peer ranges that stop at 9. Revisit when they add 10.
5. **Tailwind CSS 4** via `@tailwindcss/postcss`; theme tokens live in `src/app/globals.css`.
6. **shadcn/ui** components are copied into `src/components/ui` and owned by us.
7. **Validated environment, read lazily.** `src/lib/env.ts` (browser-safe) and `src/server/env.ts`
   (guarded by `server-only`). Errors name the failing field but never echo a value.
8. **Secrets never reach the client.** Enforced three ways: `server-only` import guard, an ESLint
   `no-restricted-imports` rule for UI code, and `npm run check:bundle` in CI after the build.
9. **Security headers** are set globally in `next.config.ts`. A Content-Security-Policy is deferred
   to the security review step because it must be tuned against real pages and Supabase endpoints.
10. **CI**: Prettier check, ESLint, typecheck, Vitest, build, bundle secret scan, and a separate
    gitleaks job over full git history.

## Consequences

- Dependency updates require manual bumps, which is intentional for a security-sensitive app.
- Pinned TypeScript/ESLint majors lag the latest releases until the tooling ecosystem catches up.
