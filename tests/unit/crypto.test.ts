import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { decryptSensitiveValue, encryptSensitiveValue } from "@/server/crypto";

describe("sensitive value encryption", () => {
  const key = randomBytes(32).toString("base64");

  it("encrypts and decrypts with AES-GCM without storing the plaintext", () => {
    const plaintext = "FAKE-IDENTIFIER-1234";
    const encrypted = encryptSensitiveValue(plaintext, key);
    expect(encrypted).not.toContain(plaintext);
    expect(decryptSensitiveValue(encrypted, key)).toBe(plaintext);
  });

  it("rejects ciphertext tampering", () => {
    const payload = JSON.parse(encryptSensitiveValue("FAKE-IDENTIFIER-1234", key)) as {
      data: string;
      [key: string]: unknown;
    };
    payload.data = `${payload.data.slice(0, -1)}${payload.data.endsWith("A") ? "B" : "A"}`;
    expect(() => decryptSensitiveValue(JSON.stringify(payload), key)).toThrow();
  });
});
