import { expect, test } from "@playwright/test";

import { signUp, uniqueUsername } from "./helpers";

test("a host can sign up, sign out, sign in, and change their password", async ({
  page,
}) => {
  const username = uniqueUsername("host");
  const password = "party-time-1";
  const email = `${username}@example.test`;

  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);

  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Full name").fill("Host Person");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByRole("heading", { name: "Parties", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/parties$/);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  // Wrong password is rejected without revealing which field was wrong.
  // Scope alerts to the form: Next's router announcer is also role=alert.
  const formAlert = page.locator("form").getByRole("alert");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill("not-my-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(formAlert).toHaveText("Incorrect username or password.");

  // Correct password lands on the party list.
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/parties$/);

  // Change the password from the account tab.
  await page.getByRole("link", { name: "Account" }).click();
  await expect(page.getByText(`@${username}`)).toBeVisible();

  const newPassword = "party-time-2";
  await page.getByLabel("Current password").fill(password);
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(
    "Password changed. Other devices have been signed out.",
  );

  // The old password no longer works; the new one does. The account page has
  // its own "Username" and password inputs, so wait for the login page first.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Incorrect username or password.",
  );

  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/parties$/);
});

test("sign-up validates the form before creating an account", async ({ page }) => {
  await page.goto("/signup");

  await page.getByLabel("Username").fill("ab");
  await page.getByLabel("Password", { exact: true }).fill("short");
  await page.getByLabel("Confirm password").fill("nope");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("Use at least 3 characters.")).toBeVisible();
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
  await expect(page.getByText("Passwords do not match.")).toBeVisible();
  await expect(page.getByText("Enter your email address.")).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);
});

test("sign-up refuses an email that is already registered", async ({ page }) => {
  const { email } = await signUp(page, { prefix: "dupe" });

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/signup");
  await page.getByLabel("Full name").fill("Second Person");
  await page.getByLabel("Username").fill(uniqueUsername("dupe2"));
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("password123");
  await page.getByLabel("Confirm password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("That email is already registered.")).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);
});
