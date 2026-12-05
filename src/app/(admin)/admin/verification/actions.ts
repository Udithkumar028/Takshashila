"use server";

import { z } from "zod";

import { verificationChecklistKeys } from "@/lib/verification-checklist";
import { isValidAadhaar, isValidIfsc, isValidPan, isValidPassport } from "@/lib/validators";
import { decryptApplicationSensitiveValue } from "@/server/crypto";
import { createAuthenticatedSupabaseClient } from "@/server/supabase";

const idSchema = z.string().uuid();
const staffRoles = ["verification_officer", "admin", "super_admin"];
const correctionKeySchema = z.string().regex(/^(personal\.[a-z_]+|document\.[a-z][a-z0-9_]*)$/);
const personalCorrectionKeys = new Set([
  "personal.full_name",
  "personal.dob",
  "personal.gender",
  "personal.address",
  "personal.emergency_contact",
  "personal.mobile",
  "personal.pan",
  "personal.aadhaar",
  "personal.passport",
  "personal.passport_expiry",
  "personal.bank_account",
  "personal.bank_ifsc",
  "personal.education",
  "personal.skills",
]);

async function authorizeReviewer(applicationId: string) {
  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return { ok: false as const, error: "Sign in to continue." };
  const { data: profile, error: profileError } = await supabase
    .from("profiles").select("role").eq("id", authData.user.id).maybeSingle();
  if (profileError || !profile) return { ok: false as const, error: "Unable to verify your role." };
  if (!staffRoles.includes(profile.role)) return { ok: false as const, error: "A verification role is required." };
  const { data: application, error: applicationError } = await supabase
    .from("applications").select("id,applicant_id,status").eq("id", applicationId).maybeSingle();
  if (applicationError || !application) return { ok: false as const, error: "Application not found or access denied." };
  if (application.applicant_id === authData.user.id) return { ok: false as const, error: "You cannot review your own application." };
  return { ok: true as const, supabase, user: authData.user, role: profile.role, application };
}

export async function pickUpApplication(input: unknown) {
  const parsedId = z.object({ applicationId: idSchema }).safeParse(input);
  if (!parsedId.success) return { error: "Invalid application reference." };
  const context = await authorizeReviewer(parsedId.data.applicationId);
  if (!context.ok) return { error: context.error };
  if (context.application.status !== "application_submitted") return { error: "This application is no longer available for pick-up." };
  const { error } = await context.supabase.rpc("transition_application_status", {
    app: context.application.id,
    target: "under_review",
    note: "Picked up for verification",
  });
  return error ? { error: error.message } : { success: true };
}

export async function updateDocumentDecision(input: unknown) {
  const refs = z.object({ applicationId: idSchema, documentId: idSchema }).safeParse(input);
  if (!refs.success) return { error: "Invalid document reference." };
  const context = await authorizeReviewer(refs.data.applicationId);
  if (!context.ok) return { error: context.error };
  if (context.application.status !== "under_review") return { error: "Documents can only be updated while an application is under review." };
  const parsed = z.object({
    applicationId: idSchema,
    documentId: idSchema,
    result: z.enum(["verified", "rejected"]),
    comment: z.string().trim().max(1000),
  }).safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid document decision." };
  if (parsed.data.result === "rejected" && !parsed.data.comment) return { error: "A reviewer comment is required for a document failure." };
  const { data: document, error: documentError } = await context.supabase
    .from("application_documents")
    .select("id")
    .eq("id", parsed.data.documentId)
    .eq("application_id", context.application.id)
    .maybeSingle();
  if (documentError || !document) return { error: "Document not found for this application." };
  const { error } = await context.supabase.rpc("review_application_document", {
    p_document_id: parsed.data.documentId,
    p_result: parsed.data.result,
    p_comment: parsed.data.comment,
  });
  return error ? { error: error.message } : { success: true };
}

export async function saveVerificationChecklist(input: unknown) {
  const refs = z.object({ applicationId: idSchema }).safeParse(input);
  if (!refs.success) return { error: "Invalid application reference." };
  const context = await authorizeReviewer(refs.data.applicationId);
  if (!context.ok) return { error: context.error };
  if (context.application.status !== "under_review") return { error: "The checklist is only editable while the application is under review." };
  const parsed = z.object({
    applicationId: idSchema,
    results: z.record(z.string(), z.enum(["pass", "fail", "not_applicable"])),
    reasons: z.record(z.string(), z.string().trim().max(1000)),
    internalNotes: z.string().trim().max(4000),
  }).safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid checklist data." };
  const resultKeys = Object.keys(parsed.data.results);
  if (resultKeys.length !== verificationChecklistKeys.length
    || verificationChecklistKeys.some((key) => !resultKeys.includes(key))) {
    return { error: "Complete every checklist item before saving." };
  }
  const missingReason = resultKeys.find((key) => parsed.data.results[key] === "fail" && !parsed.data.reasons[key]?.trim());
  if (missingReason) return { error: "Every failed checklist item needs a reason." };
  const checklist = Object.fromEntries(resultKeys.map((key) => [
    key,
    parsed.data.results[key] !== "fail",
  ]));
  const { error } = await context.supabase.from("verification_reviews").insert({
    application_id: context.application.id,
    reviewer_id: context.user.id,
    checklist,
    checklist_results: parsed.data.results,
    checklist_reasons: parsed.data.reasons,
    decision: "needs_correction",
    is_draft: true,
    notes: parsed.data.internalNotes || null,
  });
  return error ? { error: "Unable to save the checklist." } : { success: true };
}

export async function decideApplication(input: unknown) {
  const refs = z.object({ applicationId: idSchema }).safeParse(input);
  if (!refs.success) return { error: "Invalid application reference." };
  const context = await authorizeReviewer(refs.data.applicationId);
  if (!context.ok) return { error: context.error };
  if (context.application.status !== "under_review") return { error: "A decision can only be made while the application is under review." };
  const parsed = z.object({
    applicationId: idSchema,
    decision: z.enum(["approve", "request_correction", "reject"]),
    reason: z.string().trim().min(1).max(2000),
    correctionItems: z.array(correctionKeySchema).max(40).refine((items) => new Set(items).size === items.length),
    itemReasons: z.record(z.string(), z.string().trim().max(1000)),
    results: z.record(z.string(), z.enum(["pass", "fail", "not_applicable"])),
    reasons: z.record(z.string(), z.string().trim().max(1000)),
    internalNotes: z.string().trim().max(4000),
  }).safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid decision." };
  if (parsed.data.decision === "request_correction" && parsed.data.correctionItems.length === 0) {
    return { error: "Select at least one field or document to correct." };
  }
  if (parsed.data.decision === "request_correction") {
    const invalidPersonalKey = parsed.data.correctionItems.find((key) =>
      key.startsWith("personal.") && !personalCorrectionKeys.has(key),
    );
    if (invalidPersonalKey) return { error: "A selected personal correction is not supported." };
    const documentKeys = parsed.data.correctionItems.flatMap((key) => key.startsWith("document.") ? [key.slice("document.".length)] : []);
    if (documentKeys.length) {
      const { data: configuredDocuments, error: configError } = await context.supabase
        .from("required_documents").select("key").in("key", documentKeys);
      if (configError) return { error: "Unable to validate selected document corrections." };
      if (new Set((configuredDocuments ?? []).map((document) => document.key)).size !== documentKeys.length) {
        return { error: "A selected document correction is not configured." };
      }
    }
  }
  if (parsed.data.decision === "request_correction"
    && parsed.data.correctionItems.some((key) => !parsed.data.itemReasons[key]?.trim())) {
    return { error: "Write an applicant-visible reason for every selected correction." };
  }
  if (parsed.data.decision === "approve") {
    if (verificationChecklistKeys.some((key) => !parsed.data.results[key]
      || parsed.data.results[key] === "fail")) {
      return { error: "Approval requires every checklist item to pass or be marked not applicable." };
    }
  }
  const resultKeys = Object.keys(parsed.data.results);
  if (resultKeys.length !== verificationChecklistKeys.length
    || verificationChecklistKeys.some((key) => !resultKeys.includes(key))) {
    return { error: "Save a result for every checklist item before deciding." };
  }
  const missingFailureReason = resultKeys.find((key) =>
    parsed.data.results[key] === "fail" && !parsed.data.reasons[key]?.trim(),
  );
  if (missingFailureReason) return { error: "Every failed checklist item needs a reason." };

  const checklist = Object.fromEntries(resultKeys.map((key) => [
    key,
    parsed.data.results[key] !== "fail",
  ]));
  const decision = parsed.data.decision === "approve" ? "approved"
    : parsed.data.decision === "reject" ? "rejected" : "needs_correction";
  const { error: reviewError } = await context.supabase.from("verification_reviews").insert({
    application_id: context.application.id,
    reviewer_id: context.user.id,
    checklist,
    checklist_results: parsed.data.results,
    checklist_reasons: parsed.data.reasons,
    correction_items: parsed.data.correctionItems,
    decision,
    is_draft: false,
    notes: parsed.data.internalNotes || null,
  });
  if (reviewError) return { error: "Unable to save the decision record." };

  if (parsed.data.decision === "request_correction") {
    const { data: existingCorrections, error: correctionReadError } = await context.supabase
      .from("application_corrections")
      .select("item_key")
      .eq("application_id", context.application.id)
      .is("resolved_at", null);
    if (correctionReadError) return { error: "Review was saved, but existing applicant corrections could not be checked." };
    const existingKeys = new Set((existingCorrections ?? []).map((item) => item.item_key));
    const correctionRows = parsed.data.correctionItems.filter((itemKey) => !existingKeys.has(itemKey)).map((itemKey) => ({
      application_id: context.application.id,
      item_key: itemKey,
      applicant_comment: parsed.data.itemReasons[itemKey]!.trim(),
      reviewer_id: context.user.id,
    }));
    if (correctionRows.length) {
      const { error: correctionsError } = await context.supabase.from("application_corrections").insert(correctionRows);
      if (correctionsError) return { error: "Review was saved, but applicant correction instructions could not be saved." };
    }
  }

  const target = parsed.data.decision === "approve" ? "waiting"
    : parsed.data.decision === "reject" ? "rejected" : "needs_correction";
  const { error: transitionError } = await context.supabase.rpc("transition_application_status", {
    app: context.application.id,
    target,
    note: parsed.data.reason,
  });
  return transitionError ? { error: transitionError.message } : { success: true, status: target };
}

export async function addInternalNote(input: unknown) {
  const refs = z.object({ applicationId: idSchema }).safeParse(input);
  if (!refs.success) return { error: "Invalid application reference." };
  const context = await authorizeReviewer(refs.data.applicationId);
  if (!context.ok) return { error: context.error };
  const parsed = z.object({
    applicationId: idSchema,
    note: z.string().trim().min(1).max(4000),
  }).safeParse(input);
  if (!parsed.success) return { error: "Enter an internal note." };
  const { error } = await context.supabase.from("internal_notes").insert({
    application_id: context.application.id,
    author_id: context.user.id,
    body: parsed.data.note,
  });
  return error ? { error: "Unable to save the internal note." } : { success: true };
}

export async function passManualVerification(input: unknown) {
  const parsed = z.object({ applicationId: idSchema }).safeParse(input);
  if (!parsed.success) return { error: "Invalid application reference." };
  const context = await authorizeReviewer(parsed.data.applicationId);
  if (!context.ok) return { error: context.error };
  if (context.application.status !== "waiting") return { error: "Only an approved application can be manually verified." };
  const { error } = await context.supabase.rpc("transition_application_status", {
    app: context.application.id,
    target: "manually_verified",
    note: "Manual verification checklist passed",
  });
  return error ? { error: error.message } : { success: true };
}

export async function getVerificationFormatHints(input: unknown) {
  const parsed = z.object({ applicationId: idSchema }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Invalid application reference." };
  const context = await authorizeReviewer(parsed.data.applicationId);
  if (!context.ok) return { ok: false as const, error: context.error };
  const { data: application, error } = await context.supabase
    .from("applications")
    .select("pan_encrypted,aadhaar_encrypted,passport_encrypted,bank_ifsc,passport_expiry")
    .eq("id", context.application.id).maybeSingle();
  if (error || !application) return { ok: false as const, error: "Unable to load format-check inputs." };
  try {
    const pan = application.pan_encrypted ? decryptApplicationSensitiveValue(application.pan_encrypted) : null;
    const aadhaar = application.aadhaar_encrypted ? decryptApplicationSensitiveValue(application.aadhaar_encrypted) : null;
    const passport = application.passport_encrypted ? decryptApplicationSensitiveValue(application.passport_encrypted) : null;
    return {
      ok: true as const,
      hints: {
        pan: pan ? isValidPan(pan) : null,
        aadhaar: aadhaar ? isValidAadhaar(aadhaar) : null,
        passport: passport ? isValidPassport(passport) : null,
        ifsc: application.bank_ifsc ? isValidIfsc(application.bank_ifsc) : null,
        passportExpiry: application.passport_expiry
          ? application.passport_expiry > new Date().toISOString().slice(0, 10)
          : null,
      },
    };
  } catch {
    return { ok: false as const, error: "Format hints could not be calculated from the encrypted values." };
  }
}

export async function getDuplicateSignals(input: unknown) {
  const parsed = z.object({ applicationId: idSchema }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Invalid application reference." };
  const context = await authorizeReviewer(parsed.data.applicationId);
  if (!context.ok) return { ok: false as const, error: context.error };
  const { data, error } = await context.supabase.rpc("application_duplicate_signals", {
    p_application_id: context.application.id,
  });
  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false as const, error: "Duplicate signals could not be loaded." };
  }
  return { ok: true as const, signals: data as Record<string, boolean> };
}
