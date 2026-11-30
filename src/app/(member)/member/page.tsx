import Link from "next/link";
import { redirect } from "next/navigation";

import { downloadMemberIdCard } from "@/app/(member)/member/actions";
import { isEnrolledMemberRole } from "@/lib/authorization";
import { createAuthenticatedSupabaseClient } from "@/server/supabase";

type SearchParams = Promise<{ error?: string }>;

export default async function MemberPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role,full_name,phone")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError) {
    return <main className="mx-auto max-w-3xl p-8" role="alert">Unable to load your member profile.</main>;
  }
  if (!profile || !isEnrolledMemberRole(profile.role)) redirect("/dashboard");

  const [{ data: application, error: applicationError }, { data: enrollment, error: enrollmentError }, { data: card, error: cardError }, { data: membership, error: membershipError }] = await Promise.all([
    supabase.from("applications")
      .select("id,full_name,status,emergency_contact_name,emergency_contact_phone")
      .eq("applicant_id", authData.user.id)
      .maybeSingle(),
    supabase.from("enrollments")
      .select("id,enrolled_at")
      .eq("member_id", authData.user.id)
      .maybeSingle(),
    supabase.from("id_cards")
      .select("id,id_number,issued_at,pdf_path,status")
      .eq("member_id", authData.user.id)
      .eq("status", "active")
      .maybeSingle(),
    supabase.from("batch_members")
      .select("batch_id")
      .eq("member_id", authData.user.id)
      .maybeSingle(),
  ]);
  if (applicationError || enrollmentError || cardError || membershipError) {
    return <main className="mx-auto max-w-3xl p-8" role="alert">Unable to load the member dashboard data.</main>;
  }
  if (!application || !enrollment) redirect("/dashboard");

  const { data: batch, error: batchError } = membership
    ? await supabase.from("batches").select("name,starts_on").eq("id", membership.batch_id).maybeSingle()
    : { data: null, error: null };
  if (batchError) {
    return <main className="mx-auto max-w-3xl p-8" role="alert">Unable to load your assigned batch.</main>;
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">Takshasila</Link>
        <header className="mt-6 rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8">
          <p className="text-sm font-medium text-muted-foreground">Member dashboard</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">{profile.full_name ?? application.full_name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{authData.user.email ?? "Signed-in member"}</p>
        </header>

        {params.error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{params.error}</p>}

        <section className="mt-5 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Application status</h2>
            <p className="mt-3 inline-flex rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold capitalize text-emerald-900">{application.status.replaceAll("_", " ")}</p>
            <p className="mt-3 text-sm text-muted-foreground">{application.full_name}</p>
            <p className="mt-1 text-sm text-muted-foreground">Member role: {profile.role.replaceAll("_", " ")}</p>
          </article>
          <article className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Batch</h2>
            {batch
              ? <><p className="mt-3 text-xl font-semibold">{batch.name}</p><p className="mt-1 text-sm text-muted-foreground">{batch.starts_on ? `Starts ${batch.starts_on}` : "Start date to be announced"}</p></>
              : <p className="mt-3 text-sm text-muted-foreground">Batch assignment is pending.</p>}
          </article>
        </section>

        <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-semibold">Member ID card</h2>
              {card ? (
                <>
                  <p className="mt-2 font-mono text-lg font-semibold">{card.id_number}</p>
                  <p className="mt-1 text-sm text-muted-foreground">Issued {new Date(card.issued_at).toLocaleDateString()}</p>
                </>
              ) : <p className="mt-2 text-sm text-muted-foreground">Your ID card is not available yet.</p>}
            </div>
            {card?.pdf_path && (
              <form action={downloadMemberIdCard}>
                <input type="hidden" name="cardId" value={card.id} />
                <button className="min-h-12 rounded-xl bg-primary px-5 font-semibold text-primary-foreground">Download ID card PDF</button>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
