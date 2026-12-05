"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Minus, Plus, ShieldAlert } from "lucide-react";

import { createDocumentViewUrl } from "@/app/actions/documents";
import { revealSensitiveValues } from "@/app/(applicant)/application/actions";
import {
  addInternalNote,
  decideApplication,
  getDuplicateSignals,
  getVerificationFormatHints,
  passManualVerification,
  pickUpApplication,
  saveVerificationChecklist,
  updateDocumentDecision,
} from "@/app/(admin)/admin/verification/actions";
import { type ChecklistResult, verificationChecklistKeys, verificationSteps } from "@/lib/verification-checklist";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ApplicationDetail = {
  id: string;
  applicant_id: string;
  status: string;
  full_name: string;
  dob: string;
  gender: string | null;
  address: unknown;
  pan_last4: string | null;
  aadhaar_last4: string | null;
  passport_last4: string | null;
  bank_last4: string | null;
  bank_ifsc: string | null;
  passport_expiry: string | null;
};
type ReviewDocument = {
  id: string;
  doc_key: string | null;
  doc_type: string;
  status: string;
  reviewer_comment: string | null;
  original_name: string | null;
  storage_path: string;
  content_type: string | null;
  uploaded_at: string;
  file_sha256: string | null;
};
type EducationRow = { id: string; institution: string; qualification: string; completion_year: number; percentage: number | null };
type SkillRow = { id: string; skill: string };
type TimelineEntry = { action: string; created_at: string; actor_id: string | null; note?: string | null };
type FormatHints = { pan: boolean | null; aadhaar: boolean | null; passport: boolean | null; ifsc: boolean | null; passportExpiry: boolean | null };
type DuplicateSignals = Record<string, boolean>;
type ReviewSummary = {
  decision: string;
  created_at: string;
  reviewer_id: string;
  reviewer_name: string;
  is_draft: boolean;
  checklist_results: unknown;
};

function parseChecklistResults(value: unknown): Record<string, ChecklistResult> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const validKeys = new Set<string>(verificationChecklistKeys);
  const results: Record<string, ChecklistResult> = {};
  for (const [key, result] of Object.entries(value)) {
    if (validKeys.has(key) && (result === "pass" || result === "fail" || result === "not_applicable")) {
      results[key] = result;
    }
  }
  return results;
}

function parseChecklistReasons(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

const personalCorrectionOptions: Array<[string, string]> = [
  ["personal.full_name", "Applicant name"],
  ["personal.dob", "Date of birth"],
  ["personal.gender", "Gender"],
  ["personal.address", "Address"],
  ["personal.emergency_contact", "Emergency contact"],
  ["personal.mobile", "Mobile number"],
  ["personal.pan", "PAN number"],
  ["personal.aadhaar", "Aadhaar number"],
  ["personal.passport", "Passport number"],
  ["personal.passport_expiry", "Passport expiry"],
  ["personal.bank_account", "Bank account number"],
  ["personal.bank_ifsc", "Bank IFSC"],
  ["personal.education", "Education details"],
  ["personal.skills", "Skills"],
];
const duplicateSignalLabels: Array<[string, string]> = [
  ["same_id_and_name", "ID last-four and name used elsewhere"],
  ["same_bank_and_name", "Bank last-four and name used elsewhere"],
  ["same_phone", "Phone number used elsewhere"],
  ["same_email", "Email address used elsewhere"],
  ["reused_document_file", "Exact file reused in another application"],
];

function addressText(address: unknown): string {
  if (!address || typeof address !== "object" || Array.isArray(address)) return "—";
  const record = address as Record<string, unknown>;
  return ["line1", "line2", "city", "state", "postal_code"]
    .map((key) => record[key]).filter((value): value is string => typeof value === "string" && value.length > 0).join(", ") || "—";
}

function displayDate(value: string): string {
  return new Date(value).toLocaleString();
}

export default function VerificationDetail({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const [supabase] = useState(createSupabaseBrowserClient);
  const [application, setApplication] = useState<ApplicationDetail | null>(null);
  const [phoneLast4, setPhoneLast4] = useState<string | null>(null);
  const [documents, setDocuments] = useState<ReviewDocument[]>([]);
  const [requiredKeys, setRequiredKeys] = useState<string[]>([]);
  const [education, setEducation] = useState<EducationRow[]>([]);
  const [skills, setSkills] = useState<SkillRow[]>([]);
  const [transitions, setTransitions] = useState<Array<{ to_status: string; created_at: string; note: string | null }>>([]);
  const [auditEntries, setAuditEntries] = useState<TimelineEntry[]>([]);
  const [internalNotes, setInternalNotes] = useState<Array<{ body: string; created_at: string; author_id: string }>>([]);
  const [reviewSummary, setReviewSummary] = useState<ReviewSummary[]>([]);
  const [activeTab, setActiveTab] = useState<string>(verificationSteps[0].key);
  const [results, setResults] = useState<Record<string, ChecklistResult>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [formatHints, setFormatHints] = useState<FormatHints | null>(null);
  const [duplicateSignals, setDuplicateSignals] = useState<DuplicateSignals | null>(null);
  const [preview, setPreview] = useState<{ id: string; url: string; type: string | null; label: string } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [revealPassword, setRevealPassword] = useState("");
  const [revealed, setRevealed] = useState<Record<string, string | null> | null>(null);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedCorrections, setSelectedCorrections] = useState<string[]>([]);
  const [itemReasons, setItemReasons] = useState<Record<string, string>>({});
  const [decisionReason, setDecisionReason] = useState("");
  const [internalNoteText, setInternalNoteText] = useState("");
  const [documentComment, setDocumentComment] = useState("");
  const [selectedDocument, setSelectedDocument] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      router.replace("/login");
      return;
    }
    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("role").eq("id", authData.user.id).maybeSingle();
    if (profileError || !profile || !["verification_officer", "admin", "super_admin"].includes(profile.role)) {
      router.replace("/dashboard");
      return;
    }
    const { data: row, error: applicationError } = await supabase
      .from("applications")
      .select("id,applicant_id,status,full_name,dob,gender,address,pan_last4,aadhaar_last4,passport_last4,bank_last4,bank_ifsc,passport_expiry")
      .eq("id", applicationId).maybeSingle();
    if (applicationError || !row) {
      setError("Application not found or access denied.");
      setLoading(false);
      return;
    }
    if (row.applicant_id === authData.user.id) {
      setError("You cannot review your own application.");
      setLoading(false);
      return;
    }
    setApplication(row);
    const [{ data: ownerProfile }, { data: documentRows, error: documentsError }, { data: requiredRows, error: requiredError }, { data: educationRows, error: educationError }, { data: skillRows, error: skillsError }, { data: transitionRows, error: transitionsError }, { data: notes, error: notesError }, { data: reviews, error: reviewsError }] = await Promise.all([
      supabase.from("profiles").select("phone").eq("id", row.applicant_id).maybeSingle(),
      supabase.from("application_documents")
        .select("id,doc_key,doc_type,status,reviewer_comment,original_name,storage_path,content_type,uploaded_at,file_sha256")
        .eq("application_id", applicationId).neq("status", "superseded").order("uploaded_at", { ascending: true }),
      supabase.from("required_documents").select("key").eq("required", true).order("sort_order"),
      supabase.from("application_education").select("id,institution,qualification,completion_year,percentage")
        .eq("application_id", applicationId).order("completion_year", { ascending: true }),
      supabase.from("application_skills").select("id,skill")
        .eq("application_id", applicationId).order("skill"),
      supabase.from("status_transitions").select("to_status,created_at,note")
        .eq("entity_id", applicationId).order("created_at", { ascending: true }),
      supabase.from("internal_notes").select("body,created_at,author_id")
        .eq("application_id", applicationId).order("created_at", { ascending: false }),
      supabase.from("verification_reviews").select("decision,created_at,reviewer_id,is_draft,checklist_results,checklist_reasons")
        .eq("application_id", applicationId).order("created_at", { ascending: false }),
    ]);
    setPhoneLast4(ownerProfile?.phone?.replace(/\s/g, "").slice(-4) ?? null);
    if (documentsError || requiredError || educationError || skillsError || transitionsError || notesError || reviewsError) {
      setError("Some verification records could not be loaded.");
    }
    setDocuments(documentRows ?? []);
    setRequiredKeys((requiredRows ?? []).map((item) => item.key));
    setEducation(educationRows ?? []);
    setSkills(skillRows ?? []);
    setTransitions(transitionRows ?? []);
    setInternalNotes(notes ?? []);
    const reviewerIds = [...new Set((reviews ?? []).map((item) => item.reviewer_id))];
    const { data: reviewerProfiles, error: reviewerProfilesError } = reviewerIds.length
      ? await supabase.from("profiles").select("id,full_name").in("id", reviewerIds)
      : { data: [], error: null };
    if (reviewerProfilesError) setError("Application data loaded, but reviewer identities could not be loaded.");
    const reviewerNames = new Map((reviewerProfiles ?? []).map((profile) => [profile.id, profile.full_name ?? profile.id]));
    setReviewSummary((reviews ?? []).map((item) => ({
      ...item,
      reviewer_name: reviewerNames.get(item.reviewer_id) ?? item.reviewer_id,
    })));
    const latestReview = reviews?.[0];
    setResults(latestReview ? parseChecklistResults(latestReview.checklist_results) : {});
    setReasons(latestReview ? parseChecklistReasons(latestReview.checklist_reasons) : {});
    const docIds = (documentRows ?? []).map((item) => item.id);
    if (docIds.length) {
      const { data: logs, error: logsError } = await supabase
        .from("audit_logs").select("action,created_at,actor_id")
        .in("entity_id", [applicationId, ...docIds]).order("created_at", { ascending: false });
      if (logsError) setError("Application data loaded, but audited activity could not be loaded.");
      else setAuditEntries(logs ?? []);
    }
    setLoading(false);
  }, [applicationId, router, supabase]);

  useEffect(() => {
    void Promise.resolve().then(load);
    return () => {
      if (revealTimer.current) clearTimeout(revealTimer.current);
    };
  }, [load]);

  const documentKeys = useMemo(() => documents.flatMap((item) => item.doc_key ? [item.doc_key] : []), [documents]);
  const allDocumentKeys = [...new Set([...requiredKeys, ...documentKeys])];
  const correctionOptions: Array<[string, string]> = [
    ...personalCorrectionOptions,
    ...allDocumentKeys.map((key): [string, string] => [`document.${key}`, key.replaceAll("_", " ")]),
  ];
  const currentStep = verificationSteps.find((item) => item.key === activeTab) ?? verificationSteps[0];
  const activeDocs = documents.filter((item) => item.status !== "superseded");
  const missingRequired = requiredKeys.filter((key) => !activeDocs.some((document) => document.doc_key === key && document.status !== "rejected"));
  const readyForDecision = verificationChecklistKeys.every((key) => results[key] && results[key] !== "fail");

  useEffect(() => {
    if (activeTab === "formats" && !formatHints && application) {
      void getVerificationFormatHints({ applicationId }).then((result) => {
        if (!result.ok) setError(result.error);
        else setFormatHints(result.hints);
      });
    }
    if (activeTab === "fraud" && !duplicateSignals && application) {
      void getDuplicateSignals({ applicationId }).then((result) => {
        if (!result.ok) setError(result.error);
        else setDuplicateSignals(result.signals);
      });
    }
  }, [activeTab, application, applicationId, duplicateSignals, formatHints]);

  function setResult(itemKey: string, value: ChecklistResult) {
    setResults((current) => ({ ...current, [itemKey]: value }));
  }

  async function pickUp() {
    setSaving(true);
    setError("");
    const result = await pickUpApplication({ applicationId });
    setSaving(false);
    if ("error" in result) setError(result.error ?? "Unable to pick up the application.");
    else {
      setMessage("Application picked up for review.");
      await load();
    }
  }

  async function viewDocument(document: ReviewDocument) {
    setError("");
    const result = await createDocumentViewUrl({ applicationId, documentId: document.id });
    if ("error" in result) {
      setError(result.error ?? "Unable to open the document.");
      return;
    }
    setPreview({
      id: document.id,
      url: result.url,
      type: document.content_type,
      label: document.original_name ?? document.doc_key ?? document.doc_type,
    });
    setZoom(1);
  }

  async function changeDocumentStatus(document: ReviewDocument, result: "verified" | "rejected") {
    if (result === "rejected" && !documentComment.trim()) {
      setError("A reason is required before rejecting a document.");
      return;
    }
    setSaving(true);
    setError("");
    const response = await updateDocumentDecision({
      applicationId,
      documentId: document.id,
      result,
      comment: documentComment,
    });
    setSaving(false);
    if ("error" in response) setError(response.error ?? "Unable to update the document.");
    else {
      setDocumentComment("");
      setMessage(result === "verified" ? "Document marked verified." : "Applicant correction request added for this document.");
      await load();
    }
  }

  async function saveChecklist() {
    if (!application) return;
    setSaving(true);
    setError("");
    const response = await saveVerificationChecklist({
      applicationId,
      results,
      reasons,
      internalNotes: "",
    });
    setSaving(false);
    if ("error" in response) setError(response.error ?? "Unable to save the checklist.");
    else setMessage("Checklist results saved with reviewer and timestamp.");
  }

  async function submitDecision(decision: "approve" | "request_correction" | "reject") {
    if (!application || !decisionReason.trim()) {
      setError("A reason is required for every decision.");
      return;
    }
    if (decision === "request_correction" && selectedCorrections.length === 0) {
      setError("Select the specific fields or documents that need correction.");
      return;
    }
    if (decision === "request_correction" && selectedCorrections.some((key) => !itemReasons[key]?.trim())) {
      setError("Write an applicant-visible reason for each selected correction.");
      return;
    }
    setSaving(true);
    setError("");
    const response = await decideApplication({
      applicationId,
      decision,
      reason: decisionReason,
      correctionItems: selectedCorrections,
      itemReasons,
      results,
      reasons,
      internalNotes: "",
    });
    setSaving(false);
    if ("error" in response) setError(response.error ?? "Unable to save the decision.");
    else {
      setMessage(`Application decision saved: ${response.status?.replaceAll("_", " ")}.`);
      await load();
    }
  }

  async function submitInternalNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const response = await addInternalNote({ applicationId, note: internalNoteText });
    setSaving(false);
    if ("error" in response) setError(response.error ?? "Unable to save the internal note.");
    else {
      setInternalNoteText("");
      setMessage("Internal note saved for staff.");
      await load();
    }
  }

  async function revealValues() {
    setSaving(true);
    setError("");
    const response = await revealSensitiveValues({ applicationId, password: revealPassword });
    setRevealPassword("");
    setSaving(false);
    if ("error" in response) setError(response.error ?? "Unable to complete manual verification.");
    else {
      setRevealed(response.values);
      if (revealTimer.current) clearTimeout(revealTimer.current);
      revealTimer.current = setTimeout(() => setRevealed(null), 30_000);
    }
  }

  async function completeManualVerification() {
    setSaving(true);
    setError("");
    const response = await passManualVerification({ applicationId });
    setSaving(false);
    if ("error" in response) setError(response.error ?? "Unable to complete manual verification.");
    else {
      setMessage("Manual verification is complete.");
      await load();
    }
  }

  if (loading) return <main className="grid min-h-screen place-items-center text-muted-foreground">Loading application review…</main>;
  if (!application) return <main className="mx-auto max-w-xl p-8 text-center"><h1 className="text-xl font-bold">Verification unavailable</h1><p role="alert" className="mt-3 text-sm text-red-700">{error}</p></main>;

  return (
    <main className="min-h-screen bg-background px-3 py-5 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1500px]">
        <Link href="/admin/verification" className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Verification queue</Link>
        <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Application {application.id}</p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{application.full_name}</h1>
            <p className="mt-1 text-sm capitalize text-muted-foreground">{application.status.replaceAll("_", " ")} · DOB {application.dob}</p>
          </div>
          {application.status === "application_submitted" && <button type="button" onClick={() => void pickUp()} disabled={saving} className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">Pick up application</button>}
          {application.status === "waiting" && <button type="button" onClick={() => void completeManualVerification()} disabled={saving} className="min-h-11 rounded-xl bg-emerald-700 px-4 font-semibold text-white disabled:opacity-50">Manual verification pass</button>}
        </header>
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {message && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(300px,.85fr)_minmax(450px,1.15fr)]">
          <aside className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-lg font-semibold">Application documents</h2>
            <p className="mt-1 text-xs text-muted-foreground">Each document view is audited. Signed views expire after two minutes.</p>
            <div className="mt-4 space-y-3">
              {activeDocs.map((document) => (
                <article key={document.id} className="rounded-xl border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{document.doc_key?.replaceAll("_", " ") ?? document.doc_type.replaceAll("_", " ")}</p>
                      <p className="mt-1 truncate text-xs text-muted-foreground">{document.original_name ?? document.storage_path.split("/").pop()}</p>
                      <p className="mt-1 text-xs capitalize text-muted-foreground">{document.status.replaceAll("_", " ")}</p>
                      {document.reviewer_comment && <p className="mt-2 text-xs text-red-800">{document.reviewer_comment}</p>}
                    </div>
                    <button type="button" onClick={() => void viewDocument(document)} className="min-h-10 shrink-0 rounded-lg border border-border px-3 text-sm font-semibold">View</button>
                  </div>
                  {application.status === "under_review" && (
                    <div className="mt-3 grid gap-2">
                      <label className="grid gap-1 text-xs font-medium">Failure reason (required to reject)<textarea value={selectedDocument === document.id ? documentComment : ""} onFocus={() => setSelectedDocument(document.id)} onChange={(event) => { setSelectedDocument(document.id); setDocumentComment(event.currentTarget.value); }} rows={2} className="rounded-lg border border-input bg-background p-2 text-sm" /></label>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => void changeDocumentStatus(document, "verified")} disabled={saving} className="min-h-10 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white disabled:opacity-50">Mark verified</button>
                        <button type="button" onClick={() => void changeDocumentStatus(document, "rejected")} disabled={saving} className="min-h-10 rounded-lg border border-red-300 px-3 text-xs font-semibold text-red-800 disabled:opacity-50">Needs re-upload</button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
              {activeDocs.length === 0 && <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">No documents uploaded.</p>}
            </div>
            {preview && (
              <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-8">
                <section role="dialog" aria-modal="true" aria-label={`Document viewer: ${preview.label}`} className="flex max-h-[95vh] w-full max-w-6xl flex-col rounded-2xl bg-background p-3 shadow-2xl">
                  <header className="flex items-center justify-between gap-2 border-b border-border pb-3">
                    <h2 className="truncate font-semibold">{preview.label}</h2>
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(.75, value - .25))} className="grid size-10 place-items-center rounded-lg border border-border"><Minus className="size-4" /></button>
                      <button type="button" aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(3, value + .25))} className="grid size-10 place-items-center rounded-lg border border-border"><Plus className="size-4" /></button>
                      <button type="button" onClick={() => setPreview(null)} className="min-h-10 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground">Close</button>
                    </div>
                  </header>
                  <div className="mt-3 min-h-0 flex-1 overflow-auto bg-muted">
                    {preview.type?.startsWith("image/") ? (
                      // Document view audit is written before the short-lived URL is returned.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={preview.url} alt={preview.label} style={{ transform: `scale(${zoom})`, transformOrigin: "top left" }} className="mx-auto max-h-[78vh] max-w-full object-contain" />
                    ) : (
                      <iframe title={preview.label} src={preview.url} style={{ transform: `scale(${zoom})`, transformOrigin: "top left" }} className="h-[78vh] w-full" />
                    )}
                  </div>
                </section>
              </div>
            )}
          </aside>

          <section className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-lg font-semibold">Guided verification</h2>
            <nav aria-label="Verification steps" className="mt-4 overflow-x-auto">
              <ol className="flex min-w-max gap-2 pb-2">
                {verificationSteps.map((step) => (
                  <li key={step.key}>
                    <button type="button" aria-current={activeTab === step.key ? "step" : undefined} onClick={() => setActiveTab(step.key)} className={`min-h-10 rounded-xl px-3 text-xs font-semibold ${activeTab === step.key ? "bg-primary text-primary-foreground" : "border border-border hover:bg-muted"}`}>{step.label}</button>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="mt-4 rounded-xl bg-muted/50 p-4">
              <h3 className="font-semibold">Applicant data (masked)</h3>
              <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Full name</dt><dd>{application.full_name}</dd></div>
                <div><dt className="text-muted-foreground">Date of birth</dt><dd>{application.dob}</dd></div>
                <div><dt className="text-muted-foreground">Address</dt><dd>{addressText(application.address)}</dd></div>
                <div><dt className="text-muted-foreground">Mobile</dt><dd>{phoneLast4 ? `•••• ${phoneLast4}` : "Not provided"}</dd></div>
                <div><dt className="text-muted-foreground">PAN</dt><dd>{application.pan_last4 ? `•••• ${application.pan_last4}` : "Not provided"}</dd></div>
                <div><dt className="text-muted-foreground">Aadhaar</dt><dd>{application.aadhaar_last4 ? `•••• ${application.aadhaar_last4}` : "Not provided"}</dd></div>
                <div><dt className="text-muted-foreground">Passport</dt><dd>{application.passport_last4 ? `•••• ${application.passport_last4}` : "Not provided"}{application.passport_expiry ? ` · expires ${application.passport_expiry}` : ""}</dd></div>
                <div><dt className="text-muted-foreground">Bank account</dt><dd>{application.bank_last4 ? `•••• ${application.bank_last4}` : "Not provided"}</dd></div>
                <div><dt className="text-muted-foreground">IFSC</dt><dd>{application.bank_ifsc ? `••••${application.bank_ifsc.slice(-4)}` : "Not provided"}</dd></div>
              </dl>
              <div className="mt-4 flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-medium">Re-authenticate to reveal<input type="password" autoComplete="current-password" value={revealPassword} onChange={(event) => setRevealPassword(event.currentTarget.value)} className="min-h-10 rounded-lg border border-input bg-background px-3 text-sm" /></label>
                <button type="button" onClick={() => void revealValues()} disabled={!revealPassword || saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold disabled:opacity-50"><Eye className="size-4" /> Reveal for 30 seconds</button>
                {revealed && <button type="button" onClick={() => setRevealed(null)} className="inline-flex min-h-10 items-center gap-2 rounded-lg text-sm text-muted-foreground"><EyeOff className="size-4" /> Hide now</button>}
              </div>
              {revealed && <dl className="mt-3 grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm sm:grid-cols-2">
                {Object.entries(revealed).map(([key, value]) => <div key={key}><dt className="capitalize text-amber-900">{key.replaceAll(/([A-Z])/g, " $1")}</dt><dd className="font-mono text-amber-950">{value ?? "Not provided"}</dd></div>)}
              </dl>}
            </div>

            {activeTab === "completeness" && <div className="mt-4 rounded-xl border border-border p-4 text-sm">
              <p><strong>Required documents:</strong> {missingRequired.length ? `Missing or rejected: ${missingRequired.join(", ")}` : "All configured required documents are present."}</p>
              <p className="mt-2 text-muted-foreground">Open each document to verify readability, image quality, duplicates, and passport expiry against the original.</p>
            </div>}
            {activeTab === "identity" && <p className="mt-4 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Compare applicant name, date of birth and masked last-four identity values against Aadhaar, PAN and passport. Use Reveal only when the full number is necessary for verification.</p>}
            {activeTab === "consistency" && <p className="mt-4 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Compare name and date of birth across identity, bank proof and education documents. Note acceptable spelling or initial differences. Confirm photo identity visually.</p>}
            {activeTab === "formats" && <div className="mt-4 rounded-xl border border-border p-4">
              <div className="flex items-center gap-2 font-semibold"><ShieldAlert className="size-4 text-amber-600" />Automatic hints — not final decisions</div>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {[
                  ["PAN pattern", formatHints?.pan],
                  ["Aadhaar 12 digits and checksum", formatHints?.aadhaar],
                  ["Passport pattern", formatHints?.passport],
                  ["IFSC pattern", formatHints?.ifsc],
                  ["Passport expiry in the future", formatHints?.passportExpiry],
                ].map(([label, hint]) => <div key={String(label)} className="flex justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2"><dt>{label}</dt><dd className={hint === false ? "font-semibold text-red-700" : "text-muted-foreground"}>{hint === null || hint === undefined ? "Not provided / unavailable" : hint ? "Looks valid" : "Suspicious — verify manually"}</dd></div>)}
              </dl>
            </div>}
            {activeTab === "education" && <div className="mt-4 space-y-2">
              <h3 className="font-semibold">Education</h3>
              {education.map((item) => <article key={item.id} className="rounded-xl border border-border p-3 text-sm"><p className="font-semibold">{item.qualification} · {item.institution}</p><p className="mt-1 text-muted-foreground">Year {item.completion_year} · {item.percentage === null ? "Percentage not entered" : `${item.percentage}%`}</p></article>)}
              {!education.length && <p className="rounded-xl bg-muted p-4 text-sm">No education details entered.</p>}
              <h3 className="pt-3 font-semibold">Skills</h3>
              {skills.length ? <ul className="flex flex-wrap gap-2">{skills.map((item) => <li key={item.id} className="rounded-full border border-border px-3 py-1 text-sm">{item.skill}</li>)}</ul> : <p className="rounded-xl bg-muted p-4 text-sm">No skills entered.</p>}
            </div>}
            {activeTab === "fraud" && <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {duplicateSignalLabels.map(([key, label]) => <div key={key} className={`rounded-xl border p-3 text-sm ${duplicateSignals?.[key] ? "border-red-300 bg-red-50 text-red-900" : "border-border bg-muted/40"}`}><span className="font-semibold">{duplicateSignals?.[key] ? "Signal found" : duplicateSignals ? "No signal" : "Checking…"}</span><p className="mt-1">{label}</p></div>)}
            </div>}
            {activeTab === "bank" && <p className="mt-4 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Compare the account-holder name in bank proof with the applicant’s name and verify the IFSC shown on the uploaded proof.</p>}
            {activeTab === "decision" && application.status === "under_review" && <div className="mt-4 space-y-4">
              <p className="rounded-xl bg-muted/50 p-4 text-sm">Approve only when all checks pass or are not applicable. A reason is mandatory for every decision.</p>
              <fieldset className="rounded-xl border border-border p-4">
                <legend className="px-1 text-sm font-semibold">Applicant corrections (select specific fields/documents)</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {correctionOptions.map(([key, label]) => (
                    <label key={key} className="flex min-h-10 items-center gap-2 rounded-lg border border-border p-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selectedCorrections.includes(key)}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setSelectedCorrections((current) => checked ? [...current, key] : current.filter((value) => value !== key));
                        }}
                        className="size-4 accent-primary"
                      />
                      <span className="capitalize">{label}</span>
                    </label>
                  ))}
                </div>
                {selectedCorrections.map((key) => <label key={key} className="mt-3 grid gap-1 text-sm font-medium">{key.replaceAll(".", " ").replaceAll("_", " ")} — reason shown to applicant<textarea value={itemReasons[key] ?? ""} onChange={(event) => {
                  const value = event.currentTarget.value;
                  setItemReasons((current) => ({ ...current, [key]: value }));
                }} rows={2} className="rounded-lg border border-input bg-background p-2" /></label>)}
              </fieldset>
              <label className="grid gap-1 text-sm font-medium">Decision reason (required)<textarea value={decisionReason} onChange={(event) => setDecisionReason(event.currentTarget.value)} rows={3} className="rounded-lg border border-input bg-background p-3" /></label>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void submitDecision("approve")} disabled={saving || !readyForDecision || results.decision_review_complete !== "pass"} className="min-h-11 rounded-xl bg-emerald-700 px-4 font-semibold text-white disabled:opacity-50">Approve → waiting</button>
                <button type="button" onClick={() => void submitDecision("request_correction")} disabled={saving} className="min-h-11 rounded-xl border border-amber-400 px-4 font-semibold text-amber-900 disabled:opacity-50">Request correction</button>
                <button type="button" onClick={() => void submitDecision("reject")} disabled={saving} className="min-h-11 rounded-xl border border-red-300 px-4 font-semibold text-red-800 disabled:opacity-50">Reject</button>
              </div>
              {!readyForDecision && <p className="text-xs text-muted-foreground">Approval stays disabled until every checklist item passes or is not applicable.</p>}
            </div>}

            {application.status === "under_review" && (
              <>
                <div className="mt-5 space-y-3">
                  {currentStep.items.map((item) => (
                    <fieldset key={item.key} className="rounded-xl border border-border p-3">
                      <legend className="px-1 text-sm font-medium">{item.label}</legend>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(["pass", "fail", "not_applicable"] as const).map((value) => (
                          <label key={value} className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-xs font-semibold ${results[item.key] === value ? "border-primary bg-primary/10" : "border-border"}`}>
                            <input type="radio" name={item.key} value={value} checked={results[item.key] === value} onChange={() => setResult(item.key, value)} className="accent-primary" />
                            {value === "not_applicable" ? "Not applicable" : value}
                          </label>
                        ))}
                      </div>
                      {results[item.key] === "fail" && <label className="mt-2 grid gap-1 text-xs font-medium">Reason required<textarea rows={2} value={reasons[item.key] ?? ""} onChange={(event) => {
                        const value = event.currentTarget.value;
                        setReasons((current) => ({ ...current, [item.key]: value }));
                      }} className="rounded-lg border border-input bg-background p-2 text-sm" /></label>}
                    </fieldset>
                  ))}
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button type="button" onClick={() => void saveChecklist()} disabled={saving || Object.keys(results).length !== verificationChecklistKeys.length} className="min-h-11 rounded-xl border border-border px-4 font-semibold disabled:opacity-50">Save checklist</button>
                  {verificationSteps.findIndex((step) => step.key === activeTab) > 0 && <button type="button" onClick={() => setActiveTab(verificationSteps[Math.max(0, verificationSteps.findIndex((step) => step.key === activeTab) - 1)]!.key)} className="min-h-11 rounded-xl border border-border px-4 font-semibold">Previous</button>}
                  {verificationSteps.findIndex((step) => step.key === activeTab) < verificationSteps.length - 1 && <button type="button" onClick={() => setActiveTab(verificationSteps[verificationSteps.findIndex((step) => step.key === activeTab) + 1]!.key)} className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground">Next step</button>}
                </div>
              </>
            )}

            <section className="mt-7 border-t border-border pt-5">
              <h3 className="font-semibold">Internal notes and activity</h3>
              <form onSubmit={submitInternalNote} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium" htmlFor="internal-note">Staff-only internal note<input id="internal-note" value={internalNoteText} onChange={(event) => setInternalNoteText(event.currentTarget.value)} maxLength={4000} className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm" /></label>
                <button type="submit" disabled={saving || !internalNoteText.trim()} className="min-h-11 rounded-xl border border-border px-4 font-semibold disabled:opacity-50">Add internal note</button>
              </form>
              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <div><h4 className="text-xs font-bold uppercase text-muted-foreground">Status transitions</h4><ul className="mt-2 space-y-2">{transitions.map((item, index) => <li key={`${item.created_at}-${index}`} className="text-xs"><strong className="capitalize">{item.to_status.replaceAll("_", " ")}</strong><p className="text-muted-foreground">{displayDate(item.created_at)}{item.note ? ` · ${item.note}` : ""}</p></li>)}</ul></div>
                <div><h4 className="text-xs font-bold uppercase text-muted-foreground">Audit log</h4><ul className="mt-2 space-y-2">{auditEntries.map((item, index) => <li key={`${item.created_at}-${index}`} className="text-xs"><strong>{item.action.replaceAll("_", " ")}</strong><p className="text-muted-foreground">{displayDate(item.created_at)}</p></li>)}</ul></div>
                <div><h4 className="text-xs font-bold uppercase text-muted-foreground">Staff notes / review history</h4><ul className="mt-2 space-y-2">{internalNotes.map((item, index) => <li key={`${item.created_at}-${index}`} className="rounded-lg bg-muted/50 p-2 text-xs"><p>{item.body}</p><p className="mt-1 text-muted-foreground">{displayDate(item.created_at)} · staff {item.author_id.slice(0, 8)}</p></li>)}{reviewSummary.map((item, index) => { const outcomes = Object.values(parseChecklistResults(item.checklist_results)); return <li key={`review-${item.created_at}-${index}`} className="text-xs"><strong className="capitalize">{item.is_draft ? "Checklist saved" : item.decision.replaceAll("_", " ")}</strong><p className="text-muted-foreground">{displayDate(item.created_at)} · {item.reviewer_name} · {outcomes.filter((result) => result === "pass").length} pass, {outcomes.filter((result) => result === "fail").length} fail</p></li>; })}</ul></div>
              </div>
            </section>
          </section>
        </div>
      </div>
    </main>
  );
}
