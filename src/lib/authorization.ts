export const enrolledMemberRoles = ["student", "intern", "contract_member", "staff", "consultant"] as const;

export type EnrolledMemberRole = (typeof enrolledMemberRoles)[number];

export function isEnrolledMemberRole(role: string): role is EnrolledMemberRole {
  return enrolledMemberRoles.some((memberRole) => memberRole === role);
}

export function canAdministerEnrollment(
  role: string,
  actorId: string,
  applicantId: string,
): boolean {
  return (role === "admin" || role === "super_admin") && actorId !== applicantId;
}

export function canRevealSensitiveValues(
  role: string,
  actorId: string,
  applicantId: string,
): boolean {
  return (role === "verification_officer" || role === "super_admin") && actorId !== applicantId;
}

export function canDownloadIdCard(input: {
  role: string;
  actorId: string;
  memberId: string;
  cardStatus: string;
}): boolean {
  if (input.cardStatus !== "active") return false;
  if (input.actorId === input.memberId) return isEnrolledMemberRole(input.role);
  return input.role === "admin" || input.role === "super_admin";
}
