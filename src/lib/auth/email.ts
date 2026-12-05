export function maskEmail(email: string): string {
  const [local, domain] = email.trim().split("@");
  if (!local || !domain) return "your email address";
  return `${local[0]}***@${domain}`;
}

export function dashboardForRole(role?: string): string {
  if (role === "admin" || role === "super_admin") return "/admin";
  if (role === "staff") return "/staff";
  if (role === "verification_officer") return "/verify";
  if (role && ["student", "intern", "contract_member", "consultant"].includes(role)) return "/member";
  return "/dashboard";
}
