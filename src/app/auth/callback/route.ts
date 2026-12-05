import { NextResponse } from "next/server";

import { dashboardForRole } from "@/lib/auth/email";
import { createAuthenticatedSupabaseClient } from "@/server/supabase";

const allowedNextPaths = new Set(["/auth/verify", "/reset-password"]);

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestedNext = url.searchParams.get("next") ?? "/auth/verify";
  const nextPath = allowedNextPaths.has(requestedNext) ? requestedNext : "/auth/verify";
  const supabase = await createAuthenticatedSupabaseClient();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const tokenType = url.searchParams.get("type");

  let verificationError: { message: string } | null = null;
  let userId: string | null = null;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    verificationError = error;
    userId = data.user?.id ?? null;
  } else if (tokenHash && ["signup", "email", "recovery"].includes(tokenType ?? "")) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: tokenType as "signup" | "email" | "recovery",
    });
    verificationError = error;
    userId = data.user?.id ?? null;
  } else {
    verificationError = { message: "Missing verification token." };
  }

  const destination = new URL(nextPath, url.origin);
  if (verificationError) {
    if (nextPath === "/reset-password") {
      destination.searchParams.set("error", "expired");
    } else {
      destination.searchParams.set("status", "expired");
    }
  } else if (nextPath === "/auth/verify") {
    destination.searchParams.set("status", "verified");
    if (userId) {
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();
      if (error || !profile) {
        destination.searchParams.set("status", "profile-error");
      } else {
        destination.searchParams.set("continue", dashboardForRole(profile?.role));
      }
    }
  }

  return NextResponse.redirect(destination);
}
