import { authRequestSchema } from "@/lib/schemas/auth";
import { checkAuthRateLimit } from "@/lib/auth/rate-limit";
import { isSameOriginAuthRequest } from "@/lib/auth/request-origin";
import { createAuthenticatedSupabaseClient, createSupabaseServiceClient } from "@/server/supabase";

const rateLimitActions = {
  signup: "signup",
  login: "login",
  "forgot-password": "forgot-password",
  "resend-verification": "resend-verification",
  "login-otp": "login-otp",
  "verify-signup": "verify-signup",
  "verify-login-otp": "verify-login-otp",
  "verify-recovery-otp": "verify-recovery-otp",
  "reset-password": "reset-password",
} as const;

function authErrorResponse(error: { code?: string; message: string; status?: number }): Response {
  if (error.code === "email_not_confirmed") {
    return Response.json(
      {
        code: error.code,
        error: "This email address is not verified yet. Check your inbox or resend the verification email.",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (error.code === "invalid_credentials" || error.code === "user_not_found") {
    return Response.json(
      { error: "Email or password is incorrect." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (error.status === 429 || error.code?.includes("rate_limit")) {
    return Response.json(
      { error: "The authentication service is temporarily rate-limited. Please wait before trying again." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (error.code?.includes("captcha")) {
    return Response.json(
      { error: "CAPTCHA verification failed. Complete the challenge and try again." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (/expired|invalid.*(token|otp)|token.*invalid/i.test(error.message)) {
    return Response.json(
      { error: "That code or link is invalid or expired. Request a new one and try again." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json(
    { error: error.message },
    { status: error.status && error.status >= 400 && error.status < 600 ? error.status : 400, headers: { "Cache-Control": "no-store" } },
  );
}

function genericCheckEmailResponse(message: string, status = "check_email"): Response {
  return Response.json(
    { status, message },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function siteUrl(path: string): string {
  return new URL(path, process.env.NEXT_PUBLIC_SITE_URL).toString();
}

async function dashboardPathForUser(
  supabase: Awaited<ReturnType<typeof createAuthenticatedSupabaseClient>>,
  userId: string,
): Promise<string | null> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  if (error || !profile) return null;
  if (profile.role === "admin" || profile.role === "super_admin") return "/admin";
  if (profile.role === "staff") return "/staff";
  if (profile.role === "verification_officer") return "/verify";
  if (["student", "intern", "contract_member", "consultant"].includes(profile.role)) return "/member";
  return "/dashboard";
}

export async function POST(request: Request) {
  if (!isSameOriginAuthRequest(request)) {
    return Response.json({ error: "This request must come from the application." }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = authRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Check the submitted information and try again." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const input = parsed.data;
  const supabase = await createAuthenticatedSupabaseClient();
  const currentUser = input.action === "reset-password" ? await supabase.auth.getUser() : null;
  const rateLimited = await checkAuthRateLimit(
    request,
    rateLimitActions[input.action],
    input.action === "reset-password" ? currentUser?.data.user?.email : input.email,
  );
  if (rateLimited) return rateLimited;

  if (input.action === "reset-password" && (!currentUser?.data.user?.email || currentUser.error)) {
    return Response.json(
      { error: "This password-reset link is invalid or expired. Request a new reset link." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  switch (input.action) {
    case "signup": {
      const service = createSupabaseServiceClient();
      const { data: created, error: createError } = await service.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
        user_metadata: { full_name: input.fullName, phone: input.phone ?? null },
      });
      if (createError) {
        if (
          createError.code === "email_exists"
          || createError.code === "user_already_exists"
          || /already.*(registered|exists)/i.test(createError.message)
        ) {
          return Response.json(
            { error: "An account with this email already exists. Please sign in instead." },
            { status: 409, headers: { "Cache-Control": "no-store" } },
          );
        }
        return authErrorResponse(createError);
      }
      if (!created.user) {
        return Response.json(
          { error: "Unable to create account. Please try again." },
          { status: 502, headers: { "Cache-Control": "no-store" } },
        );
      }

      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (signInError) return authErrorResponse(signInError);
      const signedInUser = data.user ?? created.user;
      const redirectTo = await dashboardPathForUser(supabase, signedInUser.id);
      if (!redirectTo) {
        return Response.json(
          { error: "Your account was created, but its profile is still being prepared. Try signing in shortly." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      return Response.json({ status: "authenticated", redirectTo }, { headers: { "Cache-Control": "no-store" } });
    }

    case "login": {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (error) return authErrorResponse(error);
      if (!data.user) {
        return Response.json({ error: "Sign-in returned no user. Please try again." }, { status: 502 });
      }
      const redirectTo = await dashboardPathForUser(supabase, data.user.id);
      if (!redirectTo) {
        return Response.json(
          { error: "You are signed in, but your profile could not be loaded. Refresh and try again." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      return Response.json({ status: "authenticated", redirectTo }, { headers: { "Cache-Control": "no-store" } });
    }

    case "resend-verification": {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: input.email,
        options: {
          emailRedirectTo: siteUrl("/auth/callback?next=%2Fauth%2Fverify"),
        },
      });
      if (error && (error.status === 429 || error.code?.includes("captcha"))) {
        return authErrorResponse(error);
      }
      if (error && !["user_not_found", "email_not_found", "user_already_confirmed"].includes(error.code ?? "")) {
        return Response.json(
          { error: "The verification email could not be sent right now. Please try again shortly." },
          { status: 502, headers: { "Cache-Control": "no-store" } },
        );
      }
      return genericCheckEmailResponse(
        "If this address has an unverified account, a new verification email was sent.",
      );
    }

    case "forgot-password": {
      const { error } = await supabase.auth.resetPasswordForEmail(input.email, {
        redirectTo: siteUrl("/auth/callback?next=%2Freset-password"),
      });
      if (error && (error.status === 429 || error.code?.includes("captcha"))) {
        return authErrorResponse(error);
      }
      if (error && !["user_not_found", "email_not_found"].includes(error.code ?? "")) {
        return Response.json(
          { error: "The reset email could not be sent right now. Please try again shortly." },
          { status: 502, headers: { "Cache-Control": "no-store" } },
        );
      }
      return genericCheckEmailResponse("If that email exists, we sent a reset link.");
    }

    case "login-otp": {
      const { error } = await supabase.auth.signInWithOtp({
        email: input.email,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: siteUrl("/auth/callback?next=%2Fauth%2Fverify"),
        },
      });
      if (error && !["user_not_found", "email_not_found"].includes(error.code ?? "")) {
        return authErrorResponse(error);
      }
      return genericCheckEmailResponse("If an account exists for this address, a sign-in code was sent.", "otp_sent");
    }

    case "verify-signup":
    case "verify-login-otp":
    case "verify-recovery-otp": {
      const verificationType =
        input.action === "verify-signup"
          ? "signup"
          : input.action === "verify-recovery-otp"
            ? "recovery"
            : "email";
      const { data, error } = await supabase.auth.verifyOtp({
        email: input.email,
        token: input.token,
        type: verificationType,
      });
      if (error) return authErrorResponse(error);
      if (!data.user) {
        return Response.json({ error: "The code was accepted but no account was returned. Request a new code." }, { status: 502 });
      }
      if (verificationType === "recovery") {
        return Response.json(
          { status: "recovery_verified", redirectTo: "/reset-password" },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
      const redirectTo = await dashboardPathForUser(supabase, data.user.id);
      if (!redirectTo) {
        return Response.json(
          { error: "Your profile is still being prepared. Please try signing in shortly." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      return Response.json(
        { status: "authenticated", redirectTo },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    case "reset-password": {
      const { error } = await supabase.auth.updateUser({ password: input.password });
      if (error) return authErrorResponse(error);
      const userId = currentUser?.data.user?.id;
      if (!userId) {
        return Response.json({ error: "The reset session expired. Request a new reset link." }, { status: 401 });
      }
      const redirectTo = await dashboardPathForUser(supabase, userId);
      if (!redirectTo) {
        return Response.json(
          { error: "Your password was updated, but your profile could not be loaded. Sign in again." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      return Response.json(
        { status: "password_updated", redirectTo },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
  }
}
