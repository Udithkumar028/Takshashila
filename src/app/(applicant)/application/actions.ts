"use server";

import { isIP } from "node:net";
import { headers } from "next/headers";
import { z } from "zod";

import { canRevealSensitiveValues } from "@/lib/authorization";
import { checkApplicationRateLimit, rateLimitErrorMessage } from "@/lib/auth/rate-limit";
import type { Database } from "@/lib/database.types";
import { isValidAadhaar, isValidIfsc, isValidPan, isValidPassport } from "@/lib/validators";
import { decryptApplicationSensitiveValue, encryptApplicationSensitiveValue } from "@/server/crypto";
import { createAuthenticatedSupabaseClient } from "@/server/supabase";

const applicationIdSchema = z.string().uuid();
const personalSchema = z.object({
  applicationId: z.string().uuid().nullable(),
  fullName: z.string().trim().min(2).max(120),
  dob: z.iso.date().refine((value) => value <= new Date().toISOString().slice(0, 10), "Date of birth cannot be in the future"),
  gender: z.enum(["female", "male", "non_binary", "prefer_not_to_say"]),
  addressLine1: z.string().trim().min(3).max(160),
  addressLine2: z.string().trim().max(160),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(4).max(12),
  emergencyContactName: z.string().trim().min(2).max(120),
  emergencyContactPhone: z.string().trim().regex(/^[+0-9 ()-]{7,20}$/),
  mobile: z.string().trim().regex(/^[+0-9 ()-]{7,20}$/),
  pan: z.string().trim().max(10),
  aadhaar: z.string().trim().max(14),
  passport: z.string().trim().max(9),
  passportExpiry: z.union([z.iso.date(), z.literal("")]),
  bankAccount: z.string().trim().max(34),
  bankIfsc: z.string().trim().max(11),
});

const educationSchema = z.object({
  applicationId: z.string().uuid(),
  entries: z.array(
    z.object({
      institution: z.string().trim().min(2).max(160),
      qualification: z.string().trim().min(2).max(80),
      completionYear: z.coerce.number().int().min(1950).max(new Date().getFullYear()),
      percentage: z.coerce.number().min(0).max(100).nullable(),
    }),
  ).max(8),
});

const skillsSchema = z.object({
  applicationId: applicationIdSchema,
  skills: z.array(z.string().trim().min(2).max(60)).max(30),
}).superRefine(({ skills }, context) => {
  if (new Set(skills.map((skill) => skill.toLowerCase())).size !== skills.length) {
    context.addIssue({ code: "custom", message: "Remove duplicate skills." });
  }
});

function lastFour(value: string): string | null {
  const digits = value.replace(/\s/g, "");
  return digits ? digits.slice(-4) : null;
}

function encryptedOrNull(value: string): string | null {
  const normalized = value.trim();
  return normalized ? encryptApplicationSensitiveValue(normalized) : null;
}

async function getApplicantContext(applicationId: string | null) {
  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user || !authData.user.email_confirmed_at) {
    return { ok: false as const, error: "Sign in with a verified email address to continue." };
  }
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError) return { ok: false as const, error: "Unable to verify your applicant profile." };
  if (profile?.role !== "applicant") return { ok: false as const, error: "Only an applicant can edit this application." };
  if (applicationId) {
    const { data: application, error: applicationError } = await supabase
      .from("applications")
      .select("id,applicant_id,status")
      .eq("id", applicationId)
      .maybeSingle();
    if (applicationError || !application || application.applicant_id !== authData.user.id) {
      return { ok: false as const, error: "Application not found or access denied." };
    }
    if (application.status !== "registered" && application.status !== "needs_correction") {
      return { ok: false as const, error: "This application is no longer editable." };
    }
    return { ok: true as const, supabase, user: authData.user, application };
  }
  return { ok: true as const, supabase, user: authData.user, application: null };
}

export async function savePersonalDetails(input: unknown) {
  const idResult = z.object({ applicationId: z.string().uuid().nullable() }).safeParse(input);
  if (!idResult.success) return { error: "The application reference is invalid." };
  const context = await getApplicantContext(idResult.data.applicationId);
  if (!context.ok) return { error: context.error };

  const parsed = personalSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the personal details and try again." };
  const form = parsed.data;
  if (form.applicationId !== idResult.data.applicationId) return { error: "The application reference changed." };
  if (form.pan.trim() && !isValidPan(form.pan)) return { error: "Enter a valid PAN number." };
  if (form.aadhaar.trim() && !isValidAadhaar(form.aadhaar)) return { error: "Enter a valid Aadhaar number." };
  if (form.passport.trim() && !isValidPassport(form.passport)) return { error: "Enter a valid passport number." };
  if (form.bankIfsc.trim() && !isValidIfsc(form.bankIfsc)) return { error: "Enter a valid IFSC code." };
  const rateLimit = await checkApplicationRateLimit(await headers(), "application-mutation", context.user.id);
  if (rateLimit) return { error: await rateLimitErrorMessage(rateLimit) };
  const { data: previousApplication, error: previousError } = context.application
    ? await context.supabase.from("applications")
      .select("full_name,dob,gender,address,emergency_contact_name,emergency_contact_phone,pan_encrypted,pan_last4,aadhaar_encrypted,aadhaar_last4,passport_encrypted,passport_last4,passport_expiry,bank_account_encrypted,bank_last4,bank_ifsc")
      .eq("id", context.application.id).maybeSingle()
    : { data: null, error: null };
  if (previousError) return { error: "Unable to load saved application details." };
  const { data: previousProfile, error: previousProfileError } = await context.supabase
    .from("profiles").select("phone").eq("id", context.user.id).maybeSingle();
  if (previousProfileError) return { error: "Unable to load your saved mobile number." };

  const submittedAddress = {
    line1: form.addressLine1,
    line2: form.addressLine2 || null,
    city: form.city,
    state: form.state,
    postal_code: form.postalCode,
  };
  const previousAddress = previousApplication?.address;
  const addressChanged = !previousAddress || typeof previousAddress !== "object" || Array.isArray(previousAddress)
    || Object.entries(submittedAddress).some(([key, value]) => previousAddress[key] !== value);
  const changedKeys: string[] = [];
  if (previousApplication) {
    if (previousApplication.full_name !== form.fullName) changedKeys.push("personal.full_name");
    if (previousApplication.dob !== form.dob) changedKeys.push("personal.dob");
    if (previousApplication.gender !== form.gender) changedKeys.push("personal.gender");
    if (addressChanged) changedKeys.push("personal.address");
    if (previousApplication.emergency_contact_name !== form.emergencyContactName
      || previousApplication.emergency_contact_phone !== form.emergencyContactPhone) changedKeys.push("personal.emergency_contact");
    if (previousProfile?.phone !== form.mobile) changedKeys.push("personal.mobile");
    if (form.pan.trim()) changedKeys.push("personal.pan");
    if (form.aadhaar.trim()) changedKeys.push("personal.aadhaar");
    if (form.passport.trim()) changedKeys.push("personal.passport");
    if (previousApplication.passport_expiry !== (form.passportExpiry || null)) changedKeys.push("personal.passport_expiry");
    if (form.bankAccount.trim()) changedKeys.push("personal.bank_account");
    if (previousApplication.bank_ifsc !== (form.bankIfsc.trim().toUpperCase() || null)) changedKeys.push("personal.bank_ifsc");
  }
  if (context.application?.status === "needs_correction" && changedKeys.length > 0) {
    const { data: pendingCorrections, error: correctionError } = await context.supabase
      .from("application_corrections")
      .select("item_key")
      .eq("application_id", context.application.id)
      .is("resolved_at", null);
    if (correctionError) return { error: "Unable to load the requested corrections." };
    const allowed = new Set((pendingCorrections ?? []).map((item) => item.item_key));
    if (changedKeys.some((key) => !allowed.has(key))) {
      return { error: "Only reviewer-flagged personal details can be changed during a correction." };
    }
  }

  const applicationData = {
    full_name: form.fullName,
    dob: form.dob,
    gender: form.gender,
    address: submittedAddress,
    emergency_contact_name: form.emergencyContactName,
    emergency_contact_phone: form.emergencyContactPhone,
    pan_encrypted: form.pan.trim() ? encryptedOrNull(form.pan.toUpperCase()) : previousApplication?.pan_encrypted ?? null,
    pan_last4: form.pan.trim() ? lastFour(form.pan) : previousApplication?.pan_last4 ?? null,
    aadhaar_encrypted: form.aadhaar.trim() ? encryptedOrNull(form.aadhaar.replace(/\s/g, "")) : previousApplication?.aadhaar_encrypted ?? null,
    aadhaar_last4: form.aadhaar.trim() ? lastFour(form.aadhaar) : previousApplication?.aadhaar_last4 ?? null,
    passport_encrypted: form.passport.trim() ? encryptedOrNull(form.passport.toUpperCase()) : previousApplication?.passport_encrypted ?? null,
    passport_last4: form.passport.trim() ? lastFour(form.passport) : previousApplication?.passport_last4 ?? null,
    passport_expiry: form.passportExpiry || previousApplication?.passport_expiry || null,
    bank_account_encrypted: form.bankAccount.trim() ? encryptedOrNull(form.bankAccount) : previousApplication?.bank_account_encrypted ?? null,
    bank_last4: form.bankAccount.trim() ? lastFour(form.bankAccount) : previousApplication?.bank_last4 ?? null,
    bank_ifsc: form.bankIfsc.trim().toUpperCase() || previousApplication?.bank_ifsc || null,
    progress: { personal: true, review: false },
  };

  if (context.application) {
    const { error } = await context.supabase
      .from("applications")
      .update(applicationData)
      .eq("id", context.application.id);
    if (error) return { error: "Unable to save personal details. Please try again." };
  } else {
    const { error } = await context.supabase.from("applications").insert({
      ...applicationData,
      applicant_id: context.user.id,
    });
    if (error) {
      console.error("Application insert failed", { code: error.code });
      return { error: "Unable to create the application. Please try again." };
    }
  }
  const { error: profileError } = await context.supabase
    .from("profiles")
    .update({ full_name: form.fullName, phone: form.mobile })
    .eq("id", context.user.id);
  if (profileError) return { error: "Details were saved, but the mobile number could not be saved to your profile." };

  const { data: savedApplication, error: queryError } = await context.supabase
    .from("applications")
    .select("id,status")
    .eq("applicant_id", context.user.id)
    .maybeSingle();
  if (queryError || !savedApplication) return { error: "Details were saved, but the application could not be reloaded." };
  if (context.application?.status === "needs_correction") {
    for (const itemKey of changedKeys) {
      const { error: resolveError } = await context.supabase.rpc("resolve_application_correction", {
        p_application_id: savedApplication.id,
        p_item_key: itemKey,
      });
      if (resolveError) return { error: "Details were saved, but the correction could not be marked complete." };
    }
  }
  return {
    applicationId: savedApplication.id,
    status: savedApplication.status,
    masked: {
      pan: lastFour(form.pan),
      aadhaar: lastFour(form.aadhaar),
      passport: lastFour(form.passport),
      bankAccount: lastFour(form.bankAccount),
    },
  };
}

export async function saveEducation(input: unknown) {
  const idResult = z.object({ applicationId: applicationIdSchema }).safeParse(input);
  if (!idResult.success) return { error: "The application reference is invalid." };
  const context = await getApplicantContext(idResult.data.applicationId);
  if (!context.ok) return { error: context.error };
  const parsed = educationSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the education details and try again." };
  const rateLimit = await checkApplicationRateLimit(await headers(), "application-mutation", context.user.id);
  if (rateLimit) return { error: await rateLimitErrorMessage(rateLimit) };
  if (context.application?.status === "needs_correction") {
    const { data: correction, error: correctionError } = await context.supabase
      .from("application_corrections")
      .select("id")
      .eq("application_id", idResult.data.applicationId)
      .eq("item_key", "personal.education")
      .is("resolved_at", null)
      .maybeSingle();
    if (correctionError) return { error: "Unable to verify the requested education correction." };
    if (!correction) return { error: "Education details were not flagged for correction." };
  }

  const { data: current, error: readError } = await context.supabase
    .from("application_education")
    .select("id")
    .eq("application_id", idResult.data.applicationId);
  if (readError) return { error: "Unable to load saved education details." };
  for (const row of current ?? []) {
    const { error } = await context.supabase.from("application_education").delete().eq("id", row.id);
    if (error) return { error: "Unable to replace the saved education details." };
  }
  if (parsed.data.entries.length > 0) {
    const { error } = await context.supabase.from("application_education").insert(
      parsed.data.entries.map((entry) => ({
        application_id: idResult.data.applicationId,
        institution: entry.institution,
        qualification: entry.qualification,
        completion_year: entry.completionYear,
        percentage: entry.percentage,
      })),
    );
    if (error) return { error: "Unable to save the education details." };
  }
  if (context.application?.status === "needs_correction") {
    const { error } = await context.supabase.rpc("resolve_application_correction", {
      p_application_id: idResult.data.applicationId,
      p_item_key: "personal.education",
    });
    if (error) return { error: "Education was saved, but the correction could not be marked complete." };
  }
  return { success: true };
}

export async function saveSkills(input: unknown) {
  const idResult = z.object({ applicationId: applicationIdSchema }).safeParse(input);
  if (!idResult.success) return { error: "The application reference is invalid." };
  const context = await getApplicantContext(idResult.data.applicationId);
  if (!context.ok) return { error: context.error };
  const parsed = skillsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the skills and try again." };
  const rateLimit = await checkApplicationRateLimit(await headers(), "application-mutation", context.user.id);
  if (rateLimit) return { error: await rateLimitErrorMessage(rateLimit) };
  if (context.application?.status === "needs_correction") {
    const { data: correction, error } = await context.supabase
      .from("application_corrections")
      .select("id")
      .eq("application_id", idResult.data.applicationId)
      .eq("item_key", "personal.skills")
      .is("resolved_at", null)
      .maybeSingle();
    if (error) return { error: "Unable to verify the requested skills correction." };
    if (!correction) return { error: "Skills were not flagged for correction." };
  }
  const { error } = await context.supabase.rpc("replace_application_skills", {
    p_application_id: idResult.data.applicationId,
    p_skills: parsed.data.skills,
  });
  if (error) return { error: "Unable to save the skills. Please try again." };
  return { success: true };
}

function documentType(key: string): Database["public"]["Enums"]["doc_type"] {
  if (key === "photo" || key === "aadhaar" || key === "pan" || key === "passport" || key === "bank_proof") return key;
  return "education";
}

export async function saveConsentAndSubmit(input: unknown) {
  const idResult = z.object({ applicationId: applicationIdSchema }).safeParse(input);
  if (!idResult.success) return { error: "The application reference is invalid." };
  const context = await getApplicantContext(idResult.data.applicationId);
  if (!context.ok) return { error: context.error };
  const parsed = z.object({
    applicationId: applicationIdSchema,
    wholeApplication: z.literal(true),
    documentKeys: z.array(z.string().min(1)).min(1),
  }).safeParse(input);
  if (!parsed.success) return { error: "Accept the application and document consent to continue." };
  const rateLimit = await checkApplicationRateLimit(await headers(), "application-mutation", context.user.id);
  if (rateLimit) return { error: await rateLimitErrorMessage(rateLimit) };

  const { data: configuredDocuments, error: requiredError } = await context.supabase
    .from("required_documents")
    .select("key")
    .eq("required", true);
  if (requiredError) return { error: "Unable to verify required documents." };
  const { data: uploaded, error: uploadedError } = await context.supabase
    .from("application_documents")
    .select("doc_key,status")
    .eq("application_id", idResult.data.applicationId)
    .neq("status", "superseded");
  if (uploadedError) return { error: "Unable to verify uploaded documents." };
  const active = (uploaded ?? []).filter((document) => document.doc_key && document.status !== "rejected");
  const activeKeys = new Set(active.map((document) => document.doc_key));
  if ((configuredDocuments ?? []).some((document) => !activeKeys.has(document.key))) {
    return { error: "Upload every required document before submitting." };
  }
  if (context.application?.status === "needs_correction") {
    const { data: unresolved, error: correctionError } = await context.supabase
      .from("application_corrections")
      .select("id")
      .eq("application_id", idResult.data.applicationId)
      .is("resolved_at", null);
    if (correctionError) return { error: "Unable to verify corrected items." };
    if (unresolved?.length) return { error: "Fix every reviewer-flagged field or document before resubmitting." };
  }
  if (parsed.data.documentKeys.some((key) => !activeKeys.has(key))) {
    return { error: "Document consent does not match your current uploads. Refresh and review again." };
  }

  const requestHeaders = await headers();
  const forwardedIp = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = requestHeaders.get("x-real-ip")?.trim();
  const candidateIp = forwardedIp || realIp;
  const ipAddress = candidateIp && isIP(candidateIp) ? candidateIp : null;
  const consentRows = [
    ...active.map((document) => ({
      user_id: context.user.id,
      application_id: idResult.data.applicationId,
      doc_type: documentType(document.doc_key!),
      consent_text_version: "v1.0",
      consent_text: `I consent to the processing and verification of my ${document.doc_key!.replaceAll("_", " ")} document.`,
      ip_address: ipAddress,
      ip_capture_status: ipAddress ? "available" : "unavailable",
    })),
    {
      user_id: context.user.id,
      application_id: idResult.data.applicationId,
      doc_type: null,
      consent_text_version: "v1.0",
      consent_text: "I consent to the processing and verification of this application and confirm the submitted information is accurate.",
      ip_address: ipAddress,
      ip_capture_status: ipAddress ? "available" : "unavailable",
    },
  ];
  const { error: consentError } = await context.supabase.from("consents").insert(consentRows);
  if (consentError) return { error: "Unable to record consent. Please try again." };
  const { error: progressError } = await context.supabase
    .from("applications")
    .update({ progress: { personal: true, review: true } })
    .eq("id", idResult.data.applicationId);
  if (progressError) return { error: "Consent was recorded, but application progress could not be saved." };

  const target = context.application?.status === "needs_correction" ? "under_review" : "application_submitted";
  const note = target === "under_review" ? "Applicant resubmitted corrected application" : "Applicant submitted application";
  const { error: transitionError } = await context.supabase.rpc("transition_application_status", {
    app: idResult.data.applicationId,
    target,
    note,
  });
  if (transitionError) return { error: transitionError.message };
  return { success: true, target };
}

export async function revealSensitiveValues(input: unknown) {
  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user?.email) return { error: "Sign in to continue." };
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError || !profile || (profile.role !== "verification_officer" && profile.role !== "super_admin")) {
    return { error: "Only a verification officer or super administrator may reveal these values." };
  }
  const idResult = z.object({ applicationId: applicationIdSchema }).safeParse(input);
  if (!idResult.success) return { error: "The application reference is invalid." };
  const parsed = z.object({ applicationId: applicationIdSchema, password: z.string().min(1).max(256) }).safeParse(input);
  if (!parsed.success) return { error: "Enter your password again to reveal sensitive values." };
  const { error: reauthError } = await supabase.auth.signInWithPassword({
    email: authData.user.email,
    password: parsed.data.password,
  });
  if (reauthError) return { error: "Password re-authentication failed." };
  const { data: application, error: applicationError } = await supabase
    .from("applications")
    .select("applicant_id,pan_encrypted,aadhaar_encrypted,passport_encrypted,bank_account_encrypted")
    .eq("id", parsed.data.applicationId)
    .maybeSingle();
  if (applicationError || !application
    || !canRevealSensitiveValues(profile.role, authData.user.id, application.applicant_id)) {
    return { error: "Application not found or reveal is not authorized." };
  }
  const { error: auditError } = await supabase.rpc("audit_sensitive_reveal", {
    application_id: parsed.data.applicationId,
  });
  if (auditError) return { error: "The reveal could not be audited, so no values were returned." };
  try {
    return {
      values: {
        pan: application.pan_encrypted ? decryptApplicationSensitiveValue(application.pan_encrypted) : null,
        aadhaar: application.aadhaar_encrypted ? decryptApplicationSensitiveValue(application.aadhaar_encrypted) : null,
        passport: application.passport_encrypted ? decryptApplicationSensitiveValue(application.passport_encrypted) : null,
        bankAccount: application.bank_account_encrypted ? decryptApplicationSensitiveValue(application.bank_account_encrypted) : null,
      },
    };
  } catch {
    return { error: "Stored sensitive values could not be decrypted." };
  }
}
