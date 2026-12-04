import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, signUp } from "./helpers";
import { readOutbox, waitForResetUrl } from "./outbox";

const REQUEST_SENT =
  "If that email is registered, we sent a link to reset the password.";

test("forgot password answers the same way for any address", async ({ page }) => {
  await page.goto("/forgot-password");
  await expect(page.getByRole("heading", { name: "Forgot password" })).toBeVisible();

  await page.getByLabel("Email address").fill("nobody@example.test");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(REQUEST_SENT);

  // No account, so nothing may be sent.
  expect(readOutbox().filter((record) => record.to === "nobody@example.test")).toHaveLength(0);
});

test("a member sets a new password from the emailed link and is signed out everywhere", async ({
  page,
  browser,
}) => {
  const password = "party-time-1";
  const { username, email } = await signUp(page, { prefix: "reset", password });

  // A second device keeps a session so the "signed out everywhere" rule is visible.
  const other = await browser.newContext({ baseURL: E2E_BASE_URL });
  const otherPage = await other.newPage();
  await otherPage.goto("/login");
  await otherPage.getByLabel("Username").fill(username);
  await otherPage.getByLabel("Password", { exact: true }).fill(password);
  await otherPage.getByRole("button", { name: "Log in" }).click();
  await expect(otherPage).toHaveURL(/\/parties$/);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/forgot-password");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(REQUEST_SENT);

  const resetUrl = await waitForResetUrl(email);
  await page.goto(resetUrl);
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();

  const newPassword = "party-time-2";
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Save new password" }).click();

  await expect(page).toHaveURL(/\/login\?reset=1$/);
  await expect(
    page.getByText("Password changed. Log in with your new password."),
  ).toBeVisible();

  // The other device's session was revoked by the reset.
  await otherPage.goto("/parties");
  await expect(otherPage).toHaveURL(/\/login$/);

  // The old password is gone; the new one signs in.
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Incorrect username or password.",
  );

  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/parties$/);

  // The link is single use.
  await page.goto(resetUrl);
  await expect(page.getByRole("heading", { name: /not valid/i })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save new password" })).toHaveCount(0);

  await other.close();
});

test("a signed-in visitor can still open a reset link", async ({ page }) => {
  const { email } = await signUp(page, { prefix: "signedin" });

  await page.goto("/forgot-password");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(REQUEST_SENT);

  await page.goto(await waitForResetUrl(email));
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
});
