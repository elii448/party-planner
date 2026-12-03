import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, createParty, signUp } from "./helpers";

test("a date poll settles and confirms the party date", async ({ page, browser }) => {
  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await createParty(page, {
    name: `Date Poll Party ${Date.now()}`,
    visibility: "Private",
  });

  const partyPath = new URL(page.url()).pathname;
  const invitePath = await page.locator("#invite-link").inputValue();

  // The organizer creates the party's one date poll.
  await page.getByRole("link", { name: "Polls" }).click();
  await expect(page.getByRole("heading", { name: "Polls", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "New poll" }).click();
  await page.getByLabel("Date 1").fill("2027-05-10");
  await page.getByLabel("Date 2").fill("2027-05-17");
  await page.getByRole("button", { name: "Create poll" }).click();
  await expect(page.getByRole("heading", { name: "Date poll" })).toBeVisible();

  // A guest joins and votes, then changes the vote.
  const guestContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const guestPage = await guestContext.newPage();
  await signUp(guestPage, { prefix: "guest", fullName: "Guest Person" });
  await guestPage.goto(invitePath);
  await guestPage.getByRole("button", { name: "Join party" }).click();
  await guestPage.getByRole("link", { name: "Polls" }).click();
  await guestPage.getByRole("link", { name: /Date poll/ }).click();

  await guestPage.getByRole("radio", { name: "Mon, 17 May 2027" }).check();
  await guestPage.getByRole("button", { name: "Save vote" }).click();
  await expect(guestPage.getByText(/You voted for Mon, 17 May 2027/)).toBeVisible();

  await guestPage.getByRole("radio", { name: "Mon, 10 May 2027" }).check();
  await guestPage.getByRole("button", { name: "Update vote" }).click();
  await expect(guestPage.getByText(/You voted for Mon, 10 May 2027/)).toBeVisible();

  // Members cannot see the tally while the poll is open.
  await expect(guestPage.getByText("Live results (organizers only)")).toHaveCount(0);

  // The organizer sees live results and closes the poll.
  await page.goto(`${partyPath}/polls`);
  await page.getByRole("link", { name: /Date poll/ }).click();
  await expect(page.getByText("Live results (organizers only)")).toBeVisible();
  await page.getByRole("button", { name: "Close poll and confirm winner" }).click();
  await expect(page.getByText("This is the party's confirmed date.")).toBeVisible();
  await expect(page.getByText(/Mon, 10 May 2027 · winner/)).toBeVisible();

  // The party now shows the confirmed date.
  await page.goto(partyPath);
  await expect(page.getByText("Mon, 10 May 2027").first()).toBeVisible();

  // The guest sees the result once the poll is closed.
  await guestPage.goto(`${partyPath}/polls`);
  await guestPage.getByRole("link", { name: /Date poll/ }).click();
  await expect(guestPage.getByText("This is the party's confirmed date.")).toBeVisible();

  await guestContext.close();
});

test("a tied poll needs the organizer to pick a winner", async ({ page, browser }) => {
  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await createParty(page, {
    name: `Tie Poll Party ${Date.now()}`,
    visibility: "Private",
  });

  const partyPath = new URL(page.url()).pathname;
  const invitePath = await page.locator("#invite-link").inputValue();

  // Place poll.
  await page.getByRole("link", { name: "Polls" }).click();
  await page.getByRole("link", { name: "New poll" }).click();
  await page.getByRole("radio", { name: /^Place poll/ }).check();
  await page.getByLabel("Option 1").fill("The garden");
  await page.getByLabel("Option 2").fill("The park");
  await page.getByRole("button", { name: "Create poll" }).click();
  await expect(page.getByRole("heading", { name: "Place poll" })).toBeVisible();

  // The organizer votes for the park.
  await page.getByRole("radio", { name: "The park" }).check();
  await page.getByRole("button", { name: "Save vote" }).click();
  await expect(page.getByText(/You voted for The park/)).toBeVisible();

  // The guest joins and votes for the garden: a 1-1 tie.
  const guestContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const guestPage = await guestContext.newPage();
  await signUp(guestPage, { prefix: "guest", fullName: "Guest Person" });
  await guestPage.goto(invitePath);
  await guestPage.getByRole("button", { name: "Join party" }).click();
  await guestPage.getByRole("link", { name: "Polls" }).click();
  await guestPage.getByRole("link", { name: /Place poll/ }).click();
  await guestPage.getByRole("radio", { name: "The garden" }).check();
  await guestPage.getByRole("button", { name: "Save vote" }).click();
  await expect(guestPage.getByText(/You voted for The garden/)).toBeVisible();

  // The organizer sees the tie and picks the garden.
  await page.goto(`${partyPath}/polls`);
  await page.getByRole("link", { name: /Place poll/ }).click();
  await expect(page.getByText("It's a tie")).toBeVisible();
  await page.getByRole("button", { name: "Pick this" }).first().click();
  await expect(page.getByText("This is the party's confirmed place.")).toBeVisible();

  await page.goto(partyPath);
  await expect(page.getByText("The garden").first()).toBeVisible();

  await guestContext.close();
});
