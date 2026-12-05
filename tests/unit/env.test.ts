import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { parsePublicEnv } from "@/lib/env";
import { parseServerEnv } from "@/server/env";

const validKey = randomBytes(32).toString("base64");

describe("parsePublicEnv", () => {
  const valid = {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "a".repeat(40),
  };

  it("accepts a valid environment", () => {
    expect(parsePublicEnv(valid).NEXT_PUBLIC_SUPABASE_URL).toBe("https://abc.supabase.co");
  });

  it("rejects a missing variable and names only the field", () => {
    expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_SUPABASE_URL: undefined })).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/,
    );
  });

  it("rejects a malformed URL", () => {
    expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_SITE_URL: "not a url" })).toThrow(
      /NEXT_PUBLIC_SITE_URL/,
    );
  });
});

describe("parseServerEnv", () => {
  const valid = {
    SUPABASE_SERVICE_ROLE_KEY: "s".repeat(40),
    DATA_ENCRYPTION_KEY: validKey,
  };

  it("accepts a valid environment and applies the signed URL default", () => {
    expect(parseServerEnv(valid).SIGNED_URL_TTL_SECONDS).toBe(120);
  });

  it("treats blank SMTP template values as unconfigured", () => {
    const parsed = parseServerEnv({
      ...valid,
      SMTP_HOST: "",
      SMTP_PORT: "",
      SMTP_USER: "",
      SMTP_PASSWORD: "",
      SMTP_FROM_EMAIL: "",
      SMTP_FROM_NAME: "",
    });
    expect(parsed.SMTP_HOST).toBeUndefined();
    expect(parsed.SMTP_PORT).toBeUndefined();
  });

  it("rejects a partial SMTP configuration", () => {
    expect(() => parseServerEnv({ ...valid, SMTP_HOST: "smtp.example.net" })).toThrow(/SMTP_HOST/);
  });

  it("coerces SIGNED_URL_TTL_SECONDS from a string", () => {
    expect(parseServerEnv({ ...valid, SIGNED_URL_TTL_SECONDS: "60" }).SIGNED_URL_TTL_SECONDS).toBe(
      60,
    );
  });

  it("rejects a TTL outside 30-600 seconds", () => {
    expect(() => parseServerEnv({ ...valid, SIGNED_URL_TTL_SECONDS: "3600" })).toThrow(
      /SIGNED_URL_TTL_SECONDS/,
    );
  });

  it("rejects an encryption key that is not 32 bytes", () => {
    const shortKey = randomBytes(16).toString("base64");
    expect(() => parseServerEnv({ ...valid, DATA_ENCRYPTION_KEY: shortKey })).toThrow(
      /DATA_ENCRYPTION_KEY/,
    );
  });

  it("rejects a missing encryption key", () => {
    expect(() =>
      parseServerEnv({ SUPABASE_SERVICE_ROLE_KEY: valid.SUPABASE_SERVICE_ROLE_KEY }),
    ).toThrow(/DATA_ENCRYPTION_KEY/);
  });

  it("never echoes secret values in the error message", () => {
    const secret = "s".repeat(5) + "-super-secret";
    try {
      parseServerEnv({ SUPABASE_SERVICE_ROLE_KEY: secret, DATA_ENCRYPTION_KEY: "bad" });
      throw new Error("expected parseServerEnv to throw");
    } catch (error) {
      expect(String(error)).not.toContain(secret);
      expect(String(error)).not.toContain('bad"');
    }
  });
});
