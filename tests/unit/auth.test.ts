import { describe, expect, it } from "vitest";

import { authRateLimitRules, authRateLimitWindowSeconds, hashRateLimitSubject } from "@/lib/auth/rate-limit";
import { isSameOriginAuthRequest } from "@/lib/auth/request-origin";
import {
  authRequestSchema,
  emailActionSchema,
  otpActionSchema,
  resetPasswordSchema,
  signupSchema,
} from "@/lib/schemas/auth";

describe("authentication schemas", () => {
  it("normalizes signup email and accepts an optional ordinary phone field", () => {
    expect(
      signupSchema.parse({
        action: "signup",
        email: "  APPLICANT@Example.com ",
        password: "correct horse battery",
        fullName: "Asha Menon",
        phone: "+1 (555) 123-4567",
      }),
    ).toMatchObject({ email: "applicant@example.com", phone: "+1 (555) 123-4567" });
  });

  it("rejects short passwords, malformed emails, and incomplete OTPs", () => {
    expect(
      signupSchema.safeParse({
        email: "invalid",
        password: "short",
        fullName: "Asha Menon",
      }).success,
    ).toBe(false);
    expect(otpActionSchema.safeParse({ email: "person@example.com", token: "12345" }).success).toBe(false);
  });

  it("requires matching reset passwords on auth requests", () => {
    expect(resetPasswordSchema.safeParse({ password: "new secure password", confirmPassword: "different password" }).success).toBe(false);
    expect(
      authRequestSchema.safeParse({
        action: "forgot-password",
        email: "invalid-email",
      }).success,
    ).toBe(false);
    expect(
      authRequestSchema.safeParse({
        action: "verify-recovery-otp",
        email: "person@example.com",
        token: "123456",
      }).success,
    ).toBe(true);
    expect(emailActionSchema.safeParse({ email: "person@example.com" }).success).toBe(true);
  });
});

describe("authentication rate limiting", () => {
  it("uses the documented 15-minute limits for email-code and password flows", () => {
    expect(authRateLimitWindowSeconds).toBe(900);
    expect(authRateLimitRules.login).toEqual([
      { suffix: "ip", limit: 10 },
      { suffix: "email", limit: 10 },
    ]);
    expect(authRateLimitRules["login-otp"]).toEqual([
      { suffix: "ip", limit: 5 },
      { suffix: "email", limit: 5 },
    ]);
    expect(authRateLimitRules["reset-password"]).toEqual([
      { suffix: "ip", limit: 5 },
      { suffix: "email", limit: 5 },
    ]);
    expect(authRateLimitRules["verify-recovery-otp"]).toEqual([
      { suffix: "ip", limit: 5 },
      { suffix: "email", limit: 5 },
    ]);
    expect(authRateLimitRules["application-mutation"]).toEqual([
      { suffix: "ip", limit: 20 },
      { suffix: "user", limit: 30 },
    ]);
    expect(authRateLimitRules["document-upload"]).toEqual([
      { suffix: "ip", limit: 40 },
      { suffix: "user", limit: 12 },
    ]);
  });

  it("HMACs normalized subjects without exposing email or IP values", () => {
    const first = hashRateLimitSubject("login:email", " User@Example.com ", "unit-test-secret");
    expect(first).toBe(hashRateLimitSubject("login:email", "user@example.com", "unit-test-secret"));
    expect(first).not.toContain("user@example.com");
    expect(first).not.toBe(hashRateLimitSubject("login:email", "user@example.com", "another-secret"));
    expect(first).not.toBe(hashRateLimitSubject("signup:email", "user@example.com", "unit-test-secret"));
  });
});

describe("authentication request origin check", () => {
  it("accepts same-origin requests and rejects cross-origin or missing-origin requests", () => {
    expect(
      isSameOriginAuthRequest(
        new Request("https://app.example.com/api/auth", {
          headers: { origin: "https://app.example.com", host: "app.example.com" },
        }),
      ),
    ).toBe(true);
    expect(
      isSameOriginAuthRequest(
        new Request("https://app.example.com/api/auth", {
          headers: { origin: "https://attacker.example", host: "app.example.com" },
        }),
      ),
    ).toBe(false);
    expect(
      isSameOriginAuthRequest(
        new Request("https://app.example.com/api/auth", {
          headers: { host: "app.example.com" },
        }),
      ),
    ).toBe(false);
  });
});
