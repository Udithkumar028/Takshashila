"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, FileCheck2, ShieldCheck } from "lucide-react";

import {
  DocumentChecklist,
  type DocumentBarModel,
  type RequiredDocument,
  type UploadedDocument,
} from "@/components/application/DocumentBar";
import { ProgressRing } from "@/components/application/ProgressRing";
import { Stepper, type StepItem } from "@/components/application/Stepper";
import { type DocumentState } from "@/components/application/StatusChip";
import { saveConsentAndSubmit, saveEducation, savePersonalDetails, saveSkills } from "@/app/(applicant)/application/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Education = {
  id: string;
  institution: string;
  qualification: string;
  completion_year: number;
  percentage: number | null;
};

type Application = {
  id: string;
  applicant_id: string;
  status: string;
  full_name: string;
  dob: string;
  gender: string | null;
  address: unknown;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  pan_last4: string | null;
  aadhaar_last4: string | null;
  passport_last4: string | null;
  passport_expiry: string | null;
  bank_last4: string | null;
  bank_ifsc: string | null;
  progress: unknown;
};

type Correction = { item_key: string; applicant_comment: string };
type Transfer = { state: DocumentState; progress: number; error: string | null };
type UploadResponse = {
  id?: string;
  doc_key?: string;
  original_name?: string;
  status?: string;
  error?: string;
};

const initialTransfer: Transfer = { state: "idle", progress: 0, error: null };
const steps = [
  { key: "account", label: "Account" },
  { key: "personal", label: "Personal" },
  { key: "documents", label: "Documents" },
  { key: "review", label: "Review & Consent" },
  { key: "submitted", label: "Submitted" },
] as const;

function progressValue(progress: unknown, key: "personal" | "review"): boolean {
  if (!progress || typeof progress !== "object" || Array.isArray(progress)) return false;
  return (progress as Record<string, unknown>)[key] === true;
}

function addressPart(address: unknown, key: string): string {
  if (!address || typeof address !== "object" || Array.isArray(address)) return "";
  const value = (address as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

function statusForDocument(document: UploadedDocument | undefined): DocumentState {
  if (!document) return "idle";
  if (document.status === "verified") return "verified";
  if (document.status === "rejected") return "needs_reupload";
  return "uploaded";
}

function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || typeof createImageBitmap !== "function") return Promise.resolve(file);
  return createImageBitmap(file).then((bitmap) => {
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise<File>((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob || blob.size >= file.size) {
          resolve(file);
          return;
        }
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" }));
      }, "image/jpeg", 0.84);
    });
  });
}

export default function ApplicationPage() {
  const router = useRouter();
  const [supabase] = useState(createSupabaseBrowserClient);
  const [application, setApplication] = useState<Application | null>(null);
  const [requiredDocuments, setRequiredDocuments] = useState<RequiredDocument[]>([]);
  const [documents, setDocuments] = useState<UploadedDocument[]>([]);
  const [education, setEducation] = useState<Education[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillsText, setSkillsText] = useState("");
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [mobile, setMobile] = useState("");
  const [activeStep, setActiveStep] = useState<string>("personal");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const [personalMessage, setPersonalMessage] = useState("");
  const [transferByKey, setTransferByKey] = useState<Record<string, Transfer>>({});
  const retryFiles = useRef<Record<string, File | undefined>>({});
  const [documentConsent, setDocumentConsent] = useState<Record<string, boolean>>({});
  const [wholeConsent, setWholeConsent] = useState(false);

  const load = useCallback(async () => {
    setPageError("");
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) {
      setPageError("Unable to check your sign-in. Refresh the page to retry.");
      setLoading(false);
      return;
    }
    if (!authData.user?.email_confirmed_at) {
      router.push("/login");
      return;
    }
    const [{ data: profile, error: profileError }, { data: app, error: appError }, { data: configured, error: configError }] = await Promise.all([
      supabase.from("profiles").select("role,phone").eq("id", authData.user.id).maybeSingle(),
      supabase.from("applications")
        .select("id,applicant_id,status,full_name,dob,gender,address,emergency_contact_name,emergency_contact_phone,pan_last4,aadhaar_last4,passport_last4,passport_expiry,bank_last4,bank_ifsc,progress")
        .eq("applicant_id", authData.user.id).maybeSingle(),
      supabase.from("required_documents").select("key,label,accepted_types,max_size_bytes,required,sort_order").order("sort_order"),
    ]);
    if (profileError || appError || configError) {
      setPageError("Unable to load your application. Refresh to retry.");
      setLoading(false);
      return;
    }
    if (!profile || profile.role !== "applicant") {
      router.push("/dashboard");
      return;
    }
    setMobile(profile.phone ?? "");
    setApplication(app as Application | null);
    setRequiredDocuments(configured ?? []);
    if (app) {
      const [{ data: documentRows, error: documentError }, { data: educationRows, error: educationError }, { data: skillRows, error: skillsError }, { data: correctionRows, error: correctionError }] = await Promise.all([
        supabase.from("application_documents")
          .select("id,doc_key,original_name,status,reviewer_comment")
          .eq("application_id", app.id).neq("status", "superseded").order("uploaded_at", { ascending: true }),
        supabase.from("application_education")
          .select("id,institution,qualification,completion_year,percentage")
          .eq("application_id", app.id).order("completion_year", { ascending: false }),
        supabase.from("application_skills").select("skill").eq("application_id", app.id).order("skill"),
        supabase.from("application_corrections")
          .select("item_key,applicant_comment")
          .eq("application_id", app.id).is("resolved_at", null),
      ]);
      if (documentError || educationError || skillsError || correctionError) {
        setPageError("Unable to load your saved documents or corrections.");
      } else {
        setDocuments((documentRows ?? []).filter((row): row is UploadedDocument & { doc_key: string } => row.doc_key !== null));
        setEducation(educationRows ?? []);
        const savedSkills = (skillRows ?? []).map((row) => row.skill);
        setSkills(savedSkills);
        setSkillsText(savedSkills.join("\n"));
        setCorrections(correctionRows ?? []);
        const activeDocumentKeys = new Set(
          (documentRows ?? [])
            .filter((row) => row.doc_key && row.status !== "rejected")
            .map((row) => row.doc_key),
        );
        const pendingItems = correctionRows ?? [];
        const nextStep = app.status === "needs_correction"
          ? pendingItems.some((item) => item.item_key.startsWith("personal.")) ? "personal"
            : pendingItems.some((item) => item.item_key.startsWith("document.")) ? "documents" : "review"
          : !progressValue(app.progress, "personal") ? "personal"
            : (configured ?? []).some((document) => document.required && !activeDocumentKeys.has(document.key)) ? "documents" : "review";
        setActiveStep(nextStep);
      }
      if (app.status === "application_submitted" || app.status === "under_review" || app.status === "waiting"
        || app.status === "manually_verified" || app.status === "enrolled" || app.status === "physically_verified"
        || app.status === "id_generated" || app.status === "active_in_batch") {
        router.replace("/application/submitted");
      }
    }
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const latestDocuments = useMemo(() => {
    const current: Record<string, UploadedDocument> = {};
    for (const document of documents) current[document.doc_key] = document;
    return current;
  }, [documents]);

  const requiredUploaded = useMemo(() => requiredDocuments.filter((item) => item.required)
    .filter((item) => latestDocuments[item.key] && latestDocuments[item.key]!.status !== "rejected").length,
  [latestDocuments, requiredDocuments]);
  const requiredCount = requiredDocuments.filter((item) => item.required).length;
  const missingCount = Math.max(0, requiredCount - requiredUploaded);
  const isCorrection = application?.status === "needs_correction";
  const pendingPersonalCorrections = corrections.filter((item) => item.item_key.startsWith("personal."));
  const canEditPersonalField = (key: string) =>
    !isCorrection || pendingPersonalCorrections.some((item) => item.item_key === key);
  const visibleDocumentConfigs = isCorrection && corrections.length > 0
    ? requiredDocuments.filter((item) => corrections.some((correction) => correction.item_key === `document.${item.key}`))
    : requiredDocuments;

  const documentRows: DocumentBarModel[] = visibleDocumentConfigs.map((config) => {
    const document = latestDocuments[config.key] ?? null;
    const transfer = transferByKey[config.key] ?? initialTransfer;
    return {
      config,
      document,
      state: transfer.state === "idle" ? statusForDocument(document ?? undefined) : transfer.state,
      progress: transfer.progress,
      error: transfer.error ?? (document?.status === "rejected" ? document.reviewer_comment : null),
      previewUrl: null,
    };
  });

  const stepsForStepper: StepItem[] = steps.map(({ key, label }) => {
    const correctionAtStep = (key === "personal" && pendingPersonalCorrections.length > 0)
      || (key === "documents" && isCorrection && corrections.some((item) => item.item_key.startsWith("document.")));
    let done = false;
    if (key === "account") done = true;
    if (key === "personal") done = Boolean(application && progressValue(application.progress, "personal"));
    if (key === "documents") done = requiredCount > 0 && missingCount === 0;
    if (key === "review") done = Boolean(application && progressValue(application.progress, "review"));
    if (key === "submitted") done = application?.status === "application_submitted";
    return {
      key,
      label,
      state: correctionAtStep ? "needs_correction" : done ? "done" : activeStep === key ? "in_progress" : "not_started",
    };
  });

  async function handlePersonalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setPageError("");
    setPersonalMessage("");
    const form = new FormData(event.currentTarget);
    const result = await savePersonalDetails({
      applicationId: application?.id ?? null,
      fullName: String(form.get("fullName") ?? ""),
      dob: String(form.get("dob") ?? ""),
      gender: String(form.get("gender") ?? "prefer_not_to_say"),
      addressLine1: String(form.get("addressLine1") ?? ""),
      addressLine2: String(form.get("addressLine2") ?? ""),
      city: String(form.get("city") ?? ""),
      state: String(form.get("state") ?? ""),
      postalCode: String(form.get("postalCode") ?? ""),
      emergencyContactName: String(form.get("emergencyContactName") ?? ""),
      emergencyContactPhone: String(form.get("emergencyContactPhone") ?? ""),
      mobile: String(form.get("mobile") ?? ""),
      pan: String(form.get("pan") ?? ""),
      aadhaar: String(form.get("aadhaar") ?? ""),
      passport: String(form.get("passport") ?? ""),
      passportExpiry: String(form.get("passportExpiry") ?? ""),
      bankAccount: String(form.get("bankAccount") ?? ""),
      bankIfsc: String(form.get("bankIfsc") ?? ""),
    });
    setSaving(false);
    if ("error" in result) {
      setPageError(result.error ?? "Unable to save personal details.");
      return;
    }
    setPersonalMessage("Personal details saved securely.");
    await load();
    setActiveStep("documents");
  }

  async function handleEducationSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!application) return;
    const form = new FormData(event.currentTarget);
    const institution = String(form.get("institution") ?? "").trim();
    const qualification = String(form.get("qualification") ?? "").trim();
    const year = String(form.get("completionYear") ?? "");
    const percentageText = String(form.get("percentage") ?? "");
    if (!institution && !qualification && !year && !percentageText) return;
    setSaving(true);
    const result = await saveEducation({
      applicationId: application.id,
      entries: [{
        institution,
        qualification,
        completionYear: Number(year),
        percentage: percentageText ? Number(percentageText) : null,
      }],
    });
    setSaving(false);
    if ("error" in result) setPageError(result.error ?? "Unable to save education details.");
    else await load();
  }

  async function handleSkillsSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!application) return;
    const form = new FormData(event.currentTarget);
    const skillList = String(form.get("skills") ?? "")
      .split(/[,\n]/)
      .map((skill) => skill.trim())
      .filter(Boolean);
    setSaving(true);
    const result = await saveSkills({ applicationId: application.id, skills: skillList });
    setSaving(false);
    if ("error" in result) setPageError(result.error ?? "Unable to save skills.");
    else await load();
  }

  function uploadFile(docKey: string, file: File): void {
    const config = requiredDocuments.find((item) => item.key === docKey);
    if (!application || !config) return;
    if (!config.accepted_types.includes(file.type) || file.size > Math.min(config.max_size_bytes, 5 * 1024 * 1024)) {
      setTransferByKey((current) => ({ ...current, [docKey]: { state: "failed", progress: 0, error: "Choose an accepted file under 5 MB." } }));
      return;
    }
    retryFiles.current[docKey] = file;
    setTransferByKey((current) => ({ ...current, [docKey]: { state: "uploading", progress: 0, error: null } }));
    void compressImage(file).then((compressedFile) => new Promise<UploadResponse>((resolve, reject) => {
      const body = new FormData();
      body.append("docKey", docKey);
      body.append("file", compressedFile);
      const request = new XMLHttpRequest();
      request.open("POST", `/api/applications/${application.id}/documents`);
      request.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        setTransferByKey((current) => ({
          ...current,
          [docKey]: { state: "uploading", progress: Math.min(99, Math.round((event.loaded / event.total) * 100)), error: null },
        }));
      };
      request.onload = () => {
        let response: UploadResponse;
        try {
          response = JSON.parse(request.responseText) as UploadResponse;
        } catch {
          reject(new Error("Upload service returned an unreadable response."));
          return;
        }
        if (request.status < 200 || request.status >= 300) {
          reject(new Error(response.error ?? "Upload failed. Retry this document."));
          return;
        }
        resolve(response);
      };
      request.onerror = () => reject(new Error("Network error. Check your connection and retry."));
      request.send(body);
    })).then(async () => {
      retryFiles.current[docKey] = undefined;
      setTransferByKey((current) => ({ ...current, [docKey]: { state: "uploaded", progress: 100, error: null } }));
      await load();
    }).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : "Upload failed. Retry this document.";
      setTransferByKey((current) => ({ ...current, [docKey]: { state: "failed", progress: 0, error: reason } }));
    });
  }

  async function removeDocument(docKey: string) {
    if (!application) return;
    const document = latestDocuments[docKey];
    if (!document) return;
    setPageError("");
    const response = await fetch(`/api/applications/${application.id}/documents`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ documentId: document.id }),
    });
    const result = await response.json() as { error?: string; warning?: string };
    if (!response.ok) {
      setPageError(result.error ?? "Unable to remove the document.");
      return;
    }
    if (result.warning) setPageError(result.warning);
    await load();
  }

  async function submitReview() {
    if (!application || saving || missingCount > 0) return;
    const uploadedKeys = documents.map((item) => item.doc_key);
    if (!wholeConsent || uploadedKeys.some((key) => !documentConsent[key])) {
      setPageError("Accept the whole-application consent and each uploaded document consent.");
      return;
    }
    setSaving(true);
    setPageError("");
    const result = await saveConsentAndSubmit({
      applicationId: application.id,
      wholeApplication: true,
      documentKeys: uploadedKeys,
    });
    setSaving(false);
    if ("error" in result) {
      setPageError(result.error ?? "Unable to submit the application.");
      return;
    }
    router.push("/application/submitted");
  }

  if (loading) {
    return <main className="grid min-h-screen place-items-center bg-background text-muted-foreground">Loading your secure application…</main>;
  }

  if (!application && requiredDocuments.length === 0) {
    return <main className="mx-auto max-w-xl p-8 text-center"><h1 className="text-2xl font-bold">Application is unavailable</h1><p className="mt-3 text-muted-foreground">{pageError || "Required document settings could not be loaded."}</p></main>;
  }

  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">Takshasila · Applicant workspace</Link>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Your application</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Complete each step at your pace. Your progress is saved as you go.</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <ProgressRing value={requiredCount ? (requiredUploaded / requiredCount) * 100 : 0} label={`${requiredUploaded} of ${requiredCount} required uploaded`} />
          </div>
        </header>

        <section className="rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-5">
          <Stepper steps={stepsForStepper} activeStep={activeStep} onStepSelect={setActiveStep} />
        </section>

        {pageError && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-100">{pageError}</p>}

        {activeStep === "account" && (
          <section className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-1 size-5 text-emerald-600" />
              <div><h2 className="text-xl font-semibold">Account verified</h2><p className="mt-2 text-sm text-muted-foreground">Your email account is verified. Continue to your personal details.</p></div>
            </div>
            <button type="button" onClick={() => setActiveStep("personal")} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground">Continue <ArrowRight className="size-4" /></button>
          </section>
        )}

        {activeStep === "personal" && (
          <>
          <form onSubmit={handlePersonalSubmit} className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
            <div className="mb-6 flex items-start gap-3">
              <ShieldCheck className="mt-1 size-5 text-primary" />
              <div><h2 className="text-xl font-semibold">Personal details</h2><p className="mt-1 text-sm text-muted-foreground">Sensitive identity and bank numbers are encrypted before storage.</p></div>
            </div>
            {personalMessage && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">{personalMessage}</p>}
            {isCorrection && pendingPersonalCorrections.map((item) => <p key={item.item_key} className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-100">{item.item_key.replace("personal.", "").replaceAll("_", " ")}: {corrections.find((correction) => correction.item_key === item.item_key)?.applicant_comment}</p>)}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium">Full name<input name="fullName" required minLength={2} readOnly={!canEditPersonalField("personal.full_name")} defaultValue={application?.full_name ?? ""} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium">Date of birth<input name="dob" required type="date" max={new Date().toISOString().slice(0, 10)} readOnly={!canEditPersonalField("personal.dob")} defaultValue={application?.dob ?? ""} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium">Gender<select name={canEditPersonalField("personal.gender") ? "gender" : undefined} disabled={!canEditPersonalField("personal.gender")} defaultValue={application?.gender ?? "prefer_not_to_say"} className="min-h-11 rounded-xl border border-input bg-background px-3 disabled:bg-muted"><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="prefer_not_to_say">Prefer not to say</option></select>{!canEditPersonalField("personal.gender") && <input type="hidden" name="gender" value={application?.gender ?? "prefer_not_to_say"} />}</label>
              <label className="grid gap-1.5 text-sm font-medium">Mobile number<input name="mobile" required type="tel" readOnly={!canEditPersonalField("personal.mobile")} defaultValue={mobile} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Address line 1<input name="addressLine1" required readOnly={!canEditPersonalField("personal.address")} defaultValue={addressPart(application?.address, "line1")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Address line 2<input name="addressLine2" readOnly={!canEditPersonalField("personal.address")} defaultValue={addressPart(application?.address, "line2")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium">City<input name="city" required readOnly={!canEditPersonalField("personal.address")} defaultValue={addressPart(application?.address, "city")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium">State<input name="state" required readOnly={!canEditPersonalField("personal.address")} defaultValue={addressPart(application?.address, "state")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium">Postal code<input name="postalCode" required readOnly={!canEditPersonalField("personal.address")} defaultValue={addressPart(application?.address, "postal_code")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium">Emergency contact name<input name="emergencyContactName" required readOnly={!canEditPersonalField("personal.emergency_contact")} defaultValue={application?.emergency_contact_name ?? ""} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              <label className="grid gap-1.5 text-sm font-medium">Emergency contact mobile<input name="emergencyContactPhone" required type="tel" readOnly={!canEditPersonalField("personal.emergency_contact")} defaultValue={application?.emergency_contact_phone ?? ""} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
            </div>
            <details className="mt-6 rounded-xl border border-border p-4">
              <summary className="cursor-pointer font-semibold">Identity and bank numbers (encrypted)</summary>
              <p className="mt-2 text-sm text-muted-foreground">Leave a field empty to keep its saved value. Saved values are shown only as last four digits.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium">PAN{application?.pan_last4 && <span className="text-xs font-normal text-muted-foreground">Saved ending {application.pan_last4}</span>}<input name="pan" autoComplete="off" maxLength={10} readOnly={!canEditPersonalField("personal.pan")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
                <label className="grid gap-1.5 text-sm font-medium">Aadhaar{application?.aadhaar_last4 && <span className="text-xs font-normal text-muted-foreground">Saved ending {application.aadhaar_last4}</span>}<input name="aadhaar" inputMode="numeric" autoComplete="off" maxLength={14} readOnly={!canEditPersonalField("personal.aadhaar")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
                <label className="grid gap-1.5 text-sm font-medium">Passport number{application?.passport_last4 && <span className="text-xs font-normal text-muted-foreground">Saved ending {application.passport_last4}</span>}<input name="passport" autoComplete="off" maxLength={9} readOnly={!canEditPersonalField("personal.passport")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
                <label className="grid gap-1.5 text-sm font-medium">Passport expiry<input name="passportExpiry" type="date" min={new Date().toISOString().slice(0, 10)} readOnly={!canEditPersonalField("personal.passport_expiry")} defaultValue={application?.passport_expiry ?? ""} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
                <label className="grid gap-1.5 text-sm font-medium">Bank account number{application?.bank_last4 && <span className="text-xs font-normal text-muted-foreground">Saved ending {application.bank_last4}</span>}<input name="bankAccount" autoComplete="off" maxLength={34} readOnly={!canEditPersonalField("personal.bank_account")} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
                <label className="grid gap-1.5 text-sm font-medium">IFSC<input name="bankIfsc" autoComplete="off" maxLength={11} readOnly={!canEditPersonalField("personal.bank_ifsc")} defaultValue={application?.bank_ifsc ?? ""} className="min-h-11 rounded-xl border border-input bg-background px-3 read-only:bg-muted" /></label>
              </div>
            </details>

            <button type="submit" disabled={saving} className="mt-6 min-h-12 rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Saving…" : "Save and continue"}</button>
          </form>
          <form onSubmit={handleEducationSubmit} className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
            <h2 className="font-semibold">Education details</h2>
            {isCorrection && corrections.some((item) => item.item_key === "personal.education") && <p className="mt-2 text-sm text-red-800">{corrections.find((item) => item.item_key === "personal.education")?.applicant_comment}</p>}
            {education.map((item) => <p key={item.id} className="mt-2 text-sm text-muted-foreground">{item.qualification} · {item.institution} · {item.completion_year}{item.percentage === null ? "" : ` · ${item.percentage}%`}</p>)}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">Institution<input name="institution" className="min-h-10 rounded-lg border border-input bg-background px-3" /></label>
              <label className="grid gap-1 text-sm">Qualification<input name="qualification" className="min-h-10 rounded-lg border border-input bg-background px-3" /></label>
              <label className="grid gap-1 text-sm">Completion year<input name="completionYear" type="number" min="1950" max={new Date().getFullYear()} className="min-h-10 rounded-lg border border-input bg-background px-3" /></label>
              <label className="grid gap-1 text-sm">Percentage<input name="percentage" type="number" min="0" max="100" step="0.01" className="min-h-10 rounded-lg border border-input bg-background px-3" /></label>
            </div>
            <button type="submit" disabled={!application || saving || (isCorrection && !corrections.some((item) => item.item_key === "personal.education"))} className="mt-3 min-h-10 rounded-lg border border-border px-4 text-sm font-semibold disabled:opacity-50">Save education</button>
          </form>
          <form onSubmit={handleSkillsSubmit} className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
            <h2 className="font-semibold">Skills</h2>
            {isCorrection && corrections.some((item) => item.item_key === "personal.skills") && <p className="mt-2 text-sm text-red-800">{corrections.find((item) => item.item_key === "personal.skills")?.applicant_comment}</p>}
            <p className="mt-1 text-sm text-muted-foreground">Enter up to 30 skills, separated by commas or new lines.</p>
            <label htmlFor="application-skills" className="mt-2 block text-sm font-medium">Skills</label>
            <textarea id="application-skills" name="skills" rows={4} maxLength={2000} value={skillsText} onChange={(event) => setSkillsText(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-input bg-background p-3 text-sm" />
            <button type="submit" disabled={!application || saving || (isCorrection && !corrections.some((item) => item.item_key === "personal.skills"))} className="mt-3 min-h-10 rounded-lg border border-border px-4 text-sm font-semibold disabled:opacity-50">Save skills</button>
          </form>
          </>
        )}

        {activeStep === "documents" && (
          <section className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div><h2 className="text-xl font-semibold">All documents</h2><p className="mt-1 text-sm text-muted-foreground">Each upload is private. You can upload and retry different rows independently.</p></div>
              <div className="rounded-xl bg-muted px-4 py-3 text-sm font-semibold">
                {requiredUploaded} of {requiredCount} required uploaded
                {missingCount > 0 && <span className="ml-1 font-normal text-muted-foreground">· {missingCount} more {missingCount === 1 ? "document" : "documents"} to go</span>}
              </div>
            </div>
            {isCorrection && visibleDocumentConfigs.length === 0 && <p className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">No documents need correction.</p>}
            {isCorrection && visibleDocumentConfigs.length > 0 && <div className="mt-5 space-y-3">{corrections.filter((item) => item.item_key.startsWith("document.")).map((item) => <p key={item.item_key} className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{item.item_key.replace("document.", "").replaceAll("_", " ")}: {item.applicant_comment}</p>)}</div>}
            <div className="mt-5">
              <DocumentChecklist
                rows={documentRows}
                onUpload={uploadFile}
                onRetry={(key) => {
                  const file = retryFiles.current[key];
                  if (file) uploadFile(key, file);
                }}
                onRemove={(key) => void removeDocument(key)}
              />
            </div>
            <button type="button" onClick={() => setActiveStep("review")} disabled={missingCount > 0} className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">
              Continue to review <ArrowRight className="size-4" />
            </button>
            {missingCount > 0 && <p className="mt-2 text-sm text-muted-foreground">Upload {missingCount} more required {missingCount === 1 ? "document" : "documents"} to continue.</p>}
          </section>
        )}

        {activeStep === "review" && (
          <section className="mt-6 grid gap-5 lg:grid-cols-[1fr_.7fr]">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
              <h2 className="text-xl font-semibold">Review your application</h2>
              <p className="mt-1 text-sm text-muted-foreground">Check every detail before you submit.</p>
              <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Name</dt><dd className="font-medium">{application?.full_name || "Not entered"}</dd></div>
                <div><dt className="text-muted-foreground">Date of birth</dt><dd className="font-medium">{application?.dob || "Not entered"}</dd></div>
                <div><dt className="text-muted-foreground">Mobile</dt><dd className="font-medium">{mobile || "Not entered"}</dd></div>
                <div><dt className="text-muted-foreground">Address</dt><dd className="font-medium">{[addressPart(application?.address, "line1"), addressPart(application?.address, "city"), addressPart(application?.address, "state"), addressPart(application?.address, "postal_code")].filter(Boolean).join(", ") || "Not entered"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-muted-foreground">Education</dt><dd className="font-medium">{education.length ? education.map((item) => `${item.qualification} — ${item.institution} (${item.completion_year})`).join("; ") : "No education details entered"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-muted-foreground">Skills</dt><dd className="font-medium">{skills.length ? skills.join(", ") : "No skills entered"}</dd></div>
              </dl>
              <h3 className="mt-6 font-semibold">Uploaded documents</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {documents.map((document) => <li key={document.id} className="flex items-center gap-2"><FileCheck2 className="size-4 text-emerald-600" />{document.doc_key.replaceAll("_", " ")} — {document.original_name ?? "Uploaded"}</li>)}
              </ul>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
              <h2 className="text-xl font-semibold">Consent v1.0</h2>
              <p className="mt-2 text-sm text-muted-foreground">Consent is recorded with the acceptance time and request IP address.</p>
              <div className="mt-5 space-y-3">
                {documents.map((document) => (
                  <label key={document.doc_key} className="flex min-h-11 items-start gap-3 rounded-xl border border-border p-3 text-sm">
                    <input
                      type="checkbox"
                      checked={Boolean(documentConsent[document.doc_key])}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setDocumentConsent((current) => ({ ...current, [document.doc_key]: checked }));
                      }}
                      className="mt-1 size-4 accent-primary"
                    />
                    <span>I consent to processing and verification of my {document.doc_key.replaceAll("_", " ")} document.</span>
                  </label>
                ))}
                <label className="flex min-h-11 items-start gap-3 rounded-xl border border-border p-3 text-sm">
                  <input type="checkbox" checked={wholeConsent} onChange={(event) => setWholeConsent(event.currentTarget.checked)} className="mt-1 size-4 accent-primary" />
                  <span>I consent to processing and verification of this application and confirm the submitted information is accurate.</span>
                </label>
              </div>
              <button type="button" onClick={() => void submitReview()} disabled={saving || missingCount > 0 || !wholeConsent || documents.some((item) => !documentConsent[item.doc_key])} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50">
                {saving ? "Submitting…" : isCorrection ? "Resubmit corrections" : "Submit application"}
              </button>
              {missingCount > 0 && <p className="mt-2 text-sm text-red-700">{missingCount} more required {missingCount === 1 ? "document is" : "documents are"} needed before you can submit.</p>}
            </div>
          </section>
        )}

        {activeStep === "submitted" && <section className="mt-6 rounded-2xl border border-border bg-card p-8 text-center shadow-sm"><CheckCircle2 className="mx-auto size-10 text-emerald-600" /><h2 className="mt-4 text-2xl font-bold">Application submitted</h2><p className="mt-2 text-muted-foreground">Track its status from your applicant dashboard.</p><Link href="/application/submitted" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground">Open tracker</Link></section>}
      </div>
    </main>
  );
}
