"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ClipboardCheck } from "lucide-react";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type QueueApplication = {
  id: string;
  applicant_id: string;
  full_name: string;
  status: string;
  submitted_at: string | null;
};

const reviewRoles = ["verification_officer", "admin", "super_admin"];

export default function VerificationQueuePage() {
  const router = useRouter();
  const [supabase] = useState(createSupabaseBrowserClient);
  const [applications, setApplications] = useState<QueueApplication[]>([]);
  const [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadQueue = useCallback(async () => {
    const [{ data: authData, error: authError }] = await Promise.all([supabase.auth.getUser()]);
    if (authError || !authData.user) {
      router.replace("/login");
      return;
    }
    setUserId(authData.user.id);
    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("role").eq("id", authData.user.id).maybeSingle();
    if (profileError || !profile) {
      setError("Unable to verify your role.");
      setLoading(false);
      return;
    }
    if (!reviewRoles.includes(profile.role)) {
      router.replace("/dashboard");
      return;
    }
    const { data, error: queryError } = await supabase
      .from("applications")
      .select("id,applicant_id,full_name,status,submitted_at")
      .in("status", ["application_submitted", "under_review", "waiting"])
      .order("submitted_at", { ascending: true, nullsFirst: true });
    if (queryError) setError("Unable to load the verification queue.");
    else setApplications(data ?? []);
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    void Promise.resolve().then(loadQueue);
    const channel = supabase.channel("application-verification-queue")
      .on("postgres_changes", { event: "*", schema: "public", table: "applications" }, () => {
        void loadQueue();
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") setError("Live queue updates are unavailable. Refresh to see new submissions.");
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadQueue, supabase]);

  if (loading) return <main className="grid min-h-screen place-items-center text-muted-foreground">Loading verification queue…</main>;
  const reviewable = applications.filter((application) => application.applicant_id !== userId);
  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">Dashboard</Link>
        <header className="mt-6 flex items-start gap-4">
          <span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground"><ClipboardCheck className="size-6" /></span>
          <div><h1 className="text-3xl font-bold tracking-tight">Application verification</h1><p className="mt-2 text-sm text-muted-foreground">Oldest submissions appear first. Queue updates live when an application is submitted or resubmitted.</p></div>
        </header>
        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        <section className="mt-7 space-y-3">
          {reviewable.map((application) => (
            <article key={application.id} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold">{application.full_name}</h2>
                <p className="mt-1 text-sm capitalize text-muted-foreground">{application.status.replaceAll("_", " ")}</p>
                {application.submitted_at && <p className="mt-1 text-xs text-muted-foreground">Submitted {new Date(application.submitted_at).toLocaleString()}</p>}
              </div>
              <Link href={`/admin/verification/${application.id}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground">
                {application.status === "application_submitted" ? "Review and pick up" : application.status === "waiting" ? "Manual verification" : "Continue review"}
                <ArrowRight className="size-4" />
              </Link>
            </article>
          ))}
          {reviewable.length === 0 && <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">No applications are waiting for review.</p>}
        </section>
      </div>
    </main>
  );
}
