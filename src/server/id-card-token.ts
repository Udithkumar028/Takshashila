import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { getServerEnv } from "@/server/env";

const tokenPayloadSchema = z.object({
  version: z.literal(1),
  cardId: z.string().uuid(),
  nonce: z.string().uuid(),
  issuedAt: z.number().int().positive(),
});

export type IdCardTokenPayload = z.infer<typeof tokenPayloadSchema>;

function signingKey(encryptionKey: string): Buffer {
  return createHmac("sha256", Buffer.from(encryptionKey, "base64"))
    .update("takshasila:id-card-qr:v1")
    .digest();
}

export function signIdCardQrToken(payload: IdCardTokenPayload, encryptionKey: string): string {
  const parsed = tokenPayloadSchema.parse(payload);
  const encoded = Buffer.from(JSON.stringify(parsed)).toString("base64url");
  const signature = createHmac("sha256", signingKey(encryptionKey)).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

export function signIdCardQrTokenWithServerKey(payload: IdCardTokenPayload): string {
  return signIdCardQrToken(payload, getServerEnv().DATA_ENCRYPTION_KEY);
}

export function verifyIdCardQrToken(token: string, encryptionKey: string): IdCardTokenPayload | null {
  if (token.length > 2048) return null;
  const [encoded, suppliedSignature, ...extra] = token.split(".");
  if (!encoded || !suppliedSignature || extra.length > 0) return null;
  const expectedSignature = createHmac("sha256", signingKey(encryptionKey)).update(encoded).digest();
  let actualSignature: Buffer;
  try {
    actualSignature = Buffer.from(suppliedSignature, "base64url");
  } catch {
    return null;
  }
  if (actualSignature.length !== expectedSignature.length
    || !timingSafeEqual(actualSignature, expectedSignature)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as unknown;
    const parsed = tokenPayloadSchema.safeParse(payload);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
