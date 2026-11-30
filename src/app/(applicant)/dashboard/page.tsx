"use client";

import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, LogOut, ShieldCheck, UserRound } from "lucide-react";

import { isEnrolledMemberRole } from "@/lib/authorization";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Application = {
  id: string;
  status: string;
  full_name: string;
  submitted_at: string | null;
};

export default function DashboardPage() {
  const router = useRouter();
  const [supabase] = useState(createSupabaseBrowserClient);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [application, setApplication] = useState<Application | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [role, setRole] = useState("applicant");
  const [activeTab, setActiveTab] = useState<"overview" | "documents" | "privacy">("overview");
  const [requestSaving, setRequestSaving] = useState(false);
  const [requestMessage, setRequestMessage] = useState("");

  useEffect(() => {
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        window.location.href = "/login";
        return;
      }
      setEmail(auth.user.email ?? "");
      const [{ data: profile }, { data: applicationData }] = await Promise.all([
        supabase.from("profiles").select("full_name,role").eq("id", auth.user.id).maybeSingle(),
        supabase.from("applications").select("id,status,full_name,submitted_at").eq("applicant_id", auth.user.id).maybeSingle(),
      ]);
      setFullName(profile?.full_name ?? auth.user.user_metadata.full_name ?? "Applicant");
      setRole(profile?.role ?? "applicant");
      setApplication(applicationData as Application | null);
      if (profile?.role && isEnrolledMemberRole(profile.role)) {
        router.replace("/member");
        return;
      }
      setLoading(false);
    }
    void load();
  }, [router, supabase]);

  async function signOut() {
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const name = String(form.get("fullName") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ full_name: name, phone: phone || null })
      .eq("id", auth.user.id);
    if (updateError) setError(updateError.message);
    else setFullName(name);
    setSaving(false);
  }

  async function createDataRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setRequestSaving(true);
    setRequestMessage("");
    setError("");
    const form = new FormData(formElement);
    const kind = String(form.get("kind") ?? "correction");
    const details = String(form.get("details") ?? "").trim();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { error: requestError } = await supabase.from("data_requests").insert({
      user_id: auth.user.id,
      kind,
      payload: { details },
    });
    if (requestError) setError(requestError.message);
    else {
      setRequestMessage("Privacy request submitted. An administrator will review it.");
      formElement.reset();
    }
    setRequestSaving(false);
  }

  if (loading) {
    return <main className="grid min-h-screen place-items-center bg-[#f7f8f5] text-sm text-slate-500">Loading workspace...</main>;
  }

  return (
    <main className="min-h-screen bg-[#f7f8f5] text-slate-950">
      <nav className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3 font-semibold"><span className="grid size-9 place-items-center rounded-full bg-[#125f48] text-sm text-white">T</span>Takshasila</Link>
          <button onClick={signOut} className="inline-flex items-center gap-2 rounded-full border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50"><LogOut className="size-4" />Sign out</button>
        </div>
      </nav>
      <div className="mx-auto max-w-6xl px-6 py-10">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm text-slate-500">{email}</p>
            <h1 className="mt-1 text-4xl font-semibold tracking-tight">Hello, {fullName}</h1>
          </div>
          <div className="flex items-center gap-2">
            {role === "applicant" && <Link href="/application" className="rounded-full bg-[#125f48] px-4 py-2 text-sm font-semibold text-white">Application flow</Link>}
            {(role === "verification_officer" || role === "admin" || role === "super_admin") && <Link href="/admin/verification" className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm">Verification queue</Link>}
            {isEnrolledMemberRole(role) && <Link href="/member" className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm">Member dashboard</Link>}
            {(role === "admin" || role === "super_admin") && <Link href="/admin" className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm">Admin workspace</Link>}
            {role === "staff" && <Link href="/staff" className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm">Staff workspace</Link>}
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm"><UserRound className="size-4 text-[#125f48]" />{role.replaceAll("_", " ")}</div>
          </div>
        </header>

        {error && <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <div className="mt-7 flex gap-2 border-b border-slate-200">
          {(["overview", "documents", "privacy"] as const).map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={`border-b-2 px-4 py-3 text-sm font-medium capitalize ${activeTab === tab ? "border-[#125f48] text-[#125f48]" : "border-transparent text-slate-500"}`}>{tab}</button>
          ))}
        </div>

        {activeTab === "overview" && (application ? (
          <section className="mt-8 grid gap-5 md:grid-cols-[1fr_.38fr]">
            <div className="rounded-[1.75rem] border border-slate-200 bg-white p-7">
              <div className="flex items-start justify-between">
                <div><p className="text-sm text-slate-500">Application</p><h2 className="mt-1 text-2xl font-semibold">{application.full_name}</h2></div>
                <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-semibold capitalize text-amber-800">{application.status.replaceAll("_", " ")}</span>
              </div>
              <div className="mt-8 grid grid-cols-2 gap-3">
                {["Registered", "Documents", "Verified", "Enrolled"].map((step, index) => (
                  <div key={step} className="rounded-xl bg-slate-50 p-4">
                    <div className={`grid size-7 place-items-center rounded-full text-xs font-bold ${index === 0 ? "bg-[#125f48] text-white" : "bg-slate-200 text-slate-500"}`}>{index + 1}</div>
                    <p className="mt-3 text-sm font-medium">{step}</p>
                  </div>
                ))}
              </div>
            </div>
            <aside className="rounded-[1.75rem] bg-[#17261f] p-7 text-white">
              <FileText className="size-6 text-[#daa64b]" />
              <h2 className="mt-6 text-xl font-semibold">Next step</h2>
              <p className="mt-2 text-sm leading-6 text-white/65">
                {application.status === "registered" || application.status === "needs_correction"
                    ? "Continue your step-by-step application or correct the items flagged by a reviewer."
                  : `The application is ${application.status.replaceAll("_", " ")}.`}
              </p>
                {(application.status === "registered" || application.status === "needs_correction") && (
                  <Link href="/application" className="mt-5 inline-flex rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-950">Continue application</Link>
              )}
            </aside>
          </section>
        ) : (
          <section className="mt-8 max-w-2xl rounded-[1.75rem] border border-slate-200 bg-white p-7">
            <h2 className="text-2xl font-semibold">Start your application</h2>
            <p className="mt-2 text-sm text-slate-500">Your account is ready. Enter the required information in the secure step-by-step application.</p>
            <Link href="/application" className="mt-5 inline-flex rounded-xl bg-[#125f48] px-5 py-3 text-sm font-semibold text-white">Begin personal details</Link>
          </section>
        ))}

        {activeTab === "documents" && (
          <section className="mt-8 rounded-[1.75rem] border border-slate-200 bg-white p-7">
            <h2 className="text-xl font-semibold">One-screen document checklist</h2>
            <p className="mt-2 text-sm text-slate-500">Upload, replace, or review every configured document in one secure screen.</p>
            <Link href="/application" className="mt-5 inline-flex rounded-xl bg-[#125f48] px-5 py-3 text-sm font-semibold text-white">Open application documents</Link>
          </section>
        )}

        {activeTab === "privacy" && (
          <section className="mt-8 grid gap-6 md:grid-cols-2">
            <form onSubmit={saveProfile} className="rounded-[1.75rem] border border-slate-200 bg-white p-7">
              <h2 className="flex items-center gap-2 text-xl font-semibold"><ShieldCheck className="size-5 text-[#125f48]" />Profile and privacy</h2>
              <label className="mt-6 block text-sm font-medium">Full name<input name="fullName" required defaultValue={fullName} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" /></label>
              <label className="mt-4 block text-sm font-medium">Phone<input name="phone" type="tel" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" /></label>
              <button disabled={saving} className="mt-6 rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : "Save profile"}</button>
            </form>
            <form onSubmit={createDataRequest} className="rounded-[1.75rem] border border-slate-200 bg-white p-7">
              <h2 className="text-xl font-semibold">Data request</h2>
              {requestMessage && <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{requestMessage}</p>}
              <label className="mt-6 block text-sm font-medium">Request type<select name="kind" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"><option value="correction">Correction</option><option value="export">Export</option><option value="deletion">Deletion</option></select></label>
              <label className="mt-4 block text-sm font-medium">Details<textarea name="details" required rows={4} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" /></label>
              <button disabled={requestSaving} className="mt-6 rounded-xl bg-[#125f48] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{requestSaving ? "Submitting..." : "Submit request"}</button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
