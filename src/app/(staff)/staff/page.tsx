"use client";

import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Wrench } from "lucide-react";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type RequestRow = { id: string; category: string; description: string; status: string; raised_by: string };

export default function StaffPage() {
  const router = useRouter();
  const [supabase] = useState(createSupabaseBrowserClient);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requests, setRequests] = useState<RequestRow[]>([]);

  useEffect(() => {
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { router.replace("/login"); return; }
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
      if (!profile || !["staff", "admin", "super_admin"].includes(profile.role)) { router.replace("/dashboard"); return; }
      const { data, error: queryError } = await supabase
        .from("maintenance_requests")
        .select("id,category,description,status,raised_by")
        .order("created_at", { ascending: false });
      if (queryError) setError(queryError.message);
      setRequests((data as RequestRow[] | null) ?? []);
      setLoading(false);
    }
    void load();
  }, [router, supabase]);

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    const form = new FormData(formElement);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const category = String(form.get("category") ?? "");
    const description = String(form.get("description") ?? "");
    const { data, error: insertError } = await supabase
      .from("maintenance_requests")
      .insert({ raised_by: auth.user.id, category, description })
      .select("id,category,description,status,raised_by")
      .single();
    if (insertError) setError(insertError.message);
    else { setRequests((current) => [data as RequestRow, ...current]); formElement.reset(); }
  }

  async function updateStatus(request: RequestRow, status: "in_progress" | "resolved" | "closed") {
    setError("");
    const { error: updateError } = await supabase.from("maintenance_requests").update({ status }).eq("id", request.id);
    if (updateError) setError(updateError.message);
    else setRequests((current) => current.map((row) => row.id === request.id ? { ...row, status } : row));
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#f7f8f5]">Loading staff workspace...</main>;

  return (
    <main className="min-h-screen bg-[#f7f8f5] px-6 py-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-slate-600"><ArrowLeft className="size-4" />Dashboard</Link>
        <div className="mt-8 flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-slate-950 text-white"><Wrench className="size-5" /></span><h1 className="text-4xl font-semibold">Staff workspace</h1></div>
        {error && <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <div className="mt-8 grid gap-6 md:grid-cols-[.75fr_1.25fr]">
          <form onSubmit={createRequest} className="h-fit rounded-[1.75rem] border border-slate-200 bg-white p-6">
            <h2 className="text-xl font-semibold">New maintenance request</h2>
            <label className="mt-6 block text-sm font-medium">Category<input name="category" required className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" /></label>
            <label className="mt-4 block text-sm font-medium">Description<textarea name="description" required rows={4} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" /></label>
            <button className="mt-5 rounded-xl bg-[#125f48] px-5 py-3 text-sm font-semibold text-white">Submit request</button>
          </form>
          <div className="space-y-3">
            {requests.map((request) => (
              <article key={request.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-4"><div><p className="font-semibold">{request.category}</p><p className="mt-2 text-sm text-slate-600">{request.description}</p></div><span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs capitalize">{request.status.replaceAll("_", " ")}</span></div>
                {request.status !== "closed" && <div className="mt-4 flex gap-2"><button onClick={() => updateStatus(request, "in_progress")} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">In progress</button><button onClick={() => updateStatus(request, "resolved")} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-semibold text-white">Resolved</button></div>}
              </article>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
