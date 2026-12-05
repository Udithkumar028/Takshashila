import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { detectDocumentMime } from "@/lib/validators";
import { checkApplicationRateLimit } from "@/lib/auth/rate-limit";
import { createAuthenticatedSupabaseClient, createSupabaseServiceClient } from "@/server/supabase";

const routeParamsSchema = z.string().uuid();
const documentKeySchema = z.string().regex(/^[a-z][a-z0-9_]*$/);

function documentExtension(mime: string): string {
  if (mime === "application/pdf") return "pdf";
  if (mime === "image/jpeg") return "jpg";
  return "png";
}

function documentKind(key: string) {
  if (key === "photo" || key === "aadhaar" || key === "pan" || key === "passport" || key === "bank_proof") return key;
  return "education";
}

export async function POST(
  request: Request,
  context: { params: Promise<{ applicationId: string }> },
) {
  const { applicationId: rawId } = await context.params;
  const parsedId = routeParamsSchema.safeParse(rawId);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid application reference." }, { status: 400 });

  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user?.email_confirmed_at) {
    return NextResponse.json({ error: "Sign in with a verified email address." }, { status: 401 });
  }
  const [{ data: profile, error: profileError }, { data: application, error: applicationError }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", authData.user.id).maybeSingle(),
    supabase.from("applications").select("id,applicant_id,status").eq("id", parsedId.data).maybeSingle(),
  ]);
  if (profileError || applicationError) {
    return NextResponse.json({ error: "Unable to verify application access." }, { status: 500 });
  }
  if (profile?.role !== "applicant" || !application || application.applicant_id !== authData.user.id) {
    return NextResponse.json({ error: "Application not found or access denied." }, { status: 403 });
  }
  if (application.status !== "registered" && application.status !== "needs_correction") {
    return NextResponse.json({ error: "This application is no longer editable." }, { status: 409 });
  }
  const rateLimit = await checkApplicationRateLimit(request.headers, "document-upload", authData.user.id);
  if (rateLimit) return NextResponse.json(await rateLimit.json(), { status: rateLimit.status, headers: rateLimit.headers });

  const formData = await request.formData();
  const parsedKey = documentKeySchema.safeParse(formData.get("docKey"));
  const file = formData.get("file");
  if (!parsedKey.success || !(file instanceof File)) {
    return NextResponse.json({ error: "Choose a configured document and a file." }, { status: 400 });
  }
  const { data: config, error: configError } = await supabase
    .from("required_documents")
    .select("key,accepted_types,max_size_bytes")
    .eq("key", parsedKey.data)
    .maybeSingle();
  if (configError) return NextResponse.json({ error: "Unable to load document requirements." }, { status: 500 });
  if (!config) return NextResponse.json({ error: "This document type is not configured." }, { status: 400 });
  if (!file.size || file.size > Math.min(config.max_size_bytes, 5 * 1024 * 1024)) {
    return NextResponse.json({ error: "The file must be no larger than 5 MB." }, { status: 400 });
  }
  if (!config.accepted_types.includes(file.type)) {
    return NextResponse.json({ error: "This file type is not accepted for the selected document." }, { status: 415 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detectedMime = detectDocumentMime(bytes);
  if (!detectedMime || detectedMime !== file.type) {
    return NextResponse.json({ error: "The file content does not match its declared type." }, { status: 415 });
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180);
  if (!safeName) return NextResponse.json({ error: "The file name is invalid." }, { status: 400 });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const path = `${authData.user.id}/${application.id}/${config.key}/${crypto.randomUUID().toLowerCase()}.${documentExtension(detectedMime)}`;
  const serviceSupabase = createSupabaseServiceClient();
  const { error: storageError } = await serviceSupabase.storage
    .from("application-docs")
    .upload(path, bytes, { contentType: detectedMime, upsert: false });
  if (storageError) return NextResponse.json({ error: "Secure upload failed. Retry this document." }, { status: 502 });

  const { data: documentId, error: insertError } = await supabase.rpc("register_application_document", {
    p_application_id: application.id,
    p_document_key: config.key,
    p_object_path: path,
    p_upload_name: safeName,
    p_upload_type: detectedMime,
    p_upload_size: file.size,
    p_upload_sha256: sha256,
  });
  if (insertError || !documentId) {
    const { error: cleanupError } = await serviceSupabase.storage.from("application-docs").remove([path]);
    if (cleanupError) {
      return NextResponse.json(
        { error: "Document registration failed and secure cleanup needs staff attention. Please contact support." },
        { status: 500 },
      );
    }
    return NextResponse.json({ error: "Document registration failed. Retry this document." }, { status: 500 });
  }

  return NextResponse.json({
    id: documentId,
    doc_key: config.key,
    doc_type: documentKind(config.key),
    storage_path: path,
    original_name: safeName,
    content_type: detectedMime,
    byte_size: file.size,
    file_sha256: sha256,
    status: "pending",
  }, { status: 201 });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ applicationId: string }> },
) {
  const { applicationId: rawId } = await context.params;
  const parsedId = routeParamsSchema.safeParse(rawId);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid application reference." }, { status: 400 });

  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const parsedBody = z.object({ documentId: z.string().uuid() }).safeParse(await request.json());
  if (!parsedBody.success) return NextResponse.json({ error: "Invalid document reference." }, { status: 400 });

  const { data: document, error: documentError } = await supabase
    .from("application_documents")
    .select("id,application_id")
    .eq("id", parsedBody.data.documentId)
    .eq("application_id", parsedId.data)
    .maybeSingle();
  if (documentError || !document) return NextResponse.json({ error: "Document not found or access denied." }, { status: 404 });
  const rateLimit = await checkApplicationRateLimit(request.headers, "document-delete", authData.user.id);
  if (rateLimit) return NextResponse.json(await rateLimit.json(), { status: rateLimit.status, headers: rateLimit.headers });
  const { data: objectPath, error: supersedeError } = await supabase.rpc("supersede_application_document", {
    document_id: document.id,
  });
  if (supersedeError || !objectPath) {
    return NextResponse.json({ error: "Document could not be removed from this application." }, { status: 403 });
  }
  if (!objectPath.startsWith(`${authData.user.id}/${parsedId.data}/`)) {
    return NextResponse.json({ error: "The document path does not match this application; secure cleanup was refused." }, { status: 500 });
  }
  const { error: cleanupError } = await createSupabaseServiceClient()
    .storage.from("application-docs").remove([objectPath]);
  if (cleanupError) {
    return NextResponse.json({
      removed: true,
      warning: "The document is removed from the application, but its private storage object could not be cleaned up.",
    });
  }
  return NextResponse.json({ removed: true });
}
