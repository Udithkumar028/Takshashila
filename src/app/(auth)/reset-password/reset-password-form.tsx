"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { errorMessage, postAuthRequest } from "@/lib/auth/request";
import { resetPasswordSchema } from "@/lib/schemas/auth";

export default function ResetPasswordForm({ linkExpired: initiallyExpired }: { linkExpired: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(
    initiallyExpired ? "This reset link is invalid, expired, or already used. Request a new reset link." : "",
  );
  const [linkExpired, setLinkExpired] = useState(initiallyExpired);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the new password and confirmation.");
      return;
    }
    setLoading(true);
    try {
      const result = await postAuthRequest({ action: "reset-password", ...parsed.data });
      router.replace(result.redirectTo ?? "/dashboard");
    } catch (requestError) {
      setError(errorMessage(requestError));
      setLinkExpired(
        requestError instanceof Error && /reset link|recovery|expired/i.test(requestError.message),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f8f5] px-6 py-8">
      <div className="mx-auto max-w-md">
        <Link href="/login" className="inline-flex items-center gap-2 text-sm text-slate-600"><ArrowLeft className="size-4" /> Back to sign in</Link>
        <form onSubmit={handleSubmit} className="mt-16 rounded-[2rem] border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
          <h1 className="text-3xl font-semibold tracking-tight">Choose a new password</h1>
          <p className="mt-2 text-sm text-slate-500">Use at least 12 characters. You’ll be signed in after the password is updated.</p>
          {error && <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div>}
          {linkExpired ? (
            <Link href="/forgot-password" className="mt-6 inline-block font-semibold text-[#125f48]">Request a new reset link</Link>
          ) : (
            <>
              <label className="mt-7 block text-sm font-medium">New password<input required minLength={12} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" /></label>
              <label className="mt-4 block text-sm font-medium">Confirm new password<input required minLength={12} type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" /></label>
              <button disabled={loading} className="mt-6 w-full rounded-xl bg-slate-950 px-4 py-3 font-semibold text-white disabled:opacity-60">{loading ? "Updating password..." : "Update password"}</button>
            </>
          )}
        </form>
      </div>
    </main>
  );
}
