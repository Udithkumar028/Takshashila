import { expect, test } from "@playwright/test";

type AuthActionRequest = {
  action: string;
  email?: string;
  token?: string;
  password?: string;
};

test("signup verifies an email using the six-digit code flow", async ({ page }) => {
  const authRequests: AuthActionRequest[] = [];
  await page.route("**/api/auth", async (route) => {
    const body = route.request().postDataJSON() as AuthActionRequest;
    authRequests.push(body);
    if (body.action === "verify-signup") {
      await route.fulfill({ json: { status: "authenticated", redirectTo: "/member" } });
      return;
    }
    await route.fulfill({ json: { status: "check_email", redirectTo: "/auth/verify" } });
  });

  await page.goto("/signup");
  await page.getByLabel("Full name").fill("Asha Menon");
  await page.getByLabel("Email", { exact: true }).fill("asha@example.com");
  await page.getByLabel("Password").fill("a sufficiently long password");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/auth\/verify$/);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const codeInput = page.getByLabel("6-digit email code");
  await expect(codeInput).toBeFocused();
  await codeInput.fill("123456");
  await page.getByRole("button", { name: "Verify email" }).click();

  await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();
  expect(authRequests.map(({ action }) => action)).toEqual(["signup", "verify-signup"]);
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
});

test("forgot password proceeds to a reset form and submits the new password", async ({ page }) => {
  const authRequests: AuthActionRequest[] = [];
  await page.route("**/api/auth", async (route) => {
    const body = route.request().postDataJSON() as AuthActionRequest;
    authRequests.push(body);
    await route.fulfill({ json: { status: "check_email", message: "If that email exists, we sent a reset link." } });
  });
  await page.route("**/auth/callback?*", (route) =>
    route.fulfill({
      status: 302,
      headers: { location: `${process.env.E2E_BASE_URL ?? "http://127.0.0.1:3101"}/reset-password` },
    }),
  );

  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill("asha@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If that email exists, we sent a reset link to a***@example.com.");

  await page.goto("/auth/callback?code=mock-code&next=%2Freset-password");
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByLabel("New password", { exact: true }).fill("an even longer password");
  await page.getByLabel("Confirm new password", { exact: true }).fill("an even longer password");
  const resetRequest = page.waitForRequest((request) => {
    if (!request.url().endsWith("/api/auth")) return false;
    return (request.postDataJSON() as AuthActionRequest).action === "reset-password";
  });
  await page.getByRole("button", { name: "Update password" }).click();
  expect((await resetRequest).postDataJSON()).toMatchObject({
    action: "reset-password",
    password: "an even longer password",
  });
  expect(authRequests.map(({ action }) => action)).toEqual(["forgot-password", "reset-password"]);
});

test("password recovery also accepts its six-digit email code", async ({ page }) => {
  const authRequests: AuthActionRequest[] = [];
  await page.route("**/api/auth", async (route) => {
    const body = route.request().postDataJSON() as AuthActionRequest;
    authRequests.push(body);
    if (body.action === "verify-recovery-otp") {
      await route.fulfill({ json: { status: "recovery_verified", redirectTo: "/reset-password" } });
      return;
    }
    await route.fulfill({ json: { status: "check_email", message: "If that email exists, we sent a reset link." } });
  });

  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill("asha@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Use the email code instead" })).toBeVisible();
  await page.getByLabel("6-digit email code").fill("123456");
  await page.getByRole("button", { name: "Verify code and continue" }).click();

  await expect(page).toHaveURL(/\/reset-password$/);
  expect(authRequests.map(({ action }) => action)).toEqual(["forgot-password", "verify-recovery-otp"]);
});

test("login displays the server rate-limit message", async ({ page }) => {
  await page.route("**/api/auth", (route) =>
    route.fulfill({
      status: 429,
      json: { error: "Too many attempts. Try again in 15 minutes." },
    }),
  );

  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("asha@example.com");
  await page.getByLabel("Password", { exact: true }).fill("a sufficiently long password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Too many attempts. Try again in 15 minutes.", { exact: true })).toBeVisible();
});
