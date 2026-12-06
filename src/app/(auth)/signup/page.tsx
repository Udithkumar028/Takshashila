"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, UserPlus } from "lucide-react";

import { errorMessage, postAuthRequest } from "@/lib/auth/request";
import { dashboardForRole } from "@/lib/auth/email";
import { setStoredAuthEmail } from "@/lib/auth/session-email";
import { signupSchema } from "@/lib/schemas/auth";

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = signupSchema.safeParse({
      fullName,
      email,
      phone: phone || undefined,
      password,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the information and try again.");
      return;
    }

    setLoading(true);
    try {
      const result = await postAuthRequest({ action: "signup", ...parsed.data });
      setStoredAuthEmail(parsed.data.email);
      if (result.status === "authenticated") {
        router.replace(result.redirectTo ?? dashboardForRole("applicant"));
      } else {
        router.replace(result.redirectTo ?? "/auth/verify");
      }
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f8f5] px-6 py-8">
      <div className="mx-auto max-w-md">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-950"><ArrowLeft className="size-4" /> Back</Link>
        <form onSubmit={handleSubmit} className="mt-16 rounded-[2rem] border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
          <div className="grid size-11 place-items-center rounded-xl bg-[#125f48] text-white"><UserPlus className="size-5" /></div>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight">Create account</h1>
          <p className="mt-2 text-sm text-slate-500">Register for the private applicant portal.</p>
          {error && <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div>}
          <label className="mt-7 block text-sm font-medium">Full name <span aria-hidden="true" className="text-red-600">*</span><input required autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /></label>
          <label className="mt-4 block text-sm font-medium">Email <span aria-hidden="true" className="text-red-600">*</span><input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /></label>
          <label className="mt-4 block text-sm font-medium">Phone number <span className="font-normal text-slate-500">(optional)</span><input type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /></label>
          <label className="mt-4 block text-sm font-medium">Password <span aria-hidden="true" className="text-red-600">*</span><input required type="password" minLength={6} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10" /><span className="mt-1 block text-xs font-normal text-slate-500">Use at least 6 characters.</span></label>
          <button disabled={loading} className="mt-6 w-full rounded-xl bg-slate-950 px-4 py-3 font-semibold text-white disabled:opacity-60">{loading ? "Creating account..." : "Create account"}</button>
          <p className="mt-5 text-center text-sm text-slate-500">Already registered? <Link href="/login" className="font-semibold text-[#125f48]">Sign in</Link></p>
        </form>
      </div>
    </main>
  );
}
