"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { OtpCodeInput } from "@/components/auth/otp-code-input";
import { maskEmail } from "@/lib/auth/email";
import { errorMessage, postAuthRequest } from "@/lib/auth/request";
import { useCooldown } from "@/lib/auth/use-cooldown";
import { emailActionSchema, otpActionSchema } from "@/lib/schemas/auth";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [requested, setRequested] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const { secondsRemaining, startCooldown } = useCooldown();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = emailActionSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      await postAuthRequest({ action: "forgot-password", ...parsed.data });
      setRequested(true);
      startCooldown(60);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function verifyRecoveryCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = otpActionSchema.safeParse({ email, token: otp });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter the 6-digit recovery code.");
      return;
    }
    setVerifyingCode(true);
    try {
      const result = await postAuthRequest({ action: "verify-recovery-otp", ...parsed.data });
      router.replace(result.redirectTo ?? "/reset-password");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setVerifyingCode(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f8f5] px-6 py-8">
      <div className="mx-auto max-w-md">
        <Link href="/login" className="inline-flex items-center gap-2 text-sm text-slate-600"><ArrowLeft className="size-4" /> Back to sign in</Link>
        <form onSubmit={handleSubmit} className="mt-16 rounded-[2rem] border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
          <h1 className="text-3xl font-semibold tracking-tight">Reset your password</h1>
          <p className="mt-2 text-sm text-slate-500">We’ll send a secure reset link if an account exists for the email address.</p>
          {error && <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div>}
          {requested && <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status"><h2 className="font-semibold">Check your email</h2><p className="mt-1">If that email exists, we sent a reset link to {maskEmail(email)}.</p></div>}
          <label className="mt-7 block text-sm font-medium">Email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /></label>
          <button disabled={loading || secondsRemaining > 0} className="mt-6 w-full rounded-xl bg-slate-950 px-4 py-3 font-semibold text-white disabled:opacity-60">
            {loading ? "Sending..." : secondsRemaining > 0 ? `Try again in ${secondsRemaining}s` : requested ? "Send another reset link" : "Send reset link"}
          </button>
        </form>
        {requested && (
          <form onSubmit={verifyRecoveryCode} className="mt-4 rounded-[2rem] border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
            <h2 className="text-xl font-semibold">Use the email code instead</h2>
            <p className="mt-2 text-sm text-slate-600">You can enter the 6-digit password-recovery code instead of opening the reset link.</p>
            <OtpCodeInput value={otp} onChange={setOtp} />
            <button disabled={verifyingCode} className="mt-5 w-full rounded-xl bg-slate-950 px-4 py-3 font-semibold text-white disabled:opacity-60">
              {verifyingCode ? "Verifying code..." : "Verify code and continue"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
