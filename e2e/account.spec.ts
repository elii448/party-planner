import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, signUp, uniqueUsername } from "./helpers";

test("a member can change their full name", async ({ page }) => {
  await signUp(page, { prefix: "rename" });

  await page.getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.locator("dl dd").first()).toHaveText("Guest Person");

  await page.getByLabel("Full name").fill("Renamed Person");
  await page.getByRole("button", { name: "Save name" }).click();

  await expect(page.locator("form").getByRole("status")).toHaveText("Name updated.");
  // Revalidated: the summary shows the new name without a reload...
  await expect(page.locator("dl dd").first()).toHaveText("Renamed Person");

  // ...and it survives one.
  await page.reload();
  await expect(page.locator("dl dd").first()).toHaveText("Renamed Person");
});

test("a member signs in with their new username after changing it", async ({ page }) => {
  const { username, password } = await signUp(page, { prefix: "renameuser" });
  const newUsername = uniqueUsername("newname");

  await page.getByRole("link", { name: "Account" }).click();
  await page.getByLabel("Username").fill(newUsername);
  await page.getByRole("button", { name: "Save details" }).click();

  await expect(page.locator("form").getByRole("status")).toHaveText(
    "Username updated. Use your new username to sign in next time.",
  );
  await expect(page.locator("dl dd").nth(1)).toHaveText(`@${newUsername}`);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  // The old identifier is gone...
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Incorrect username or password.",
  );

  // ...and the new one signs in.
  await page.getByLabel("Username").fill(newUsername);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/parties$/);
});

test("a member can change and then clear their email", async ({ page }) => {
  const { email } = await signUp(page, { prefix: "email" });

  await page.getByRole("link", { name: "Account" }).click();
  await expect(page.locator("dl dd").nth(2)).toHaveText(email);

  const newEmail = `moved-${Date.now().toString(36)}@example.test`;
  await page.getByLabel("Email address").fill(newEmail);
  await page.getByRole("button", { name: "Save details" }).click();

  await expect(page.locator("form").getByRole("status")).toHaveText(
    "Email updated. Password reset links now go to the new address.",
  );
  await expect(page.locator("dl dd").nth(2)).toHaveText(newEmail);

  await page.reload();
  await expect(page.locator("dl dd").nth(2)).toHaveText(newEmail);

  // A blank address is allowed and means "no recovery address" — the copy must
  // not promise reset links that can no longer be sent.
  await page.getByLabel("Email address").fill("");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(
    "Email removed. Password reset is no longer available for this account.",
  );
  await expect(page.locator("dl dd").nth(2)).toHaveText("Not set");
});

test("a username another account owns is refused and nothing changes", async ({
  page,
  browser,
}) => {
  const mine = await signUp(page, { prefix: "conflict" });

  const otherContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const otherPage = await otherContext.newPage();
  const theirs = await signUp(otherPage, { prefix: "taken" });
  await otherContext.close();

  await page.getByRole("link", { name: "Account" }).click();
  await page.getByLabel("Username").fill(theirs.username);
  await page.getByRole("button", { name: "Save details" }).click();

  await expect(page.getByText("That username is taken.")).toBeVisible();
  await expect(page.locator("dl dd").nth(1)).toHaveText(`@${mine.username}`);
});

test("invalid sign-in details are refused before anything is written", async ({
  page,
}) => {
  const { username } = await signUp(page, { prefix: "invalid" });

  await page.getByRole("link", { name: "Account" }).click();
  await page.getByLabel("Username").fill("ab");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Use at least 3 characters.")).toBeVisible();

  await page.reload();
  await expect(page.locator("dl dd").nth(1)).toHaveText(`@${username}`);
});
