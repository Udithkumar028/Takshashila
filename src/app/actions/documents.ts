"use server";

import { z } from "zod";

import { createAuthenticatedSupabaseClient, createSupabaseServiceClient } from "@/server/supabase";

export async function createDocumentViewUrl(input: unknown) {
  const parsed = z.object({
    applicationId: z.string().uuid(),
    documentId: z.string().uuid(),
  }).safeParse(input);
  if (!parsed.success) return { error: "Invalid document reference." };

  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return { error: "Sign in to view this document." };
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError || !profile) return { error: "Unable to verify your role." };
  const { data: application, error: applicationError } = await supabase
    .from("applications")
    .select("applicant_id")
    .eq("id", parsed.data.applicationId)
    .maybeSingle();
  if (applicationError || !application) return { error: "Application not found or access denied." };
  const isOwner = application.applicant_id === authData.user.id && profile.role === "applicant";
  const isReviewer = ["verification_officer", "admin", "super_admin"].includes(profile.role)
    && application.applicant_id !== authData.user.id;
  if (!isOwner && !isReviewer) return { error: "You cannot view documents for this application." };

  const { data: document, error: documentError } = await supabase
    .from("application_documents")
    .select("storage_path")
    .eq("id", parsed.data.documentId)
    .eq("application_id", parsed.data.applicationId)
    .maybeSingle();
  if (documentError || !document) return { error: "Document not found or access denied." };
  if (!document.storage_path.startsWith(`${application.applicant_id}/${parsed.data.applicationId}/`)) {
    return { error: "The document path does not match this application." };
  }
  const { error: auditError } = await supabase.rpc("audit_application_document_view", {
    document_id: parsed.data.documentId,
  });
  if (auditError) return { error: "Document access could not be audited." };
  const { data: signed, error: signedError } = await createSupabaseServiceClient().storage
    .from("application-docs")
    .createSignedUrl(document.storage_path, 120);
  if (signedError || !signed) return { error: "Unable to create a short-lived document view." };
  return { url: signed.signedUrl };
}
