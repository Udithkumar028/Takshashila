import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (!process.env.E2E_APPLICANT_PASSWORD) {
  console.error("Missing required environment variable: E2E_APPLICANT_PASSWORD");
  process.exit(1);
}

await import("./create-test-users.mjs");

const root = fileURLToPath(new URL("../", import.meta.url));
const playwrightCli = new URL("../node_modules/@playwright/test/cli.js", import.meta.url);
const result = spawnSync(process.execPath, [fileURLToPath(playwrightCli), "test"], {
  cwd: root,
  env: process.env,
  stdio: "inherit",
});

if (result.error) {
  console.error(`Unable to start Playwright: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
