"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LogIn } from "lucide-react";

import { OtpCodeInput } from "@/components/auth/otp-code-input";
import { maskEmail } from "@/lib/auth/email";
import { errorMessage, AuthRequestError, postAuthRequest } from "@/lib/auth/request";
import { clearStoredAuthEmail, useStoredAuthEmail } from "@/lib/auth/session-email";
import { useCooldown } from "@/lib/auth/use-cooldown";
import { emailActionSchema, loginSchema, otpActionSchema } from "@/lib/schemas/auth";

type LoginMode = "password" | "email-code";

export default function LoginPage() {
  const router = useRouter();
  const storedEmail = useStoredAuthEmail();
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? storedEmail;
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [mode, setMode] = useState<LoginMode>("password");
  const [otpSent, setOtpSent] = useState(false);
  const [error, setError] = useState("");
  const [confirmationMessage, setConfirmationMessage] = useState("");
  const [showResendVerification, setShowResendVerification] = useState(false);
  const [loading, setLoading] = useState(false);
  const { secondsRemaining, startCooldown } = useCooldown();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setConfirmationMessage("");

    if (mode === "password") {
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Check your email and password.");
        return;
      }
      setLoading(true);
      try {
        const result = await postAuthRequest({ action: "login", ...parsed.data });
        clearStoredAuthEmail();
        router.replace(result.redirectTo ?? "/dashboard");
      } catch (requestError) {
        setError(errorMessage(requestError));
        setShowResendVerification(
          requestError instanceof AuthRequestError && requestError.code === "email_not_confirmed",
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!otpSent) {
      await sendLoginOtp();
      return;
    }

    const parsed = otpActionSchema.safeParse({ email, token: otp });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter the 6-digit code.");
      return;
    }
    setLoading(true);
    try {
      const result = await postAuthRequest({ action: "verify-login-otp", ...parsed.data });
      clearStoredAuthEmail();
      router.replace(result.redirectTo ?? "/dashboard");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function sendLoginOtp() {
    const parsed = emailActionSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await postAuthRequest({ action: "login-otp", ...parsed.data });
      setOtpSent(true);
      startCooldown(60);
      setConfirmationMessage(`If an account exists for ${maskEmail(parsed.data.email)}, a sign-in code was sent.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function resendVerification() {
    const parsed = emailActionSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await postAuthRequest({ action: "resend-verification", ...parsed.data });
      setConfirmationMessage(`${result.message} ${maskEmail(parsed.data.email)}`);
      setShowResendVerification(false);
      startCooldown(60);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  function switchMode(nextMode: LoginMode) {
    setMode(nextMode);
    setOtpSent(false);
    setOtp("");
    setError("");
    setConfirmationMessage("");
    setShowResendVerification(false);
  }

  return (
    <main className="min-h-screen bg-[#f7f8f5] px-6 py-8">
      <div className="mx-auto max-w-md">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-950">
          <ArrowLeft className="size-4" /> Back
        </Link>
        <form onSubmit={handleSubmit} className="mt-16 rounded-[2rem] border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
          <div className="grid size-11 place-items-center rounded-xl bg-[#125f48] text-white"><LogIn className="size-5" /></div>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-2 text-sm text-slate-500">Sign in to continue to your workspace.</p>
          {error && <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div>}
          {confirmationMessage && <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status"><strong>Check your email.</strong><p className="mt-1">{confirmationMessage}</p></div>}
          <label className="mt-7 block text-sm font-medium">Email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmailOverride(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /></label>
          {mode === "password" ? (
            <label className="mt-4 block text-sm font-medium">Password<input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /></label>
          ) : otpSent ? (
            <OtpCodeInput value={otp} onChange={setOtp} />
          ) : (
            <p className="mt-4 text-sm text-slate-600">We’ll email a one-time sign-in code. New accounts are not created by this option.</p>
          )}
          <div className="mt-3 flex justify-end">
            {mode === "password" && <Link href="/forgot-password" className="text-sm font-semibold text-[#125f48]">Forgot password?</Link>}
          </div>
          <button disabled={loading} className="mt-6 w-full rounded-xl bg-slate-950 px-4 py-3 font-semibold text-white disabled:opacity-60">
            {loading ? "Please wait..." : mode === "password" ? "Sign in" : otpSent ? "Verify code" : "Send sign-in code"}
          </button>
          {mode === "email-code" && otpSent && (
            <button type="button" disabled={loading || secondsRemaining > 0} onClick={sendLoginOtp} className="mt-3 w-full text-sm font-semibold text-[#125f48] disabled:opacity-50">
              {secondsRemaining > 0 ? `Resend code in ${secondsRemaining}s` : "Send another code"}
            </button>
          )}
          {showResendVerification && (
            <button type="button" disabled={loading || secondsRemaining > 0} onClick={resendVerification} className="mt-3 w-full text-sm font-semibold text-[#125f48] disabled:opacity-50">
              {secondsRemaining > 0 ? `Resend verification in ${secondsRemaining}s` : "Resend verification email"}
            </button>
          )}
          <button type="button" onClick={() => switchMode(mode === "password" ? "email-code" : "password")} className="mt-4 w-full text-sm text-slate-600 underline underline-offset-4">
            {mode === "password" ? "Sign in with an email code instead" : "Use your password instead"}
          </button>
          <p className="mt-5 text-center text-sm text-slate-500">New here? <Link href="/signup" className="font-semibold text-[#125f48]">Create an account</Link></p>
        </form>
      </div>
    </main>
  );
}
