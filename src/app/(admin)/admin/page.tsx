"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Settings } from "lucide-react";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ApplicationRow = { id: string; full_name: string; status: string; applicant_id: string };

export default function AdminPage() {
  const router = useRouter();
  const [supabase] = useState(createSupabaseBrowserClient);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [applications, setApplications] = useState<ApplicationRow[]>([]);

  useEffect(() => {
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { router.replace("/login"); return; }
      const [{ data: profile }, { data: rows }] = await Promise.all([
        supabase.from("profiles").select("role").eq("id", auth.user.id).maybeSingle(),
        supabase.from("applications").select("id,full_name,status,applicant_id").order("created_at", { ascending: false }),
      ]);
      if (!profile || !["admin", "super_admin"].includes(profile.role)) { router.replace("/dashboard"); return; }
      setApplications((rows as ApplicationRow[] | null) ?? []);
      setLoading(false);
    }
    void load();
  }, [router, supabase]);

  async function transition(application: ApplicationRow, target: string) {
    setError("");
    const note = target === "closed" || target === "rejected" ? window.prompt("Reason")?.trim() : "";
    if ((target === "closed" || target === "rejected") && !note) { setError("A reason is required."); return; }
    const { error: rpcError } = await supabase.rpc("transition_application_status", { app: application.id, target, note: note || null });
    if (rpcError) setError(rpcError.message);
    else setApplications((rows) => rows.map((row) => row.id === application.id ? { ...row, status: target } : row));
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#f7f8f5]">Loading admin workspace...</main>;

  return (
    <main className="min-h-screen bg-[#f7f8f5] px-6 py-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-slate-600"><ArrowLeft className="size-4" />Dashboard</Link>
        <div className="mt-8 flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-slate-950 text-white"><Settings className="size-5" /></span><h1 className="text-4xl font-semibold">Admin workspace</h1></div>
        <nav className="mt-5 flex flex-wrap gap-3 text-sm font-semibold">
          <Link href="/admin/verification" className="rounded-lg bg-[#125f48] px-4 py-2 text-white">Verification queue</Link>
          <Link href="/admin/enrollment" className="rounded-lg border border-slate-300 px-4 py-2">Enrollment pipeline</Link>
        </nav>
        {error && <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <div className="mt-8 space-y-3">
          {applications.map((application) => (
            <article key={application.id} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 md:flex-row md:items-center md:justify-between">
              <div><p className="font-semibold">{application.full_name}</p><p className="mt-1 text-sm capitalize text-slate-500">{application.status.replaceAll("_", " ")}</p></div>
              <div className="flex flex-wrap gap-2">
                {!["rejected", "closed"].includes(application.status) && <button onClick={() => transition(application, "closed")} className="rounded-lg border border-red-200 px-3 py-2 text-xs text-red-700">Close</button>}
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
