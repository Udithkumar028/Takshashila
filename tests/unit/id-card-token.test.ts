import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { signIdCardQrToken, verifyIdCardQrToken } from "@/server/id-card-token";

describe("signed ID card QR tokens", () => {
  it("verifies the signed card reference without including member PII", () => {
    const key = randomBytes(32).toString("base64");
    const payload = {
      version: 1 as const,
      cardId: randomUUID(),
      nonce: randomUUID(),
      issuedAt: 1_798_000_000,
    };

    const token = signIdCardQrToken(payload, key);

    expect(verifyIdCardQrToken(token, key)).toEqual(payload);
    expect(token).not.toContain("fullName");
  });

  it("rejects tampered tokens and a different signing key", () => {
    const key = randomBytes(32).toString("base64");
    const token = signIdCardQrToken({
      version: 1,
      cardId: randomUUID(),
      nonce: randomUUID(),
      issuedAt: 1_798_000_000,
    }, key);
    const [payload, signature] = token.split(".");
    if (!payload || !signature) throw new Error("The generated signed token is malformed.");
    const tamperedSignature = `${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`;
    const tampered = `${payload}.${tamperedSignature}`;

    expect(verifyIdCardQrToken(tampered, key)).toBeNull();
    expect(verifyIdCardQrToken(token, randomBytes(32).toString("base64"))).toBeNull();
  });
});
