import "server-only";
import { z } from "zod";

/**
 * Server-only environment. The `server-only` import makes the build fail if any client
 * component (directly or transitively) imports this module.
 */

/** AES-256 needs exactly 32 bytes; we require standard base64 of 32 bytes (44 chars with padding). */
const dataEncryptionKey = z
  .string()
  .regex(/^[A-Za-z0-9+/]{43}=$/, "must be base64 of exactly 32 bytes")
  .refine((value) => Buffer.from(value, "base64").length === 32, "must decode to 32 bytes");

const optionalSmtpString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional(),
);

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, "service role key looks too short"),
  DATA_ENCRYPTION_KEY: dataEncryptionKey,
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(600).default(120),
  SMTP_HOST: optionalSmtpString,
  SMTP_PORT: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().int().min(1).max(65535).optional(),
  ),
  SMTP_USER: optionalSmtpString,
  SMTP_PASSWORD: optionalSmtpString,
  SMTP_FROM_EMAIL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.email().optional(),
  ),
  SMTP_FROM_NAME: optionalSmtpString,
}).superRefine((value, context) => {
  const smtpValues = [
    value.SMTP_HOST,
    value.SMTP_PORT,
    value.SMTP_USER,
    value.SMTP_PASSWORD,
    value.SMTP_FROM_EMAIL,
    value.SMTP_FROM_NAME,
  ];
  const smtpConfigured = smtpValues.some((item) => item !== undefined);
  if (smtpConfigured && smtpValues.some((item) => item === undefined)) {
    context.addIssue({
      code: "custom",
      message: "all SMTP variables must be configured together",
      path: ["SMTP_HOST"],
    });
  }
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(raw);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    // Field names only: never echo values, they are secrets.
    throw new Error(`Invalid server environment variables: ${fields}`);
  }
  return result.data;
}

let cached: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    DATA_ENCRYPTION_KEY: process.env.DATA_ENCRYPTION_KEY,
    SIGNED_URL_TTL_SECONDS: process.env.SIGNED_URL_TTL_SECONDS,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    SMTP_FROM_EMAIL: process.env.SMTP_FROM_EMAIL,
    SMTP_FROM_NAME: process.env.SMTP_FROM_NAME,
  });
  return cached;
}
