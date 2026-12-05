import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !anonKey || !serviceRoleKey) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY before local seeding.");
  process.exit(1);
}

let endpoint;
try {
  endpoint = new URL(supabaseUrl);
} catch {
  console.error("Local seeding refused: NEXT_PUBLIC_SUPABASE_URL is invalid.");
  process.exit(1);
}
if (!["localhost", "127.0.0.1", "::1"].includes(endpoint.hostname) || endpoint.port !== "54321") {
  console.error("Local seeding refused: Supabase must be the local API on port 54321.");
  process.exit(1);
}

const root = fileURLToPath(new URL("../", import.meta.url));
const credentialsPath = join(root, ".seed-local-credentials.json");
const accountDefinitions = [
  { key: "superAdmin", email: "local-super-admin@example.test", fullName: "Local Fake Super Admin", role: "super_admin" },
  { key: "admin", email: "local-admin@example.test", fullName: "Local Fake Admin", role: "admin" },
  { key: "verifier", email: "local-verifier@example.test", fullName: "Local Fake Verifier", role: "verification_officer" },
  { key: "draft", email: "local-draft@example.test", fullName: "Local Draft Applicant", role: "applicant", status: "registered" },
  { key: "submitted", email: "local-submitted@example.test", fullName: "Local Submitted Applicant", role: "applicant", status: "application_submitted" },
  { key: "correction", email: "local-correction@example.test", fullName: "Local Correction Applicant", role: "applicant", status: "needs_correction" },
  { key: "manuallyVerified", email: "local-verified@example.test", fullName: "Local Verified Applicant", role: "applicant", status: "manually_verified" },
  { key: "enrolled", email: "local-enrolled@example.test", fullName: "Local Enrolled Applicant", role: "applicant", status: "enrolled" },
];

let credentials;
try {
  credentials = JSON.parse(await readFile(credentialsPath, "utf8"));
  if (accountDefinitions.some((account) => typeof credentials[account.key] !== "string" || credentials[account.key].length < 20)) {
    throw new Error("invalid credential file");
  }
} catch (error) {
  if (error && typeof error === "object" && "code" in error && error.code !== "ENOENT") {
    console.error("The local seed credential file could not be read or is invalid.");
    process.exit(1);
  }
  credentials = Object.fromEntries(accountDefinitions.map((account) => [
    account.key,
    randomBytes(32).toString("base64url"),
  ]));
  try {
    await writeFile(credentialsPath, `${JSON.stringify(credentials, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  } catch {
    console.error("Could not create the ignored local seed credential file; no account was changed.");
    process.exit(1);
  }
}

const service = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function requireResult(operation, result) {
  if (result.error) {
    console.error(`${operation} failed${result.error.code ? ` (${result.error.code})` : ""}.`);
    process.exit(1);
  }
  return result.data;
}

async function ensureUser(account) {
  const { data: page, error: listError } = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const users = requireResult("Inspect local users", { data: page, error: listError });
  const existing = users.users.find((user) => user.email === account.email);
  const result = existing
    ? await service.auth.admin.updateUserById(existing.id, {
      password: credentials[account.key],
      email_confirm: true,
      user_metadata: { full_name: account.fullName },
    })
    : await service.auth.admin.createUser({
      email: account.email,
      password: credentials[account.key],
      email_confirm: true,
      user_metadata: { full_name: account.fullName },
    });
  const user = requireResult("Create local account", result).user;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const { error, count } = await service.from("profiles")
      .update({ full_name: account.fullName, role: account.role }, { count: "exact" })
      .eq("id", user.id);
    if (!error && count === 1) return user;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  console.error("Could not initialize a local account profile.");
  process.exit(1);
}

async function signedInClient(account) {
  const client = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({
    email: account.email,
    password: credentials[account.key],
  });
  if (error) {
    console.error("Could not authenticate a local seed account.");
    process.exit(1);
  }
  return client;
}

async function transition(client, applicationId, target, note) {
  const { error } = await client.rpc("transition_application_status", {
    app: applicationId,
    target,
    note,
  });
  if (error) {
    console.error(`Local status transition to ${target} failed${error.code ? ` (${error.code})` : ""}.`);
    process.exit(1);
  }
}

const requiredDocuments = [
  { key: "photo", label: "Passport-size photo", types: ["image/jpeg", "image/png"], required: true, order: 1 },
  { key: "aadhaar", label: "Aadhaar card", types: ["application/pdf", "image/jpeg", "image/png"], required: true, order: 2 },
  { key: "pan", label: "PAN card", types: ["application/pdf", "image/jpeg", "image/png"], required: true, order: 3 },
  { key: "passport", label: "Passport", types: ["application/pdf", "image/jpeg", "image/png"], required: false, order: 4 },
  { key: "bank_proof", label: "Bank proof", types: ["application/pdf", "image/jpeg", "image/png"], required: true, order: 5 },
  { key: "tenth_certificate", label: "10th certificate", types: ["application/pdf", "image/jpeg", "image/png"], required: true, order: 6 },
  { key: "twelfth_certificate", label: "12th certificate", types: ["application/pdf", "image/jpeg", "image/png"], required: true, order: 7 },
  { key: "graduation_certificate", label: "Graduation certificate", types: ["application/pdf", "image/jpeg", "image/png"], required: false, order: 8 },
  { key: "resume", label: "Resume", types: ["application/pdf"], required: false, order: 9 },
];

requireResult("Seed required documents", await service.from("required_documents").upsert(
  requiredDocuments.map((item) => ({
    key: item.key,
    label: item.label,
    accepted_types: item.types,
    max_size_bytes: 5 * 1024 * 1024,
    required: item.required,
    sort_order: item.order,
  })),
  { onConflict: "key" },
));
requireResult("Seed verification checklist sets", await service.from("verification_set_labels").upsert(
  ["Set 1", "Set 2", "Set 3"].map((label, index) => ({ label, sort_order: index + 1 })),
  { onConflict: "label" },
));
requireResult("Seed local batches", await service.from("batches").upsert([
  { name: "Batch 1", sequence: 1, capacity: 30, status: "forming" },
  { name: "Batch 2", sequence: 2, capacity: 30, status: "forming" },
], { onConflict: "sequence" }));

const accounts = new Map();
for (const definition of accountDefinitions) {
  accounts.set(definition.key, await ensureUser(definition));
}

const requiredKeys = requiredDocuments.filter((item) => item.required);
const fakePdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const fakePhoto = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/AAAAAElFTkSuQmCC", "base64");
const staff = accountDefinitions.find((account) => account.key === "verifier");
const admin = accountDefinitions.find((account) => account.key === "admin");
const verifierUser = accounts.get("verifier");
const verifierClient = await signedInClient(staff);
const adminClient = await signedInClient(admin);

function documentType(key) {
  if (["photo", "aadhaar", "pan", "passport", "bank_proof"].includes(key)) return key;
  return "education";
}

async function prepareSubmission(application, account) {
  const { data: existingDocuments, error: documentsError } = await service.from("application_documents")
    .select("doc_key").eq("application_id", application.id).neq("status", "superseded");
  const existingKeys = new Set(requireResult("Read local applicant documents", { data: existingDocuments, error: documentsError })
    .map((item) => item.doc_key));

  for (const document of requiredKeys) {
    if (existingKeys.has(document.key)) continue;
    const isPhoto = document.key === "photo";
    const mimeType = isPhoto ? "image/png" : "application/pdf";
    const bytes = isPhoto ? fakePhoto : fakePdf;
    const suffix = isPhoto ? "png" : "pdf";
    const storagePath = `${account.id}/${application.id}/${document.key}/${randomUUID()}.${suffix}`;
    const upload = await service.storage.from("application-docs").upload(storagePath, bytes, {
      contentType: mimeType,
      upsert: false,
    });
    requireResult("Upload fake local document", upload);
    const row = {
      application_id: application.id,
      doc_key: document.key,
      doc_type: documentType(document.key),
      storage_path: storagePath,
      original_name: `fake-${document.key}.${suffix}`,
      content_type: mimeType,
      byte_size: bytes.length,
      file_sha256: createHash("sha256").update(bytes).digest("hex"),
    };
    requireResult("Register fake local document", await service.from("application_documents").insert(row));
  }

  const { data: existingConsents, error: consentReadError } = await service.from("consents")
    .select("doc_type,consent_text").eq("application_id", application.id);
  const savedConsents = requireResult("Read local consent records", { data: existingConsents, error: consentReadError });
  const consentRows = requiredKeys.map((document) => ({
    user_id: account.id,
    application_id: application.id,
    doc_type: documentType(document.key),
    consent_text_version: "v1.0",
    consent_text: `I consent to the processing and verification of my ${document.key.replaceAll("_", " ")} document.`,
    ip_address: null,
    ip_capture_status: "unavailable",
  })).concat([{
    user_id: account.id,
    application_id: application.id,
    doc_type: null,
    consent_text_version: "v1.0",
    consent_text: "I consent to the processing and verification of this application and confirm the submitted information is accurate.",
    ip_address: null,
    ip_capture_status: "unavailable",
  }]).filter((item) => !savedConsents.some((saved) => saved.consent_text === item.consent_text));
  if (consentRows.length) requireResult("Record local consent", await service.from("consents").insert(consentRows));

  requireResult("Mark fake local application ready", await service.from("applications")
    .update({ progress: { personal: true, review: true } }).eq("id", application.id));
}

async function prepareApprovedReview(application, verifierId, verifierClient) {
  const checklistKeys = [
    "required_documents_present", "files_readable", "images_unobstructed", "passport_expiry_checked", "no_duplicate_documents",
    "identity_name_matches", "identity_dob_matches", "identity_numbers_match",
    "cross_document_names", "cross_document_dob", "cross_document_photo", "format_hints_reviewed",
    "education_institutions", "education_years_percentages", "education_gaps",
    "duplicate_id_signal_reviewed", "duplicate_bank_signal_reviewed", "duplicate_contact_signal_reviewed", "duplicate_file_signal_reviewed",
    "bank_holder_matches", "bank_ifsc_matches", "decision_review_complete",
  ];
  const checklist = Object.fromEntries(checklistKeys.map((key) => [key, true]));
  const checklistResults = Object.fromEntries(checklistKeys.map((key) => [key, "pass"]));
  const { data: existing, error: readError } = await service.from("verification_reviews")
    .select("id").eq("application_id", application.id).eq("decision", "approved").maybeSingle();
  requireResult("Read local approval checklist", { data: existing, error: readError });
  if (existing) return;
  requireResult("Save local approval checklist", await verifierClient.from("verification_reviews").insert({
    application_id: application.id,
    reviewer_id: verifierId,
    checklist,
    checklist_results: checklistResults,
    checklist_reasons: {},
    correction_items: [],
    decision: "approved",
    is_draft: false,
    notes: "Fake local seed checklist.",
  }));
}

for (const definition of accountDefinitions.filter((item) => item.status)) {
  const user = accounts.get(definition.key);
  const { data: existing, error: applicationError } = await service.from("applications")
    .select("id,status").eq("applicant_id", user.id).maybeSingle();
  let application = requireResult("Read local seed application", { data: existing, error: applicationError });
  if (definition.status === "enrolled" && application?.status === "enrolled") {
    requireResult("Restore seeded member role", await service.from("profiles")
      .update({ role: "student" }).eq("id", user.id));
    continue;
  }
  if (!application) {
    const inserted = await service.from("applications").insert({
      applicant_id: user.id,
      full_name: definition.fullName,
      dob: "2000-01-01",
      gender: "prefer_not_to_say",
      address: { line1: "100 Fake Seed Street", city: "Example City", state: "Example State", postal_code: "12345" },
    }).select("id,status").single();
    application = requireResult("Create local seed application", inserted);
  }

  if (definition.status === "registered") continue;
  if (application.status !== "registered" && application.status !== definition.status) {
    console.error(`Local seed account ${definition.email} is already in a different application state.`);
    process.exit(1);
  }
  const applicantClient = await signedInClient(definition);
  if (application.status === "registered") await prepareSubmission(application, user);
  if (application.status === "registered") {
    await transition(applicantClient, application.id, "application_submitted", "Fake local application submission.");
    application = { ...application, status: "application_submitted" };
  }

  if (definition.status === "needs_correction" && application.status === "application_submitted") {
    await transition(verifierClient, application.id, "under_review", "Fake local review started.");
    requireResult("Add fake local correction", await verifierClient.from("application_corrections").insert({
      application_id: application.id,
      item_key: "personal.skills",
      applicant_comment: "Add a few relevant skills.",
      reviewer_id: verifierUser.id,
    }));
    await transition(verifierClient, application.id, "needs_correction", "Fake local correction requested.");
    application = { ...application, status: "needs_correction" };
  }

  if (["manually_verified", "enrolled"].includes(definition.status) && application.status === "application_submitted") {
    await transition(verifierClient, application.id, "under_review", "Fake local verification started.");
    await prepareApprovedReview(application, verifierUser.id, verifierClient);
    await transition(verifierClient, application.id, "waiting", "Fake local checklist approved.");
    await transition(verifierClient, application.id, "manually_verified", "Fake local manual verification completed.");
    application = { ...application, status: "manually_verified" };
  }

  if (definition.status === "enrolled" && application.status === "manually_verified") {
    const { error } = await adminClient.rpc("admin_enroll_application", {
      p_application_id: application.id,
      p_member_role: "student",
    });
    if (error) {
      console.error(`Local seed enrollment failed${error.code ? ` (${error.code})` : ""}.`);
      process.exit(1);
    }
  }
}

console.log("Seeded fake local accounts and workflow applications. Passwords are stored in .seed-local-credentials.json.");
