import { createClient } from "@supabase/supabase-js";

const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "TEST_APPLICANT_B_PASSWORD",
  "TEST_VERIFICATION_OFFICER_PASSWORD",
  "TEST_ADMIN_PASSWORD",
];
const missing = required.filter((name) => !process.env[name]);

if (missing.length > 0) {
  console.error(`Missing required environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

const endpoint = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
if (!["127.0.0.1", "localhost", "::1"].includes(endpoint.hostname) || endpoint.port !== "54321") {
  console.error("Test users may only be created against local Supabase on port 54321.");
  process.exit(1);
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const testUsers = [
  {
    email: "applicant-b@example.test",
    password: process.env.TEST_APPLICANT_B_PASSWORD,
    fullName: "Test Applicant B",
    role: "applicant",
  },
  {
    email: "verification-officer@example.test",
    password: process.env.TEST_VERIFICATION_OFFICER_PASSWORD,
    fullName: "Test Verification Officer",
    role: "verification_officer",
  },
  {
    email: "admin@example.test",
    password: process.env.TEST_ADMIN_PASSWORD,
    fullName: "Test Administrator",
    role: "admin",
  },
];

const { data: userPage, error: listError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (listError) {
  console.error(`Unable to inspect local test accounts: ${listError.code ?? "unknown auth error"}`);
  process.exit(1);
}

for (const testUser of testUsers) {
  const existing = userPage.users.find((user) => user.email === testUser.email);
  const result = existing
    ? await supabase.auth.admin.updateUserById(existing.id, {
      password: testUser.password,
      email_confirm: true,
      user_metadata: { full_name: testUser.fullName },
    })
    : await supabase.auth.admin.createUser({
      email: testUser.email,
      password: testUser.password,
      email_confirm: true,
      user_metadata: { full_name: testUser.fullName },
    });
  if (result.error) {
    console.error(`Unable to seed a local test account: ${result.error.code ?? "unknown auth error"}`);
    process.exit(1);
  }
  const userId = result.data.user.id;

  let profileReady = false;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { error: profileError, count } = await supabase
      .from("profiles")
      .update({ full_name: testUser.fullName, role: testUser.role }, { count: "exact" })
      .eq("id", userId);
    if (!profileError && count === 1) {
      profileReady = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!profileReady) {
    console.error("Unable to set the local test account role.");
    process.exit(1);
  }
}

console.log(`Prepared ${testUsers.length} fake local test users.`);
