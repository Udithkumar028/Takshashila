import { describe, expect, it } from "vitest";

import {
  canAdministerEnrollment,
  canDownloadIdCard,
  canRevealSensitiveValues,
  isEnrolledMemberRole,
} from "@/lib/authorization";

describe("server-action authorization policies", () => {
  it("allows administrators to manage another applicant but never their own", () => {
    expect(canAdministerEnrollment("admin", "admin-1", "applicant-1")).toBe(true);
    expect(canAdministerEnrollment("super_admin", "admin-1", "applicant-1")).toBe(true);
    expect(canAdministerEnrollment("admin", "admin-1", "admin-1")).toBe(false);
    expect(canAdministerEnrollment("verification_officer", "officer-1", "applicant-1")).toBe(false);
  });

  it("restricts sensitive-value reveals to officers and super administrators reviewing others", () => {
    expect(canRevealSensitiveValues("verification_officer", "officer-1", "applicant-1")).toBe(true);
    expect(canRevealSensitiveValues("super_admin", "root-1", "applicant-1")).toBe(true);
    expect(canRevealSensitiveValues("admin", "admin-1", "applicant-1")).toBe(false);
    expect(canRevealSensitiveValues("verification_officer", "officer-1", "officer-1")).toBe(false);
  });

  it("authorizes only active member-owned cards or administrator downloads of another member's card", () => {
    expect(canDownloadIdCard({
      role: "student",
      actorId: "member-1",
      memberId: "member-1",
      cardStatus: "active",
    })).toBe(true);
    expect(canDownloadIdCard({
      role: "admin",
      actorId: "admin-1",
      memberId: "member-1",
      cardStatus: "active",
    })).toBe(true);
    expect(canDownloadIdCard({
      role: "applicant",
      actorId: "member-1",
      memberId: "member-1",
      cardStatus: "active",
    })).toBe(false);
    expect(canDownloadIdCard({
      role: "student",
      actorId: "member-1",
      memberId: "member-1",
      cardStatus: "replaced",
    })).toBe(false);
  });

  it("recognizes roles assigned to enrolled members", () => {
    expect(isEnrolledMemberRole("student")).toBe(true);
    expect(isEnrolledMemberRole("consultant")).toBe(true);
    expect(isEnrolledMemberRole("verification_officer")).toBe(false);
  });
});
