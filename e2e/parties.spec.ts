import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, createParty, signUp } from "./helpers";

test("a private party is joined through the invite link only", async ({
  page,
  browser,
}) => {
  const partyName = `Private Party ${Date.now()}`;
  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await createParty(page, {
    name: partyName,
    details: "Backyard, bring a chair",
    visibility: "Private",
  });

  // The organizer sees the invite link, members management, and settings.
  const invitePath = await page.locator("#invite-link").inputValue();
  expect(invitePath).toMatch(/^\/join\/.+/);
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();

  const partyUrl = page.url();
  const partyPath = new URL(partyUrl).pathname;

  // A stranger cannot open the party at all, and sees no name. The `(app)`
  // loading boundary streams the shell before the page resolves, so `notFound()`
  // can no longer set the HTTP status. What must hold is that the answer is
  // indistinguishable from a party that does not exist — and never 403.
  const strangerContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const strangerPage = await strangerContext.newPage();
  await signUp(strangerPage, { prefix: "stranger", fullName: "Stranger Person" });

  const privateParty = await strangerPage.goto(partyPath);
  await expect(strangerPage.getByText("Page not found")).toBeVisible();
  // Nothing about the party may survive anywhere in the answer — not the name,
  // not the details, not the document title, and not on a nested route either.
  await expect(strangerPage.getByText(partyName)).toHaveCount(0);
  await expect(strangerPage.getByText("Backyard, bring a chair")).toHaveCount(0);
  expect(await strangerPage.title()).not.toContain(partyName);

  for (const path of ["/polls", "/settings"]) {
    await strangerPage.goto(`${partyPath}${path}`);
    await expect(strangerPage.getByText("Page not found")).toBeVisible();
    await expect(strangerPage.getByText(partyName)).toHaveCount(0);
  }

  const missingParty = await strangerPage.goto("/parties/doesnotexist123");
  await expect(strangerPage.getByText("Page not found")).toBeVisible();

  expect(privateParty?.status()).toBe(missingParty?.status());
  expect(privateParty?.status()).not.toBe(403);
  await strangerContext.close();

  // A guest joins with the link.
  const guestContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const guestPage = await guestContext.newPage();
  await signUp(guestPage, { prefix: "guest", fullName: "Guest Person" });
  await guestPage.goto(invitePath);
  await expect(guestPage.getByText("You are invited")).toBeVisible();
  await guestPage.getByRole("button", { name: "Join party" }).click();
  await expect(guestPage).toHaveURL(new RegExp(`${partyPath}$`));
  await expect(guestPage.getByRole("heading", { name: partyName, level: 1 })).toBeVisible();
  await expect(guestPage.getByText("Backyard, bring a chair")).toBeVisible();

  // Members cannot see the invite link or settings.
  await expect(guestPage.locator("#invite-link")).toHaveCount(0);
  await expect(guestPage.getByRole("link", { name: "Settings" })).toHaveCount(0);

  // The host promotes the guest to co-organizer.
  await page.goto(`${partyPath}/members`);
  await page.getByRole("button", { name: "Make co-organizer" }).click();
  await expect(page.getByText("Co-organizer").first()).toBeVisible();

  await guestPage.goto(partyPath);
  await expect(guestPage.getByText("Co-organizer").first()).toBeVisible();

  await guestContext.close();
});

test("public-only join options are hidden while the party is private", async ({
  page,
}) => {
  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await page.goto("/parties/new");

  const approvalOption = page.getByRole("radio", { name: /^Approval required/ });
  const joinLegend = page.getByText("How people join (public parties)");

  // Private is the default, so nothing public-only is on screen.
  await expect(page.getByRole("radio", { name: /^Private/ })).toBeChecked();
  await expect(joinLegend).toHaveCount(0);
  await expect(approvalOption).toHaveCount(0);

  // Choosing Public reveals the join policy.
  await page.getByRole("radio", { name: /^Public/ }).check();
  await expect(joinLegend).toBeVisible();
  await expect(approvalOption).toBeVisible();

  // Going back to Private hides it again, so no stale choice is submitted.
  await approvalOption.check();
  await page.getByRole("radio", { name: /^Private/ }).check();
  await expect(approvalOption).toHaveCount(0);

  // The party still persists as private with the server's default join policy.
  const name = `Private After Public ${Date.now()}`;
  await page.getByLabel("Party name").fill(name);
  await page.getByRole("button", { name: "Create party" }).click();
  await expect(page).toHaveURL(/\/parties\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.getByText("Private", { exact: true })).toBeVisible();
});

test("public approval parties wait for the organizer", async ({ page, browser }) => {
  const partyName = `Public Party ${Date.now()}`;
  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await createParty(page, {
    name: partyName,
    visibility: "Public",
    joinPolicy: "Approval required",
  });

  const partyPath = new URL(page.url()).pathname;

  const guestContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const guestPage = await guestContext.newPage();
  await signUp(guestPage, { prefix: "guest", fullName: "Guest Person" });

  // The guest finds the party in the public list and requests to join.
  await guestPage.goto("/parties");
  const card = guestPage
    .locator("li")
    .filter({ hasText: partyName });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Request to join" }).click();

  await expect(guestPage).toHaveURL(new RegExp(`${partyPath}$`));
  await expect(guestPage.getByText("Your request is waiting for approval")).toBeVisible();

  // The guest is not a member yet, so the party details stay hidden.
  await expect(guestPage.getByText("Confirmed details")).toHaveCount(0);

  // The organizer approves the request and the guest can now see the party.
  await page.goto(`${partyPath}/members`);
  await expect(page.getByText("Join requests")).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("No pending requests.")).toBeVisible();

  await guestPage.goto(partyPath);
  await expect(guestPage.getByText("Confirmed details")).toBeVisible();
  await expect(guestPage.getByText("Your request is waiting for approval")).toHaveCount(0);

  await guestContext.close();
});
