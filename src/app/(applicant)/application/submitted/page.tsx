"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle } from "lucide-react";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Transition = { to_status: string; created_at: string; note: string | null };
type TrackerApplication = { id: string; status: string; full_name: string };

const trackerSteps = [
  ["application_submitted", "Application submitted"],
  ["under_review", "Under review"],
  ["waiting", "Approved for manual verification"],
  ["manually_verified", "Manual verification complete"],
  ["enrolled", "Enrolled"],
  ["physically_verified", "Originals physically verified"],
  ["id_generated", "ID generated"],
  ["active_in_batch", "Assigned to a batch"],
] as const;

export default function SubmittedPage() {
  const router = useRouter();
  const [supabase] = useState(createSupabaseBrowserClient);
  const [application, setApplication] = useState<TrackerApplication | null>(null);
  const [transitions, setTransitions] = useState<Transition[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        router.replace("/login");
        return;
      }
      const { data, error: applicationError } = await supabase
        .from("applications").select("id,status,full_name")
        .eq("applicant_id", authData.user.id).maybeSingle();
      if (applicationError || !data) {
        setError("Application tracker is unavailable.");
        return;
      }
      setApplication(data);
      if (data.status === "needs_correction" || data.status === "registered") {
        router.replace("/application");
        return;
      }
      const { data: history, error: historyError } = await supabase
        .from("status_transitions").select("to_status,created_at,note")
        .eq("entity_id", data.id).order("created_at", { ascending: true });
      if (historyError) setError("Status is shown, but the activity timeline could not be loaded.");
      else setTransitions(history ?? []);
    }
    void load();
  }, [router, supabase]);

  const completed = new Set(transitions.map((transition) => transition.to_status));
  if (!application) return <main className="grid min-h-screen place-items-center p-8 text-sm text-muted-foreground">{error || "Loading your application tracker…"}</main>;
  return (
    <main className="min-h-screen bg-background px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-9">
        <CheckCircle2 className="size-10 text-emerald-600" />
        <h1 className="mt-4 text-3xl font-bold">Application received</h1>
        <p className="mt-2 text-muted-foreground">{application.full_name} · Current status: <strong className="capitalize">{application.status.replaceAll("_", " ")}</strong></p>
        <ol aria-label="Application status tracker" className="mt-8 space-y-4">
          {trackerSteps.map(([status, label]) => {
            const isCurrent = status === application.status;
            const done = completed.has(status) || isCurrent;
            const transition = transitions.find((item) => item.to_status === status);
            return (
              <li key={status} className="flex items-start gap-3">
                {done ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 text-emerald-600" /> : <Circle aria-hidden="true" className="mt-0.5 size-5 text-muted-foreground" />}
                <div>
                  <p className={isCurrent ? "font-semibold" : "font-medium"}>{label}</p>
                  {transition && <p className="mt-0.5 text-xs text-muted-foreground">{new Date(transition.created_at).toLocaleString()}</p>}
                </div>
              </li>
            );
          })}
        </ol>
        {error && <p role="alert" className="mt-5 text-sm text-amber-700">{error}</p>}
        <Link href="/dashboard" className="mt-8 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground">Applicant dashboard</Link>
      </div>
    </main>
  );
}
