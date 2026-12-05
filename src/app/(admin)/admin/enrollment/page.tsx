import Link from "next/link";
import { redirect } from "next/navigation";

import {
  assignApplicationBatch,
  enrollApplication,
  generateApplicationId,
  passManualVerificationFromEnrollment,
  recordPhysicalVerification,
  reissueApplicationId,
} from "@/app/(admin)/admin/enrollment/actions";
import { verificationChecklistKeys } from "@/lib/verification-checklist";
import type { Json } from "@/lib/database.types";
import { createAuthenticatedSupabaseClient } from "@/server/supabase";

type SearchParams = Promise<{ error?: string; message?: string }>;

function hasCompleteApproval(value: Json): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const outcomes = value as Record<string, Json>;
  return Object.keys(outcomes).length === verificationChecklistKeys.length
    && verificationChecklistKeys.every((key) => outcomes[key] === "pass" || outcomes[key] === "not_applicable");
}

export default async function EnrollmentPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");
  const { data: profile, error: profileError } = await supabase
    .from("profiles").select("role").eq("id", authData.user.id).maybeSingle();
  if (profileError) return <main className="mx-auto max-w-3xl p-8" role="alert">Unable to verify your administrator role.</main>;
  if (!profile || !["admin", "super_admin"].includes(profile.role)) redirect("/dashboard");

  const [{ data: applications, error: applicationsError }, { data: labels, error: labelsError }, { data: batches, error: batchesError }] = await Promise.all([
    supabase.from("applications")
      .select("id,applicant_id,full_name,status,submitted_at")
    .in("status", ["waiting", "manually_verified", "enrolled", "physically_verified", "id_generated", "active_in_batch"])
      .order("submitted_at", { ascending: true, nullsFirst: true }),
    supabase.from("verification_set_labels").select("label,sort_order").order("sort_order"),
    supabase.from("batches").select("id,name,capacity,status").in("status", ["forming", "active"]).order("sequence"),
  ]);
  if (applicationsError || labelsError || batchesError) {
    return <main className="mx-auto max-w-3xl p-8" role="alert">The enrollment dashboard could not load its application, verification-set, or batch data.</main>;
  }

  const waitingIds = (applications ?? []).filter((item) => item.status === "waiting").map((item) => item.id);
  const { data: reviews, error: reviewsError } = waitingIds.length
    ? await supabase.from("verification_reviews")
      .select("application_id,decision,is_draft,checklist_results")
      .in("application_id", waitingIds)
      .order("created_at", { ascending: false })
    : { data: [], error: null };
  if (reviewsError) {
    return <main className="mx-auto max-w-3xl p-8" role="alert">Unable to verify the saved approval checklists.</main>;
  }
  const memberIds = (applications ?? []).map((item) => item.applicant_id);
  const { data: activeCards, error: cardsError } = memberIds.length
    ? await supabase.from("id_cards")
      .select("member_id,id_number")
      .in("member_id", memberIds)
      .eq("status", "active")
    : { data: [], error: null };
  if (cardsError) {
    return <main className="mx-auto max-w-3xl p-8" role="alert">Unable to load current member ID cards.</main>;
  }
  const activeCardByMember = new Map((activeCards ?? []).map((card) => [card.member_id, card]));
  const latestReviews = new Map<string, NonNullable<typeof reviews>[number]>();
  for (const review of reviews ?? []) {
    if (!latestReviews.has(review.application_id)) latestReviews.set(review.application_id, review);
  }
  const configuredSets = labels ?? [];
  const availableBatches = batches ?? [];

  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link href="/admin/verification" className="text-sm text-muted-foreground hover:text-foreground">Verification queue</Link>
        <header className="mt-6">
          <h1 className="text-3xl font-bold tracking-tight">Enrollment pipeline</h1>
          <p className="mt-2 text-sm text-muted-foreground">Complete the approved lifecycle in order. Each status transition is enforced and audited by the database.</p>
        </header>
        {params.error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{params.error}</p>}
        {params.message && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{params.message}</p>}
        <section className="mt-7 space-y-4">
          {(applications ?? []).map((application) => {
            const latestReview = latestReviews.get(application.id);
            const readyForManualPass = Boolean(latestReview
              && latestReview.decision === "approved"
              && !latestReview.is_draft
              && hasCompleteApproval(latestReview.checklist_results));
            return (
              <article key={application.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <h2 className="text-lg font-semibold">{application.full_name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Application {application.id} · submitted {application.submitted_at ? new Date(application.submitted_at).toLocaleDateString() : "date unavailable"}</p>
                  </div>
                  <span className="w-fit rounded-full bg-muted px-3 py-1 text-xs font-semibold">{application.status.replaceAll("_", " ")}</span>
                </div>
                <div className="mt-5 border-t border-border pt-5">
                  {application.status === "waiting" && (readyForManualPass ? (
                    <form action={passManualVerificationFromEnrollment}>
                      <input type="hidden" name="applicationId" value={application.id} />
                      <button className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground">Complete manual verification</button>
                    </form>
                  ) : <p className="text-sm text-amber-800">Manual verification is locked until the approved checklist is fully complete.</p>)}
                  {application.status === "manually_verified" && (
                    <form action={enrollApplication} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      <input type="hidden" name="applicationId" value={application.id} />
                      <label className="grid gap-1 text-sm font-medium">Member role
                        <select name="memberRole" required className="min-h-11 rounded-xl border border-input bg-background px-3">
                          <option value="student">Student</option><option value="intern">Intern</option><option value="contract_member">Contract member</option><option value="staff">Staff</option><option value="consultant">Consultant</option>
                        </select>
                      </label>
                      <button className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground">Enroll applicant</button>
                    </form>
                  )}
                  {application.status === "enrolled" && (
                    <form action={recordPhysicalVerification} className="space-y-4">
                      <input type="hidden" name="applicationId" value={application.id} />
                      <fieldset className="flex flex-wrap gap-3">
                        <legend className="mb-2 text-sm font-semibold">Verify originals against each configured set</legend>
                        {configuredSets.map((set) => <label key={set.label} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm"><input type="checkbox" name="set" value={set.label} required className="size-4 accent-primary" />{set.label}</label>)}
                      </fieldset>
                      <button disabled={configuredSets.length !== 3} className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">Record physical verification</button>
                    </form>
                  )}
                  {application.status === "physically_verified" && (
                    <form action={generateApplicationId}>
                      <input type="hidden" name="applicationId" value={application.id} />
                      <button className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground">Generate member ID and PDF</button>
                    </form>
                  )}
                  {application.status === "id_generated" && (
                    <div className="space-y-3">
                      <form action={assignApplicationBatch} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <input type="hidden" name="applicationId" value={application.id} />
                        <label className="grid gap-1 text-sm font-medium">Batch
                          <select name="batchId" required className="min-h-11 rounded-xl border border-input bg-background px-3">
                            <option value="">Select a batch</option>
                            {availableBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}{batch.capacity ? ` (capacity ${batch.capacity})` : ""}</option>)}
                          </select>
                        </label>
                        <label className="grid gap-1 text-sm font-medium">Capacity override reason <span className="font-normal text-muted-foreground">Required only if the batch is full</span>
                          <input name="overrideReason" maxLength={500} className="min-h-11 rounded-xl border border-input bg-background px-3" />
                        </label>
                        <button disabled={availableBatches.length === 0} className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">Assign to batch</button>
                      </form>
                      <p className="text-sm text-muted-foreground">ID {activeCardByMember.get(application.applicant_id)?.id_number ?? "not found"} · PDF is available to the member before batch assignment.</p>
                      <form action={reissueApplicationId}>
                        <input type="hidden" name="applicationId" value={application.id} />
                        <button className="min-h-10 rounded-lg border border-border px-3 text-sm font-semibold">Reissue ID card</button>
                      </form>
                    </div>
                  )}
                  {application.status === "active_in_batch" && (
                    <div className="space-y-3">
                      <p className="text-sm text-muted-foreground">ID {activeCardByMember.get(application.applicant_id)?.id_number ?? "not found"} · Batch assigned.</p>
                      <form action={reissueApplicationId}>
                        <input type="hidden" name="applicationId" value={application.id} />
                        <button className="min-h-10 rounded-lg border border-border px-3 text-sm font-semibold">Reissue ID card</button>
                      </form>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          {!applications?.length && <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No applications are waiting for enrollment actions.</p>}
        </section>
      </div>
    </main>
  );
}
