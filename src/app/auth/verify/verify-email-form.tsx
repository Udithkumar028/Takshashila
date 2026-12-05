"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { OtpCodeInput } from "@/components/auth/otp-code-input";
import { dashboardForRole, maskEmail } from "@/lib/auth/email";
import { errorMessage, postAuthRequest } from "@/lib/auth/request";
import { useStoredAuthEmail } from "@/lib/auth/session-email";
import { useCooldown } from "@/lib/auth/use-cooldown";
import { emailActionSchema, otpActionSchema } from "@/lib/schemas/auth";

const allowedContinuePaths = new Set(["/dashboard", "/member", "/admin", "/staff", "/verify"]);

type VerifyEmailFormProps = {
  status?: string;
  continueTo?: string;
};

export default function VerifyEmailForm({ status, continueTo: requestedContinueTo }: VerifyEmailFormProps) {
  const router = useRouter();
  const storedEmail = useStoredAuthEmail();
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? storedEmail;
  const [token, setToken] = useState("");
  const [error, setError] = useState(
    status === "expired" ? "That verification link expired or was already used. Request a new code or sign in." : "",
  );
  const [verified, setVerified] = useState(status === "verified" || status === "profile-error");
  const [continueTo, setContinueTo] = useState(
    status === "profile-error"
      ? "/login"
      : requestedContinueTo && allowedContinuePaths.has(requestedContinueTo)
        ? requestedContinueTo
        : dashboardForRole("applicant"),
  );
  const [loading, setLoading] = useState(false);
  const { secondsRemaining, startCooldown } = useCooldown();

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = otpActionSchema.safeParse({ email, token });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the email and 6-digit code.");
      return;
    }
    setLoading(true);
    try {
      const result = await postAuthRequest({ action: "verify-signup", ...parsed.data });
      setContinueTo(result.redirectTo && allowedContinuePaths.has(result.redirectTo) ? result.redirectTo : "/dashboard");
      setVerified(true);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function resendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = emailActionSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      await postAuthRequest({ action: "resend-verification", ...parsed.data });
      startCooldown(60);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  if (verified) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f7f8f5] px-6 py-10">
        <section className="w-full max-w-md rounded-[2rem] border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
          <h1 className="text-3xl font-semibold">Email verified</h1>
          <p className="mt-3 text-slate-600">
            {status === "profile-error"
              ? "Your address is verified, but we could not load your workspace. Sign in to continue."
              : <>Your address is verified{email ? ` (${maskEmail(email)})` : ""}. You can continue to your workspace.</>}
          </p>
          <button onClick={() => router.replace(continueTo)} className="mt-6 w-full rounded-xl bg-slate-950 px-4 py-3 font-semibold text-white">Continue</button>
          <Link href="/login" className="mt-4 block text-center text-sm font-semibold text-[#125f48]">Sign in instead</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f8f5] px-6 py-10">
      <section className="w-full max-w-md rounded-[2rem] border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
        <h1 className="text-3xl font-semibold">Check your email</h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter the 6-digit verification code from your email{email ? ` sent to ${maskEmail(email)}` : ""}. You can also verify with the link in that email.
        </p>
        {error && <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div>}
        <form onSubmit={verifyCode}>
          <label className="mt-6 block text-sm font-medium">Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmailOverride(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" /></label>
          <OtpCodeInput value={token} onChange={setToken} />
          <button disabled={loading} className="mt-6 w-full rounded-xl bg-slate-950 px-4 py-3 font-semibold text-white disabled:opacity-60">{loading ? "Verifying..." : "Verify email"}</button>
        </form>
        <form onSubmit={resendCode}>
          <button type="submit" disabled={loading || secondsRemaining > 0} className="mt-4 w-full text-sm font-semibold text-[#125f48] disabled:opacity-50">
            {secondsRemaining > 0 ? `Resend code in ${secondsRemaining}s` : "Resend verification email"}
          </button>
        </form>
        <Link href="/login" className="mt-5 block text-center text-sm text-slate-600">Back to sign in</Link>
      </section>
    </main>
  );
}
