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

  // A stranger cannot open the party at all, and sees no name.
  const strangerContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const strangerPage = await strangerContext.newPage();
  await signUp(strangerPage, { prefix: "stranger", fullName: "Stranger Person" });
  const response = await strangerPage.goto(partyPath);
  expect(response?.status()).toBe(404);
  await expect(strangerPage.getByText("Page not found")).toBeVisible();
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
