import "server-only";

import { createHmac } from "node:crypto";

import { createSupabaseServiceClient } from "@/server/supabase";
import { getServerEnv } from "@/server/env";

const windowSeconds = 15 * 60;

const rules = {
  signup: [
    { suffix: "ip", limit: 5 },
    { suffix: "email", limit: 5 },
  ],
  login: [
    { suffix: "ip", limit: 10 },
    { suffix: "email", limit: 10 },
  ],
  "forgot-password": [
    { suffix: "ip", limit: 5 },
    { suffix: "email", limit: 5 },
  ],
  "resend-verification": [
    { suffix: "ip", limit: 5 },
    { suffix: "email", limit: 5 },
  ],
  "login-otp": [
    { suffix: "ip", limit: 5 },
    { suffix: "email", limit: 5 },
  ],
  "verify-signup": [
    { suffix: "ip", limit: 5 },
    { suffix: "email", limit: 5 },
  ],
  "verify-login-otp": [
    { suffix: "ip", limit: 5 },
    { suffix: "email", limit: 5 },
  ],
  "verify-recovery-otp": [
    { suffix: "ip", limit: 5 },
    { suffix: "email", limit: 5 },
  ],
  "reset-password": [
    { suffix: "ip", limit: 5 },
    { suffix: "email", limit: 5 },
  ],
  "application-mutation": [
    { suffix: "ip", limit: 20 },
    { suffix: "user", limit: 30 },
  ],
  "document-upload": [
    { suffix: "ip", limit: 40 },
    { suffix: "user", limit: 12 },
  ],
  "document-delete": [
    { suffix: "ip", limit: 20 },
    { suffix: "user", limit: 20 },
  ],
} as const;

export type AuthRateLimitAction =
  | "signup"
  | "login"
  | "forgot-password"
  | "resend-verification"
  | "login-otp"
  | "verify-signup"
  | "verify-login-otp"
  | "verify-recovery-otp"
  | "reset-password";
export type ApplicationRateLimitAction = "application-mutation" | "document-upload" | "document-delete";

export function hashRateLimitSubject(scope: string, subject: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${scope}\u0000${subject.trim().toLowerCase()}`)
    .digest("hex");
}

function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim();
  return ip || "unknown";
}

function tooManyRequests(retryAfterSeconds: number): Response {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return Response.json(
    {
      error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      retryAfterSeconds,
    },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds), "Cache-Control": "no-store" } },
  );
}

async function checkRateLimit(
  requestHeaders: Headers,
  action: keyof typeof rules,
  subjectValue: string | undefined,
): Promise<Response | null> {
  const ip = clientIp(requestHeaders);
  const subjects = rules[action].map((rule) => ({
    scope: `${action}:${rule.suffix}`,
    subject: rule.suffix === "ip" ? ip : subjectValue?.trim().toLowerCase(),
    limit: rule.limit,
  }));
  const secret = getServerEnv().SUPABASE_SERVICE_ROLE_KEY;
  const supabase = createSupabaseServiceClient();
  let maxRetrySeconds = 0;

  for (const subject of subjects) {
    if (!subject.subject) continue;
    const { data, error } = await supabase.rpc("consume_auth_rate_limit", {
      p_scope: subject.scope,
      p_subject_hash: hashRateLimitSubject(subject.scope, subject.subject, secret),
      p_limit: subject.limit,
      p_window_seconds: windowSeconds,
    });

    if (error) {
      const migrationMissing = error.code === "PGRST202" || error.code === "42883";
      return Response.json(
        {
          error: migrationMissing
            ? "Request protection is not installed yet. Ask an administrator to apply the pending auth migration."
            : "Request protection is temporarily unavailable. Please try again shortly.",
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = data[0];
    if (!result) {
      return Response.json(
        { error: "Request protection returned an invalid response. Please try again shortly." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (!result.allowed) maxRetrySeconds = Math.max(maxRetrySeconds, result.retry_after_seconds);
  }

  return maxRetrySeconds > 0 ? tooManyRequests(maxRetrySeconds) : null;
}

export function checkAuthRateLimit(
  request: Request,
  action: AuthRateLimitAction,
  email?: string,
): Promise<Response | null> {
  return checkRateLimit(request.headers, action, email);
}

export function checkApplicationRateLimit(
  requestHeaders: Headers,
  action: ApplicationRateLimitAction,
  userId: string,
): Promise<Response | null> {
  return checkRateLimit(requestHeaders, action, userId);
}

export async function rateLimitErrorMessage(response: Response): Promise<string> {
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("error" in body) || typeof body.error !== "string") {
    throw new Error("Rate limiter returned an invalid error response.");
  }
  return body.error;
}

export const authRateLimitWindowSeconds = windowSeconds;
export const authRateLimitRules = rules;
