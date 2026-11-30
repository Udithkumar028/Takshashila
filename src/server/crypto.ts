import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { getServerEnv } from "@/server/env";

type EncryptedValue = {
  version: 1;
  iv: string;
  tag: string;
  data: string;
};

function decodeKey(key: string): Buffer {
  const decoded = Buffer.from(key, "base64");
  if (decoded.length !== 32) throw new Error("Encryption key must decode to 32 bytes");
  return decoded;
}

export function encryptSensitiveValue(value: string, key: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", decodeKey(key), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const payload: EncryptedValue = {
    version: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: ciphertext.toString("base64"),
  };
  return JSON.stringify(payload);
}

export function decryptSensitiveValue(encryptedValue: string, key: string): string {
  let payload: EncryptedValue;
  try {
    payload = JSON.parse(encryptedValue) as EncryptedValue;
  } catch {
    throw new Error("Encrypted value is malformed");
  }
  if (payload.version !== 1 || !payload.iv || !payload.tag || !payload.data) {
    throw new Error("Encrypted value has an unsupported format");
  }
  const decipher = createDecipheriv("aes-256-gcm", decodeKey(key), Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.data, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export function encryptApplicationSensitiveValue(value: string): string {
  return encryptSensitiveValue(value, getServerEnv().DATA_ENCRYPTION_KEY);
}

export function decryptApplicationSensitiveValue(encryptedValue: string): string {
  return decryptSensitiveValue(encryptedValue, getServerEnv().DATA_ENCRYPTION_KEY);
}
