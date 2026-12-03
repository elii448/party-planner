import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, createParty, signUp } from "./helpers";

test("the organizer runs the gift draw and members see only their assignment", async ({
  page,
  browser,
}) => {
  const partyName = `Gift Party ${Date.now()}`;

  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await createParty(page, { name: partyName, visibility: "Private" });

  const partyPath = new URL(page.url()).pathname;
  const invitePath = await page.locator("#invite-link").inputValue();

  // A second member joins so the draw is possible.
  const guestContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const guestPage = await guestContext.newPage();
  await signUp(guestPage, { prefix: "guest", fullName: "Guest Person" });
  await guestPage.goto(invitePath);
  await guestPage.getByRole("button", { name: "Join party" }).click();
  await expect(guestPage.getByRole("heading", { name: partyName, level: 1 })).toBeVisible();

  // The organizer runs the draw.
  await page.goto(`${partyPath}/roulette`);
  await expect(page.getByText("No draw yet")).toBeVisible();
  await page.getByRole("button", { name: "Run the draw" }).click();
  await expect(page.getByText("You are buying a gift for")).toBeVisible();
  await expect(page.getByText("Guest Person").first()).toBeVisible();

  // The guest sees their own assignment and cannot redraw.
  await guestPage.goto(`${partyPath}/roulette`);
  await expect(guestPage.getByText("You are buying a gift for")).toBeVisible();
  await expect(guestPage.getByText("Host Person").first()).toBeVisible();
  await expect(guestPage.getByRole("button", { name: "Run a new draw" })).toHaveCount(0);

  // The Roulettes tab collects the member's assignments.
  await guestPage.goto("/roulettes");
  await expect(guestPage.getByText(partyName)).toBeVisible();
  await expect(guestPage.getByText(/You are buying a gift for/)).toBeVisible();

  // Redrawing replaces the draw without errors.
  await page.goto(`${partyPath}/roulette`);
  await page.getByRole("button", { name: "Run a new draw" }).click();
  await expect(page.getByText("You are buying a gift for")).toBeVisible();
  await expect(page.getByText("Guest Person").first()).toBeVisible();
  await expect(page.getByText("Participants")).toBeVisible();

  await guestContext.close();
});
