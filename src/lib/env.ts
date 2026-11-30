import { z } from "zod";

/**
 * Browser-safe environment. Only NEXT_PUBLIC_* values belong here.
 *
 * Next.js inlines NEXT_PUBLIC_* variables at build time ONLY when they are referenced as
 * literal `process.env.NEXT_PUBLIC_X` expressions, so each one is read explicitly below
 * instead of passing `process.env` wholesale.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20, "anon key looks too short"),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const result = publicEnvSchema.safeParse(raw);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    // Field names only: never echo values.
    throw new Error(`Invalid public environment variables: ${fields}`);
  }
  return result.data;
}

let cached: PublicEnv | undefined;

/** Validated lazily so `next build` does not require secrets that are only needed at runtime. */
export function getPublicEnv(): PublicEnv {
  cached ??= parsePublicEnv({
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  return cached;
}
