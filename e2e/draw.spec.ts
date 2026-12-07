import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, createParty, signUp } from "./helpers";

test("the organizer unlocks, draws, and members see only their assignment", async ({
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

  // The roulette starts locked: there is no way to draw before unlocking.
  await page.goto(`${partyPath}/roulette`);
  await expect(page.getByText("No draw yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Run the draw" })).toHaveCount(0);

  // A stale run form is refused even if it was rendered while unlocked.
  await page.getByRole("button", { name: "Unlock roulette" }).click();
  await expect(page.getByText("Roulette unlocked")).toBeVisible();
  const stalePage = await page.context().newPage();
  await stalePage.goto(`${partyPath}/roulette`);
  await expect(stalePage.getByText("Roulette unlocked")).toBeVisible();

  // The organizer runs the draw; that locks the roulette again.
  await page.getByRole("button", { name: "Run the draw" }).click();
  await expect(page.getByText("You are buying a gift for")).toBeVisible();
  await expect(page.getByText("Guest Person").first()).toBeVisible();
  await expect(page.getByText("Locked", { exact: true })).toBeVisible();

  await stalePage.getByRole("button", { name: "Run the draw" }).click();
  await expect(
    stalePage.getByText("The roulette is locked", { exact: true }),
  ).toBeVisible();
  await stalePage.close();

  // The guest sees their own assignment and no draw controls.
  await guestPage.goto(`${partyPath}/roulette`);
  await expect(guestPage.getByText("You are buying a gift for")).toBeVisible();
  await expect(guestPage.getByText("Host Person").first()).toBeVisible();
  await expect(guestPage.getByRole("button", { name: "Run a new draw" })).toHaveCount(0);
  await expect(guestPage.getByRole("button", { name: "Unlock roulette" })).toHaveCount(0);

  // The Roulettes tab collects the member's assignments.
  await guestPage.goto("/roulettes");
  await expect(guestPage.getByText(partyName)).toBeVisible();
  await expect(guestPage.getByText(/You are buying a gift for/)).toBeVisible();

  // Redrawing takes a fresh unlock, and the run locks again.
  await page.goto(`${partyPath}/roulette`);
  await page.getByRole("button", { name: "Unlock roulette" }).click();
  await expect(page.getByText("The roulette is unlocked")).toBeVisible();
  await page.getByRole("button", { name: "Run a new draw" }).click();
  await expect(page.getByText("You are buying a gift for")).toBeVisible();
  await expect(page.getByText("Guest Person").first()).toBeVisible();
  await expect(page.getByText("Participants")).toBeVisible();

  // Somebody who joins after the draw is told to ask for an unlock.
  const lateContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const latePage = await lateContext.newPage();
  await signUp(latePage, { prefix: "late", fullName: "Late Person" });
  await latePage.goto(invitePath);
  await latePage.getByRole("button", { name: "Join party" }).click();
  await latePage.goto(`${partyPath}/roulette`);
  await expect(latePage.getByText("You joined after this draw")).toBeVisible();
  await expect(latePage.getByRole("button", { name: "Unlock roulette" })).toHaveCount(0);
  await lateContext.close();

  await guestContext.close();
});
