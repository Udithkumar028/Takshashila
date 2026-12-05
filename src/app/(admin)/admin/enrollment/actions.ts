"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { canAdministerEnrollment } from "@/lib/authorization";
import { buildIdCardPdf } from "@/server/id-card-pdf";
import { signIdCardQrTokenWithServerKey } from "@/server/id-card-token";
import { createAuthenticatedSupabaseClient, createSupabaseServiceClient } from "@/server/supabase";

const applicationIdSchema = z.string().uuid();
const enrollmentRoleSchema = z.enum(["student", "intern", "contract_member", "staff", "consultant"]);

type EnrollmentContext = {
  ok: true;
  supabase: Awaited<ReturnType<typeof createAuthenticatedSupabaseClient>>;
  actorId: string;
  role: string;
};

async function authenticateEnrollmentAdmin(): Promise<
  EnrollmentContext | { ok: false; error: string }
> {
  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return { ok: false, error: "Sign in to continue." };
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError || !profile) return { ok: false, error: "Unable to verify your role." };
  if (profile.role !== "admin" && profile.role !== "super_admin") {
    return { ok: false, error: "An administrator role is required." };
  }
  return { ok: true, supabase, actorId: authData.user.id, role: profile.role };
}

async function authorizeEnrollmentApplication(
  context: EnrollmentContext,
  applicationId: string,
) {
  const { data: application, error } = await context.supabase
    .from("applications")
    .select("id,applicant_id,status")
    .eq("id", applicationId)
    .maybeSingle();
  if (error || !application) return { ok: false as const, error: "Application not found or access denied." };
  if (!canAdministerEnrollment(context.role, context.actorId, application.applicant_id)) {
    return { ok: false as const, error: "You cannot administer your own application." };
  }
  return { ok: true as const, application };
}

function applicationIdFromForm(formData: FormData) {
  return applicationIdSchema.safeParse(formData.get("applicationId"));
}

function finishAction(message: string): never {
  revalidatePath("/admin/enrollment");
  redirect(`/admin/enrollment?message=${encodeURIComponent(message)}`);
}

function failAction(message: string): never {
  redirect(`/admin/enrollment?error=${encodeURIComponent(message)}`);
}

async function photoForApplication(
  supabase: EnrollmentContext["supabase"],
  applicationId: string,
) {
  const { data: photo, error: photoError } = await supabase
    .from("application_documents")
    .select("storage_path,content_type")
    .eq("application_id", applicationId)
    .eq("doc_key", "photo")
    .neq("status", "rejected")
    .neq("status", "superseded")
    .order("uploaded_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (photoError || !photo || !photo.content_type) {
    return { ok: false as const, error: "A valid uploaded applicant photo is required to generate the ID card." };
  }
  const { data: file, error: downloadError } = await createSupabaseServiceClient()
    .storage.from("application-docs").download(photo.storage_path);
  if (downloadError || !file) {
    return { ok: false as const, error: "The private applicant photo could not be loaded." };
  }
  return {
    ok: true as const,
    photo: new Uint8Array(await file.arrayBuffer()),
    contentType: photo.content_type,
  };
}

async function loadCardDetails(
  context: EnrollmentContext,
  applicationId: string,
) {
  const { data: application, error: applicationError } = await context.supabase
    .from("applications")
    .select("id,applicant_id,status,full_name,emergency_contact_name,emergency_contact_phone")
    .eq("id", applicationId)
    .maybeSingle();
  if (applicationError || !application) return { ok: false as const, error: "Application details could not be loaded." };
  const { data: enrollment, error: enrollmentError } = await context.supabase
    .from("enrollments")
    .select("id,member_id")
    .eq("application_id", applicationId)
    .maybeSingle();
  if (enrollmentError || !enrollment) return { ok: false as const, error: "Enrollment details could not be loaded." };
  const photo = await photoForApplication(context.supabase, applicationId);
  if (!photo.ok) return photo;
  return { ok: true as const, application, enrollment, photo };
}

async function loadBatchName(
  supabase: EnrollmentContext["supabase"],
  memberId: string,
): Promise<string | null> {
  const { data: memberBatch, error: membershipError } = await supabase
    .from("batch_members")
    .select("batch_id")
    .eq("member_id", memberId)
    .maybeSingle();
  if (membershipError) throw new Error("Unable to load the member's batch.");
  if (!memberBatch) return null;
  const { data: batch, error: batchError } = await supabase
    .from("batches")
    .select("name")
    .eq("id", memberBatch.batch_id)
    .maybeSingle();
  if (batchError || !batch) throw new Error("Unable to load the assigned batch.");
  return batch.name;
}

async function uploadPdf(
  memberId: string,
  applicationId: string,
  cardId: string,
  pdf: Uint8Array,
) {
  const path = `${memberId}/${applicationId}/${cardId}/${randomUUID()}.pdf`;
  const { error } = await createSupabaseServiceClient()
    .storage.from("id-cards")
    .upload(path, pdf, { contentType: "application/pdf", upsert: false });
  if (error) return { ok: false as const, error: "The private ID card PDF could not be uploaded." };
  return { ok: true as const, path };
}

async function removeUploadedPdf(path: string) {
  const { error } = await createSupabaseServiceClient().storage.from("id-cards").remove([path]);
  return error;
}

async function createApplicationIdCard(
  context: EnrollmentContext,
  applicationId: string,
  reissue: boolean,
) {
  const details = await loadCardDetails(context, applicationId);
  if (!details.ok) failAction(details.error);
  let previousPdfPath: string | null = null;
  if (reissue) {
    const { data: previousCard, error: previousCardError } = await context.supabase
      .from("id_cards")
      .select("pdf_path")
      .eq("member_id", details.enrollment.member_id)
      .eq("status", "active")
      .maybeSingle();
    if (previousCardError || !previousCard) {
      failAction("Unable to load the active ID card before reissue.");
    }
    previousPdfPath = previousCard.pdf_path;
  }
  let batchName: string | null;
  try {
    batchName = await loadBatchName(context.supabase, details.enrollment.member_id);
  } catch {
    failAction("Unable to load the member's current batch.");
  }
  const { data: idNumber, error: numberError } = await context.supabase.rpc("generate_id_number");
  if (numberError || !idNumber) failAction("Unable to generate a member ID number.");

  const cardId = randomUUID();
  const qrToken = randomUUID();
  const signedQrToken = signIdCardQrTokenWithServerKey({
    version: 1,
    cardId,
    nonce: qrToken,
    issuedAt: Math.floor(Date.now() / 1000),
  });

  let pdf: Uint8Array;
  try {
    pdf = await buildIdCardPdf({
      fullName: details.application.full_name,
      idNumber,
      batchName,
      emergencyContactName: details.application.emergency_contact_name ?? "Not provided",
      emergencyContactPhone: details.application.emergency_contact_phone ?? "Not provided",
      photo: details.photo.photo,
      photoContentType: details.photo.contentType,
      signedQrToken,
    });
  } catch {
    failAction("The ID card PDF could not be generated. Check that the member name and photo can be rendered.");
  }

  const upload = await uploadPdf(details.enrollment.member_id, applicationId, cardId, pdf);
  if (!upload.ok) failAction(upload.error);
  const { data: issuedCardId, error: issueError } = await context.supabase.rpc("admin_issue_application_id", {
    p_application_id: applicationId,
    p_card_id: cardId,
    p_id_number: idNumber,
    p_qr_token: qrToken,
    p_pdf_path: upload.path,
    p_reissue: reissue,
  });
  if (issueError || !issuedCardId) {
    const cleanupError = await removeUploadedPdf(upload.path);
    if (cleanupError) {
      failAction("ID issuance failed and its private PDF needs cleanup. Contact support before retrying.");
    }
    failAction("The database refused ID card issuance. No ID card was issued.");
  }
  if (previousPdfPath) {
    const cleanupError = await removeUploadedPdf(previousPdfPath);
    if (cleanupError) {
      failAction("Replacement ID card was issued, but the previous private PDF could not be removed. Contact support.");
    }
  }
}

export async function passManualVerificationFromEnrollment(formData: FormData) {
  const actor = await authenticateEnrollmentAdmin();
  if (!actor.ok) failAction(actor.error);
  const id = applicationIdFromForm(formData);
  if (!id.success) failAction("The application reference is invalid.");
  const context = await authorizeEnrollmentApplication(actor, id.data);
  if (!context.ok) failAction(context.error);
  if (context.application.status !== "waiting") failAction("Only approved applications can be manually verified.");
  const { error } = await actor.supabase.rpc("transition_application_status", {
    app: context.application.id,
    target: "manually_verified",
    note: "Manual verification checklist passed",
  });
  if (error) failAction(error.message);
  finishAction("Manual verification is complete.");
}

export async function enrollApplication(formData: FormData) {
  const actor = await authenticateEnrollmentAdmin();
  if (!actor.ok) failAction(actor.error);
  const id = applicationIdFromForm(formData);
  if (!id.success) failAction("The application reference is invalid.");
  const context = await authorizeEnrollmentApplication(actor, id.data);
  if (!context.ok) failAction(context.error);
  const parsedRole = enrollmentRoleSchema.safeParse(formData.get("memberRole"));
  if (!parsedRole.success) failAction("Choose a valid member role.");
  if (context.application.status !== "manually_verified") failAction("Only manually verified applications can be enrolled.");
  const { error } = await actor.supabase.rpc("admin_enroll_application", {
    p_application_id: context.application.id,
    p_member_role: parsedRole.data,
  });
  if (error) failAction(error.message);
  finishAction("Applicant enrolled and member role assigned.");
}

export async function recordPhysicalVerification(formData: FormData) {
  const actor = await authenticateEnrollmentAdmin();
  if (!actor.ok) failAction(actor.error);
  const id = applicationIdFromForm(formData);
  if (!id.success) failAction("The application reference is invalid.");
  const context = await authorizeEnrollmentApplication(actor, id.data);
  if (!context.ok) failAction(context.error);
  const selectedSets = z.array(z.string().trim().min(1)).length(3).safeParse(formData.getAll("set"));
  if (!selectedSets.success || new Set(selectedSets.data).size !== 3) {
    failAction("Confirm each of the three configured physical verification sets.");
  }
  if (context.application.status !== "enrolled") failAction("Only enrolled applicants can receive physical verification.");
  const { data: configuredSets, error: setsError } = await actor.supabase
    .from("verification_set_labels").select("label").order("sort_order");
  if (setsError) failAction("Unable to load the configured physical verification sets.");
  const configuredLabels = (configuredSets ?? []).map((item) => item.label);
  if (configuredLabels.length !== 3 || configuredLabels.some((label) => !selectedSets.data.includes(label))) {
    failAction("The selected physical verification sets do not match the current configuration.");
  }
  const checklist = Object.fromEntries(configuredLabels.map((label) => [label, true]));
  const { error } = await actor.supabase.rpc("admin_record_physical_verification", {
    p_application_id: context.application.id,
    p_sets_checklist: checklist,
  });
  if (error) failAction(error.message);
  finishAction("Physical verification is complete.");
}

export async function generateApplicationId(formData: FormData) {
  const actor = await authenticateEnrollmentAdmin();
  if (!actor.ok) failAction(actor.error);
  const id = applicationIdFromForm(formData);
  if (!id.success) failAction("The application reference is invalid.");
  const context = await authorizeEnrollmentApplication(actor, id.data);
  if (!context.ok) failAction(context.error);
  if (context.application.status !== "physically_verified") failAction("Physical verification must be complete before ID generation.");
  await createApplicationIdCard(actor, context.application.id, false);
  finishAction("Member ID and private PDF generated.");
}

export async function reissueApplicationId(formData: FormData) {
  const actor = await authenticateEnrollmentAdmin();
  if (!actor.ok) failAction(actor.error);
  const id = applicationIdFromForm(formData);
  if (!id.success) failAction("The application reference is invalid.");
  const context = await authorizeEnrollmentApplication(actor, id.data);
  if (!context.ok) failAction(context.error);
  if (context.application.status !== "id_generated" && context.application.status !== "active_in_batch") {
    failAction("An issued ID card is required before reissue.");
  }
  await createApplicationIdCard(actor, context.application.id, true);
  finishAction("A replacement member ID and private PDF were issued.");
}

export async function assignApplicationBatch(formData: FormData) {
  const actor = await authenticateEnrollmentAdmin();
  if (!actor.ok) failAction(actor.error);
  const id = applicationIdFromForm(formData);
  if (!id.success) failAction("The application reference is invalid.");
  const context = await authorizeEnrollmentApplication(actor, id.data);
  if (!context.ok) failAction(context.error);
  const batchId = z.string().uuid().safeParse(formData.get("batchId"));
  if (!batchId.success) failAction("Choose a valid batch.");
  const overrideReason = z.string().trim().max(500).safeParse(formData.get("overrideReason") ?? "");
  if (!overrideReason.success) failAction("The capacity override reason must be 500 characters or fewer.");
  if (context.application.status !== "id_generated") failAction("Generate the member ID before assigning a batch.");

  const details = await loadCardDetails(actor, context.application.id);
  if (!details.ok) failAction(details.error);
  const { data: card, error: cardError } = await actor.supabase
    .from("id_cards")
    .select("id,id_number,qr_token,issued_at,pdf_path")
    .eq("member_id", details.enrollment.member_id)
    .eq("status", "active")
    .maybeSingle();
  if (cardError || !card) failAction("An active ID card is required before batch assignment.");
  const { data: batch, error: batchError } = await actor.supabase
    .from("batches")
    .select("name")
    .eq("id", batchId.data)
    .maybeSingle();
  if (batchError || !batch) failAction("The selected batch could not be loaded.");
  const signedQrToken = signIdCardQrTokenWithServerKey({
    version: 1,
    cardId: card.id,
    nonce: card.qr_token,
    issuedAt: Math.floor(new Date(card.issued_at).getTime() / 1000),
  });

  let pdf: Uint8Array;
  try {
    pdf = await buildIdCardPdf({
      fullName: details.application.full_name,
      idNumber: card.id_number,
      batchName: batch.name,
      emergencyContactName: details.application.emergency_contact_name ?? "Not provided",
      emergencyContactPhone: details.application.emergency_contact_phone ?? "Not provided",
      photo: details.photo.photo,
      photoContentType: details.photo.contentType,
      signedQrToken,
    });
  } catch {
    failAction("The ID card PDF could not be updated for the selected batch.");
  }
  const upload = await uploadPdf(details.enrollment.member_id, context.application.id, card.id, pdf);
  if (!upload.ok) failAction(upload.error);
  const { error } = await actor.supabase.rpc("admin_assign_application_batch_with_pdf", {
    p_application_id: context.application.id,
    p_batch_id: batchId.data,
    p_pdf_path: upload.path,
    p_override_reason: overrideReason.data,
  });
  if (error) {
    const cleanupError = await removeUploadedPdf(upload.path);
    if (cleanupError) failAction("Batch assignment failed and its private PDF needs cleanup. Contact support.");
    failAction(error.message);
  }
  if (card.pdf_path) {
    const cleanupError = await removeUploadedPdf(card.pdf_path);
    if (cleanupError) {
      finishAction("Batch assigned and the new ID PDF is ready; the previous private PDF needs cleanup.");
    }
  }
  revalidatePath("/member");
  finishAction("Applicant assigned to the selected batch and the ID PDF updated.");
}
