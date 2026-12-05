import { randomBytes } from "node:crypto";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const envPaths = [join(root, ".env.local"), join(root, ".env.test.local")];
const backups = envPaths.map((path) => `${path}.before-local`);

function parseEnv(text) {
  const values = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values.set(match[1], match[2].replace(/^(['"])(.*)\1$/, "$2"));
  }
  return values;
}

for (const backup of backups) {
  try {
    await readFile(backup);
    console.error("A local environment backup already exists; refusing to overwrite it.");
    process.exit(1);
  } catch (error) {
    if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") {
      console.error("Unable to inspect local environment backup paths.");
      process.exit(1);
    }
  }
}

const status = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", ["supabase", "status", "-o", "env"], {
  cwd: root,
  encoding: "utf8",
  shell: process.platform === "win32",
  windowsHide: true,
});
if (status.error || status.status !== 0) {
  console.error("Local Supabase status failed; no environment files were changed.");
  process.exit(1);
}

const statusValues = parseEnv(status.stdout);
const apiUrl = statusValues.get("API_URL");
const anonKey = statusValues.get("ANON_KEY");
const serviceRoleKey = statusValues.get("SERVICE_ROLE_KEY");
let apiEndpoint;
try {
  apiEndpoint = new URL(apiUrl);
} catch {
  console.error("Supabase status did not return a valid local API URL; no environment files were changed.");
  process.exit(1);
}
if (!["localhost", "127.0.0.1", "::1"].includes(apiEndpoint.hostname)
  || apiEndpoint.port !== "54321" || !anonKey || !serviceRoleKey) {
  console.error("Supabase status did not return local API keys and a localhost URL; no environment files were changed.");
  process.exit(1);
}

for (let index = 0; index < envPaths.length; index += 1) {
  try {
    await readFile(envPaths[index]);
    await copyFile(envPaths[index], backups[index], constants.COPYFILE_EXCL);
  } catch (error) {
    if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") {
      console.error("Could not preserve an existing local environment file; no new environment was written.");
      process.exit(1);
    }
  }
}

const encryptionKey = randomBytes(32).toString("base64");
const testPasswords = {
  E2E_APPLICANT_PASSWORD: randomBytes(32).toString("base64url"),
  TEST_APPLICANT_B_PASSWORD: randomBytes(32).toString("base64url"),
  TEST_VERIFICATION_OFFICER_PASSWORD: randomBytes(32).toString("base64url"),
  TEST_ADMIN_PASSWORD: randomBytes(32).toString("base64url"),
};

function envText(extra = [], siteUrl = "http://127.0.0.1:3000") {
  return [
    `NEXT_PUBLIC_SITE_URL=${siteUrl}`,
    `NEXT_PUBLIC_SUPABASE_URL=${apiUrl}`,
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonKey}`,
    `SUPABASE_SERVICE_ROLE_KEY=${serviceRoleKey}`,
    `DATA_ENCRYPTION_KEY=${encryptionKey}`,
    "SIGNED_URL_TTL_SECONDS=120",
    ...extra,
    "",
  ].join("\n");
}

try {
  await writeFile(envPaths[0], envText(), { flag: "w", mode: 0o600 });
  await writeFile(envPaths[1], envText([
    ...Object.entries(testPasswords).map(([name, value]) => `${name}=${value}`),
    "E2E_BASE_URL=http://127.0.0.1:3101",
  ], "http://127.0.0.1:3101"), { flag: "w", mode: 0o600 });
} catch {
  console.error("Could not write local environment files. Review .env.local.before-local and .env.test.local.before-local if present.");
  process.exit(1);
}

console.log("Local environment files are configured; sensitive values were not displayed.");
