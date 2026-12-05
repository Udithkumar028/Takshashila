import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

import { verificationSteps } from "../../src/lib/verification-checklist";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const basePassword = process.env.E2E_APPLICANT_PASSWORD!;
const applicantBPassword = process.env.TEST_APPLICANT_B_PASSWORD!;
const officerPassword = process.env.TEST_VERIFICATION_OFFICER_PASSWORD!;
const adminPassword = process.env.TEST_ADMIN_PASSWORD!;

const adminClient = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/AAAAAElFTkSuQmCC",
  "base64",
);
const fakePdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
}

async function uploadDocument(page: Page, label: string, file: {
  name: string;
  mimeType: string;
  buffer: Buffer;
}) {
  await page.getByLabel(`Choose ${label}`).setInputFiles(file);
  await expect(page.locator("article").filter({ hasText: label }).getByText("awaiting verification")).toBeVisible();
}

test("completes UC1 and UC2 including guard failures, ID PDF and member dashboard", async ({ browser }) => {
  const applicantPage = await browser.newPage();
  const applicantEmail = `e2e-${Date.now()}@example.test`;
  const applicantName = "E2E Fake Applicant";

  await applicantPage.goto("/signup");
  await applicantPage.getByLabel("Full name").fill(applicantName);
  await applicantPage.getByLabel("Email").fill(applicantEmail);
  await applicantPage.getByLabel("Password").fill(basePassword);
  await applicantPage.getByRole("button", { name: "Create account" }).click();
  await expect(applicantPage).toHaveURL(/\/auth\/verify$/);
  const createdUsers = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const createdApplicant = createdUsers.data.users.find((user) => user.email === applicantEmail);
  expect(createdApplicant).toBeTruthy();
  const confirmEmail = await adminClient.auth.admin.updateUserById(createdApplicant!.id, { email_confirm: true });
  expect(confirmEmail.error).toBeNull();
  await signIn(applicantPage, applicantEmail, basePassword);
  await applicantPage.getByRole("link", { name: "Begin personal details" }).click();

  await applicantPage.getByLabel("Full name").fill(applicantName);
  await applicantPage.getByLabel("Date of birth").fill("2000-02-03");
  await applicantPage.getByLabel("Gender").selectOption("female");
  await applicantPage.getByLabel("Mobile number").fill("5550101234");
  await applicantPage.getByLabel("Address line 1").fill("100 Example Street");
  await applicantPage.getByLabel("Address line 2").fill("Unit 2");
  await applicantPage.getByLabel("City").fill("Example City");
  await applicantPage.getByLabel("State").fill("Example State");
  await applicantPage.getByLabel("Postal code").fill("12345");
  await applicantPage.getByLabel("Emergency contact name").fill("E2E Emergency Contact");
  await applicantPage.getByLabel("Emergency contact mobile").fill("5550105678");
  await applicantPage.getByText("Identity and bank numbers (encrypted)").click();
  await applicantPage.getByLabel("PAN").fill("INVALID");
  await applicantPage.getByRole("button", { name: "Save and continue" }).click();
  await expect(applicantPage.getByRole("alert").filter({ hasText: "Enter a valid PAN number." })).toBeVisible();
  await applicantPage.getByLabel("PAN").fill("ABCDE1234F");
  await applicantPage.getByLabel("Aadhaar").fill("234567890124");
  await applicantPage.getByLabel("Passport number").fill("A1234567");
  await applicantPage.getByRole("button", { name: "Save and continue" }).click();
  await expect(applicantPage.getByRole("heading", { name: "All documents" })).toBeVisible();

  await applicantPage.getByRole("button", { name: "Personal", exact: true }).click();
  await applicantPage.getByLabel("Institution").fill("Example University");
  await applicantPage.getByLabel("Qualification").fill("Bachelor of Science");
  await applicantPage.getByLabel("Completion year").fill("2022");
  await applicantPage.getByLabel("Percentage").fill("82.5");
  await applicantPage.getByRole("button", { name: "Save education" }).click();
  await applicantPage.getByLabel("Skills").fill("TypeScript, Customer Support, Data Analysis");
  await applicantPage.getByRole("button", { name: "Save skills" }).click();
  await applicantPage.getByRole("button", { name: "Documents", exact: true }).click();

  const application = await adminClient
    .from("applications")
    .select("id")
    .eq("applicant_id", (await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })).data.users.find((user) => user.email === applicantEmail)!.id)
    .single();
  expect(application.error).toBeNull();
  const applicationId = application.data!.id;
  const skillRows = await adminClient.from("application_skills").select("skill").eq("application_id", applicationId).order("skill");
  expect(skillRows.error).toBeNull();
  expect(skillRows.data?.map((row) => row.skill)).toEqual(["Customer Support", "Data Analysis", "TypeScript"]);

  let failPhotoOnce = true;
  await applicantPage.route("**/api/applications/*/documents", async (route) => {
    if (route.request().method() === "POST" && failPhotoOnce) {
      failPhotoOnce = false;
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ error: "Injected retryable test failure" }),
      });
      return;
    }
    await route.continue();
  });
  const photoRow = applicantPage.locator("article").filter({ hasText: "Passport-size photo" });
  await applicantPage.getByLabel("Choose Passport-size photo").setInputFiles({
    name: "fake-photo.png",
    mimeType: "image/png",
    buffer: onePixelPng,
  });
  await expect(photoRow.getByRole("alert")).toContainText("Injected retryable test failure");
  await photoRow.getByRole("button", { name: "Retry" }).click();
  await expect(photoRow.getByText("awaiting verification")).toBeVisible();

  for (const [label, name] of [
    ["Aadhaar card", "aadhaar.pdf"],
    ["PAN card", "pan.pdf"],
    ["Passport", "passport.pdf"],
    ["Bank proof", "bank.pdf"],
    ["10th certificate", "tenth.pdf"],
    ["12th certificate", "twelfth.pdf"],
    ["Graduation certificate", "graduation.pdf"],
    ["Resume", "resume.pdf"],
  ] as const) {
    await uploadDocument(applicantPage, label, { name, mimeType: "application/pdf", buffer: fakePdf });
  }
  const uploadStatuses = await applicantPage.evaluate(async (id: string) => {
    const statuses: number[] = [];
    for (let index = 0; index < 4; index += 1) {
      const response = await fetch(`/api/applications/${id}/documents`, {
        method: "POST",
        body: new FormData(),
      });
      statuses.push(response.status);
    }
    return statuses;
  }, applicationId);
  expect(uploadStatuses).toEqual([400, 400, 400, 429]);
  await applicantPage.getByRole("button", { name: "Continue to review" }).click();
  const consentBoxes = applicantPage.getByRole("checkbox");
  for (let index = 0; index < await consentBoxes.count(); index += 1) {
    await consentBoxes.nth(index).check();
  }
  await applicantPage.getByRole("button", { name: "Submit application" }).click();
  await expect(applicantPage.getByRole("heading", { name: "Application submitted" })).toBeVisible();

  const applicationRow = await adminClient
    .from("applications")
    .select("id,status")
    .eq("id", applicationId)
    .single();
  expect(applicationRow.data?.status).toBe("application_submitted");
  const photoDocument = await adminClient
    .from("application_documents")
    .select("storage_path")
    .eq("application_id", applicationId)
    .eq("doc_key", "photo")
    .neq("status", "superseded")
    .single();
  expect(photoDocument.error).toBeNull();

  const applicantSession = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const applicantSignIn = await applicantSession.auth.signInWithPassword({ email: applicantEmail, password: basePassword });
  expect(applicantSignIn.error).toBeNull();
  const illegalTransition = await applicantSession.rpc("transition_application_status", {
    app: applicationId,
    target: "waiting",
    note: "fake E2E illegal transition",
  });
  expect(illegalTransition.error).not.toBeNull();

  const applicantB = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const applicantBSignIn = await applicantB.auth.signInWithPassword({
    email: "applicant-b@example.test",
    password: applicantBPassword,
  });
  expect(applicantBSignIn.error).toBeNull();
  const otherApplicantFile = await applicantB.storage
    .from("application-docs")
    .download(photoDocument.data!.storage_path);
  expect(otherApplicantFile.error).not.toBeNull();

  const adminPage = await browser.newPage();
  await signIn(adminPage, "admin@example.test", adminPassword);
  await adminPage.goto(`/admin/verification/${applicationId}`);
  await adminPage.getByLabel("Re-authenticate to reveal").fill(adminPassword);
  await adminPage.getByRole("button", { name: "Reveal for 30 seconds" }).click();
  await expect(adminPage.getByRole("alert").filter({ hasText: "Only a verification officer or super administrator" })).toBeVisible();

  const officerPage = await browser.newPage();
  await signIn(officerPage, "verification-officer@example.test", officerPassword);
  await officerPage.goto(`/admin/verification/${applicationId}`);
  await officerPage.getByRole("button", { name: "5. Education", exact: true }).click();
  await expect(officerPage.getByText("Customer Support")).toBeVisible();
  await expect(officerPage.getByText("Data Analysis")).toBeVisible();
  await officerPage.getByRole("button", { name: "Pick up application" }).click();
  await expect(officerPage.getByText("Application picked up for review.")).toBeVisible();
  for (const label of [
    "Aadhaar card",
    "PAN card",
    "Passport",
    "Bank proof",
    "10th certificate",
    "12th certificate",
    "Graduation certificate",
    "Resume",
  ]) {
    const documentRow = officerPage.locator("article").filter({ hasText: label });
    await documentRow.getByRole("button", { name: "Mark verified" }).click();
  }

  for (const step of verificationSteps) {
    await officerPage.getByRole("button", { name: step.label, exact: true }).click();
    for (const item of step.items) {
      await officerPage.locator(`input[type="radio"][name="${item.key}"][value="pass"]`).check();
    }
  }
  await officerPage.getByRole("checkbox", { name: "pan", exact: true }).check();
  await officerPage.getByLabel(/document pan.*reason shown to applicant/).fill("PAN file needs a clearer image.");
  await officerPage.getByLabel("Decision reason (required)").fill("Please replace the PAN image for a readable copy.");
  await officerPage.getByRole("button", { name: "Request correction" }).click();
  await expect(officerPage.getByText(/Application decision saved: needs correction/)).toBeVisible();

  await applicantPage.goto("/application");
  await expect(applicantPage.getByText(/PAN: Please replace the PAN image/)).toBeVisible();
  await applicantPage.getByLabel("Choose PAN card").setInputFiles({
    name: "pan-corrected.pdf",
    mimeType: "application/pdf",
    buffer: fakePdf,
  });
  await expect(applicantPage.locator("article").filter({ hasText: "PAN card" }).getByText("awaiting verification")).toBeVisible();
  await applicantPage.getByRole("button", { name: "Continue to review" }).click();
  const correctionConsentBoxes = applicantPage.getByRole("checkbox");
  for (let index = 0; index < await correctionConsentBoxes.count(); index += 1) {
    await correctionConsentBoxes.nth(index).check();
  }
  await applicantPage.getByRole("button", { name: "Resubmit corrections" }).click();
  await expect(applicantPage.getByRole("heading", { name: "Application submitted" })).toBeVisible();

  await officerPage.reload();
  const correctedPanRow = officerPage.locator("article").filter({ hasText: "PAN card" });
  await correctedPanRow.getByRole("button", { name: "Mark verified" }).click();
  await officerPage.getByRole("button", { name: "8. Decision", exact: true }).click();
  await officerPage.getByLabel("Decision reason (required)").fill("All required checks passed.");
  await officerPage.getByRole("button", { name: "Approve → waiting" }).click();
  await expect(officerPage.getByText(/Application decision saved: waiting/)).toBeVisible();
  await officerPage.getByRole("button", { name: "Manual verification pass" }).click();
  await expect(officerPage.getByText("Manual verification is complete.")).toBeVisible();

  await adminPage.goto("/admin/enrollment");
  const enrollmentRow = adminPage.locator("article").filter({ hasText: applicantName });
  await enrollmentRow.getByLabel("Member role").selectOption("student");
  await enrollmentRow.getByRole("button", { name: "Enroll applicant" }).click();
  await expect(adminPage.getByText("Applicant enrolled and member role assigned.")).toBeVisible();
  const physicalRow = adminPage.locator("article").filter({ hasText: applicantName });
  const setBoxes = physicalRow.locator('input[name="set"]');
  for (let index = 0; index < await setBoxes.count(); index += 1) {
    await setBoxes.nth(index).check();
  }
  await physicalRow.getByRole("button", { name: "Record physical verification" }).click();
  await expect(adminPage.getByText("Physical verification is complete.")).toBeVisible();
  const idRow = adminPage.locator("article").filter({ hasText: applicantName });
  await idRow.getByRole("button", { name: "Generate member ID and PDF" }).click();
  await expect(adminPage.getByText("Member ID and private PDF generated.")).toBeVisible();

  await applicantPage.goto("/member");
  await expect(applicantPage.getByRole("heading", { name: "Member dashboard" })).toBeVisible();
  await expect(applicantPage.getByText(/^TAK-\d{4}-\d{4}$/)).toBeVisible();
  const [initialDownload] = await Promise.all([
    applicantPage.waitForEvent("download"),
    applicantPage.getByRole("button", { name: "Download ID card PDF" }).click(),
  ]);
  expect(initialDownload.suggestedFilename()).toBe("Takshasila-ID-card.pdf");

  await adminPage.goto("/admin/enrollment");
  const batchRow = adminPage.locator("article").filter({ hasText: applicantName });
  await batchRow.locator('select[name="batchId"]').selectOption({ label: "Batch 1" });
  const batchResult = await adminClient.from("batches").select("id,capacity").eq("name", "Batch 1").single();
  expect(batchResult.error).toBeNull();
  const users = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const applicantBId = users.data.users.find((user) => user.email === "applicant-b@example.test")?.id;
  expect(applicantBId).toBeTruthy();
  const existingMembership = await adminClient.from("batch_members")
    .select("batch_id").eq("batch_id", batchResult.data!.id).eq("member_id", applicantBId!).maybeSingle();
  expect(existingMembership.error).toBeNull();
  const originalCapacity = batchResult.data!.capacity;
  let capacityChanged = false;
  let occupantAdded = false;
  try {
    const fillBatch = await adminClient.from("batches").update({ capacity: 1 }).eq("id", batchResult.data!.id);
    expect(fillBatch.error).toBeNull();
    capacityChanged = true;
    if (!existingMembership.data) {
      const addOccupant = await adminClient.from("batch_members").insert({
        batch_id: batchResult.data!.id,
        member_id: applicantBId!,
      });
      expect(addOccupant.error).toBeNull();
      occupantAdded = true;
    }
    await batchRow.getByRole("button", { name: "Assign to batch" }).click();
    await expect(adminPage.getByRole("alert").filter({ hasText: "at capacity" })).toBeVisible();
    const retryBatchRow = adminPage.locator("article").filter({ hasText: applicantName });
    await retryBatchRow.locator('select[name="batchId"]').selectOption({ label: "Batch 1" });
    await retryBatchRow.getByLabel(/Capacity override reason/).fill("Temporary overflow approved for the local test.");
    await retryBatchRow.getByRole("button", { name: "Assign to batch" }).click();
    await expect(adminPage.getByText("Applicant assigned to the selected batch and the ID PDF updated.")).toBeVisible();
    const overrideAudit = await adminClient.from("audit_logs").select("metadata")
      .eq("entity_id", applicationId).eq("action", "application.batch_capacity_override").single();
    expect(overrideAudit.error).toBeNull();
    expect(overrideAudit.data?.metadata).toMatchObject({ reason: "Temporary overflow approved for the local test." });
  } finally {
    if (occupantAdded) {
      const removeOccupant = await adminClient.from("batch_members")
        .delete().eq("batch_id", batchResult.data!.id).eq("member_id", applicantBId!);
      expect(removeOccupant.error).toBeNull();
    }
    if (capacityChanged) {
      const restoreCapacity = await adminClient.from("batches")
        .update({ capacity: originalCapacity }).eq("id", batchResult.data!.id);
      expect(restoreCapacity.error).toBeNull();
    }
  }

  await applicantPage.goto("/member");
  await expect(applicantPage.getByText("Batch 1", { exact: true })).toBeVisible();
  const [finalDownload] = await Promise.all([
    applicantPage.waitForEvent("download"),
    applicantPage.getByRole("button", { name: "Download ID card PDF" }).click(),
  ]);
  const downloadStream = await finalDownload.createReadStream();
  expect(downloadStream).not.toBeNull();
  const downloadedChunks: Buffer[] = [];
  for await (const chunk of downloadStream!) downloadedChunks.push(Buffer.from(chunk));
  expect(Buffer.concat(downloadedChunks).subarray(0, 5).toString()).toBe("%PDF-");

  const consentRows = await adminClient
    .from("consents")
    .select("ip_address,ip_capture_status")
    .eq("application_id", applicationId);
  expect(consentRows.error).toBeNull();
  expect(consentRows.data?.length).toBeGreaterThan(1);
  expect(consentRows.data?.every((row) => row.ip_capture_status === "available" || row.ip_capture_status === "unavailable")).toBe(true);

  const auditRows = await adminClient
    .from("audit_logs")
    .select("id")
    .eq("entity", "id_card")
    .eq("action", "id_card.download");
  expect(auditRows.error).toBeNull();
  expect(auditRows.data?.length).toBeGreaterThanOrEqual(2);
  await applicantB.auth.signOut();
  await applicantSession.auth.signOut();
  await applicantPage.close();
  await adminPage.close();
  await officerPage.close();
});
