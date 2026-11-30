import { describe, expect, it } from "vitest";

import {
  detectDocumentMime,
  isValidAadhaar,
  isValidIfsc,
  isValidPan,
  isValidPassport,
  namesMatch,
} from "@/lib/validators";

describe("identity validators", () => {
  it("validates PAN, IFSC, and passport formats case-insensitively", () => {
    expect(isValidPan("abcde1234f")).toBe(true);
    expect(isValidIfsc("hdfc0001234")).toBe(true);
    expect(isValidPassport("a1234567")).toBe(true);
    expect(isValidPan("ABCDE12345")).toBe(false);
    expect(isValidIfsc("HDFC1012345")).toBe(false);
    expect(isValidPassport("AB123456")).toBe(false);
  });

  it("requires a 12-digit Aadhaar value with a valid Verhoeff checksum", () => {
    expect(isValidAadhaar("234567890124")).toBe(true);
    expect(isValidAadhaar("234567890123")).toBe(false);
    expect(isValidAadhaar("2345 6789 0124")).toBe(true);
    expect(isValidAadhaar("12345678901")).toBe(false);
  });

  it("detects PDF, PNG, and JPEG file signatures", () => {
    expect(detectDocumentMime(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(detectDocumentMime(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe("image/png");
    expect(detectDocumentMime(new Uint8Array([0xff, 0xd8, 0xff, 0xdb]))).toBe("image/jpeg");
    expect(detectDocumentMime(new TextEncoder().encode("not a document"))).toBeNull();
  });

  it("matches initials and small spelling differences without matching unrelated names", () => {
    expect(namesMatch("Asha R Menon", "Asha Ravi Menon")).toBe(true);
    expect(namesMatch("Jon Smyth", "John Smyth")).toBe(true);
    expect(namesMatch("Asha Menon", "Nina Shah")).toBe(false);
  });
});
