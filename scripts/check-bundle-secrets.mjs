// Fails CI if server-only secrets or their variable names leak into client-facing build output.
// Run after `next build`:  npm run check:bundle
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const clientDir = join(process.cwd(), ".next", "static");

const forbiddenNames = ["SUPABASE_SERVICE_ROLE_KEY", "DATA_ENCRYPTION_KEY"];
const localEnvPath = join(process.cwd(), ".env.local");
const localEnvValues = new Map();

if (existsSync(localEnvPath)) {
  for (const line of readFileSync(localEnvPath, "utf8").split(/\r?\n/)) {
    const match = /^\s*(SUPABASE_SERVICE_ROLE_KEY|DATA_ENCRYPTION_KEY)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) {
      localEnvValues.set(match[1], match[2].replace(/^(['"])(.*)\1$/, "$2"));
    }
  }
}

const forbiddenValues = forbiddenNames
  .flatMap((name) => [process.env[name], localEnvValues.get(name)])
  .filter(
    (value) => typeof value === "string" && value.length >= 16 && !value.startsWith("replace-with"),
  )
  .flatMap((value) => (value.length >= 32 ? [value, value.slice(-16)] : [value]));

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

let scanned = 0;
const findings = [];

try {
  statSync(clientDir);
} catch {
  console.error(`No build output at ${clientDir}. Run "npm run build" first.`);
  process.exit(2);
}

for (const file of walk(clientDir)) {
  if (!/\.(js|css|html|json|map|txt)$/.test(file)) continue;
  scanned += 1;
  const content = readFileSync(file, "utf8");
  for (const name of forbiddenNames) {
    if (content.includes(name)) findings.push(`${file}: contains variable name ${name}`);
  }
  for (const value of forbiddenValues) {
    if (content.includes(value))
      findings.push(`${file}: contains a secret value from the environment`);
  }
}

if (findings.length > 0) {
  console.error("Secret leakage detected in client bundle:");
  for (const finding of findings) console.error(` - ${finding}`);
  process.exit(1);
}

console.log(`Bundle check passed (${scanned} client files scanned).`);
