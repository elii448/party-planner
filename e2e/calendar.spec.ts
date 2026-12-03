import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, createParty, signUp } from "./helpers";

test("a confirmed date appears on the calendar and reopening unpins it", async ({
  page,
  browser,
}) => {
  const partyName = `Calendar Party ${Date.now()}`;

  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await createParty(page, { name: partyName, visibility: "Private" });

  const partyPath = new URL(page.url()).pathname;
  const invitePath = await page.locator("#invite-link").inputValue();

  // Date poll with two options.
  await page.getByRole("link", { name: "Polls" }).click();
  await page.getByRole("link", { name: "New poll" }).click();
  await page.getByLabel("Date 1").fill("2027-05-10");
  await page.getByLabel("Date 2").fill("2027-05-17");
  await page.getByRole("button", { name: "Create poll" }).click();
  await expect(page.getByRole("heading", { name: "Date poll" })).toBeVisible();

  // A guest joins and votes for the first date.
  const guestContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const guestPage = await guestContext.newPage();
  await signUp(guestPage, { prefix: "guest", fullName: "Guest Person" });
  await guestPage.goto(invitePath);
  await guestPage.getByRole("button", { name: "Join party" }).click();
  await guestPage.getByRole("link", { name: "Polls" }).click();
  await guestPage.getByRole("link", { name: /Date poll/ }).click();
  await guestPage.getByRole("radio", { name: "Mon, 10 May 2027" }).check();
  await guestPage.getByRole("button", { name: "Save vote" }).click();
  await expect(guestPage.getByText(/You voted for Mon, 10 May 2027/)).toBeVisible();

  // The organizer confirms it.
  await page.goto(`${partyPath}/polls`);
  await page.getByRole("link", { name: /Date poll/ }).click();
  await page.getByRole("button", { name: "Close poll and confirm winner" }).click();
  await expect(page.getByText("This is the party's confirmed date.")).toBeVisible();

  // The calendar lists it and marks the day.
  await page.goto("/calendar?month=2027-05");
  await expect(page.getByText("Confirmed in May 2027")).toBeVisible();
  await expect(page.getByText("Mon, 10 May 2027").first()).toBeVisible();
  await expect(page.locator(`div[title="${partyName}"]`)).toBeVisible();

  // The party page's change icon opens the settled poll, where revoting starts.
  await page.goto(partyPath);
  await page.getByRole("link", { name: "Change date" }).click();
  await expect(page.getByRole("heading", { name: "Date poll" })).toBeVisible();
  await page.getByRole("button", { name: "Reopen date poll" }).click();
  await expect(page.getByRole("heading", { name: "Date poll · round 2" })).toBeVisible();

  await page.goto("/calendar?month=2027-05");
  await expect(page.getByText("Nothing confirmed this month.")).toBeVisible();
  await expect(page.locator(`div[title="${partyName}"]`)).toHaveCount(0);

  // Members revote, the organizer confirms the new winner.
  await guestPage.goto(`${partyPath}/polls`);
  await guestPage.getByRole("link", { name: /Date poll/ }).click();
  await guestPage.getByRole("radio", { name: "Mon, 17 May 2027" }).check();
  await guestPage.getByRole("button", { name: "Save vote" }).click();
  await expect(guestPage.getByText(/You voted for Mon, 17 May 2027/)).toBeVisible();

  await page.goto(`${partyPath}/polls`);
  await page.getByRole("link", { name: /Date poll/ }).click();
  await page.getByRole("button", { name: "Close poll and confirm winner" }).click();
  await expect(page.getByText("This is the party's confirmed date.")).toBeVisible();

  await page.goto("/calendar?month=2027-05");
  await expect(page.getByText("Mon, 17 May 2027").first()).toBeVisible();

  await guestContext.close();
});
