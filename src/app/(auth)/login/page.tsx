"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LogIn } from "lucide-react";

import { errorMessage, postAuthRequest } from "@/lib/auth/request";
import { clearStoredAuthEmail, useStoredAuthEmail } from "@/lib/auth/session-email";
import { loginSchema } from "@/lib/schemas/auth";

export default function LoginPage() {
  const router = useRouter();
  const storedEmail = useStoredAuthEmail();
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? storedEmail;
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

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
    } finally {
      setLoading(false);
    }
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
          <label className="mt-7 block text-sm font-medium">Email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmailOverride(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /></label>
          <label className="mt-4 block text-sm font-medium">Password<input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /></label>
          <div className="mt-3 flex justify-end">
            <Link href="/forgot-password" className="text-sm font-semibold text-[#125f48]">Forgot password?</Link>
          </div>
          <button disabled={loading} className="mt-6 w-full rounded-xl bg-slate-950 px-4 py-3 font-semibold text-white disabled:opacity-60">
            {loading ? "Please wait..." : "Sign in"}
          </button>
          <p className="mt-5 text-center text-sm text-slate-500">New here? <Link href="/signup" className="font-semibold text-[#125f48]">Create an account</Link></p>
        </form>
      </div>
    </main>
  );
}
