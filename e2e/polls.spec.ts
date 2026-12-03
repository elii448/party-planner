import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, createParty, signUp } from "./helpers";

test("a date poll is created from the date row and settles", async ({ page, browser }) => {
  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await createParty(page, {
    name: `Date Poll Party ${Date.now()}`,
    visibility: "Private",
  });

  const partyPath = new URL(page.url()).pathname;
  const invitePath = await page.locator("#invite-link").inputValue();

  // The date row is the entry point, and it starts a date poll with the type preselected.
  await page.getByRole("link", { name: "Create date poll" }).click();
  await expect(page.getByRole("heading", { name: "New poll" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Date poll/ })).toBeChecked();

  await page.getByLabel("Date 1").fill("2027-05-10");
  await page.getByLabel("Date 2").fill("2027-05-17");
  await page.getByRole("button", { name: "Create poll" }).click();
  await expect(page.getByRole("heading", { name: "Date poll" })).toBeVisible();

  const pollPath = new URL(page.url()).pathname;

  // While the poll is running, the date row links straight to it.
  await page.goto(partyPath);
  await expect(page.getByRole("link", { name: "Create date poll" })).toHaveAttribute(
    "href",
    pollPath,
  );

  // A guest joins; members still see plain "Not settled yet" and no controls.
  const guestContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const guestPage = await guestContext.newPage();
  await signUp(guestPage, { prefix: "guest", fullName: "Guest Person" });
  await guestPage.goto(invitePath);
  await guestPage.getByRole("button", { name: "Join party" }).click();

  await expect(guestPage.getByText("Not settled yet").first()).toBeVisible();
  for (const name of [
    "Create date poll",
    "Create place poll",
    "Change date",
    "Change place",
  ]) {
    await expect(guestPage.getByRole("link", { name })).toHaveCount(0);
  }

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
  await expect(
    guestPage.getByText("Results stay hidden until the organizer closes the poll."),
  ).toBeVisible();

  // The organizer sees the live tally and closes it; the party date is confirmed.
  await page.goto(`${partyPath}/polls`);
  await page.getByRole("link", { name: /Date poll/ }).click();
  await expect(page.getByText("Live results (organizers only)")).toBeVisible();
  await page.getByRole("button", { name: "Close poll and confirm winner" }).click();
  await expect(page.getByText("This is the party's confirmed date.")).toBeVisible();

  // The date row shows the value plus the organizer's change icon.
  await page.goto(partyPath);
  await expect(page.getByText("Mon, 10 May 2027").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Change date" })).toBeVisible();

  // The polls page only lists active polls now.
  await page.goto(`${partyPath}/polls`);
  await expect(page.getByText("No active polls")).toBeVisible();
  await expect(page.getByRole("link", { name: /Date poll/ })).toHaveCount(0);
  await expect(page.getByText("Completed")).toHaveCount(0);

  // A member sees the confirmed value, no controls, and can still open the closed poll.
  await guestPage.goto(partyPath);
  await expect(guestPage.getByText("Mon, 10 May 2027").first()).toBeVisible();
  await expect(guestPage.getByRole("link", { name: "Change date" })).toHaveCount(0);
  await guestPage.goto(pollPath);
  await expect(guestPage.getByText("This is the party's confirmed date.")).toBeVisible();

  await guestContext.close();
});

test("a place poll is created from the place row and repolled from the pencil", async ({
  page,
}) => {
  await signUp(page, { prefix: "host", fullName: "Host Person" });
  await createParty(page, {
    name: `Place Poll Party ${Date.now()}`,
    visibility: "Private",
  });

  const partyPath = new URL(page.url()).pathname;

  await page.getByRole("link", { name: "Create place poll" }).click();
  await expect(page.getByRole("heading", { name: "New poll" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Place poll/ })).toBeChecked();

  await page.getByLabel("Option 1").fill("The garden");
  await page.getByLabel("Option 2").fill("The park");
  await page.getByRole("button", { name: "Create poll" }).click();
  await expect(page.getByRole("heading", { name: "Place poll" })).toBeVisible();
  const firstPollPath = new URL(page.url()).pathname;

  // While the poll is running, the place row links straight to it.
  await page.goto(partyPath);
  await expect(page.getByRole("link", { name: "View place poll" })).toHaveAttribute(
    "href",
    firstPollPath,
  );
  await page.goto(firstPollPath);

  await page.getByRole("radio", { name: "The garden" }).check();
  await page.getByRole("button", { name: "Save vote" }).click();
  await page.getByRole("button", { name: "Close poll and confirm winner" }).click();
  await expect(page.getByText("This is the party's confirmed place.")).toBeVisible();

  // The confirmed place gets a pencil that starts a fresh poll ("repoll").
  await page.goto(partyPath);
  await expect(page.getByText("The garden").first()).toBeVisible();
  await page.getByRole("link", { name: "Change place" }).click();
  await expect(page.getByRole("heading", { name: "New poll" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Place poll/ })).toBeChecked();

  await page.getByLabel("Option 1").fill("The park");
  await page.getByLabel("Option 2").fill("The hall");
  await page.getByRole("button", { name: "Create poll" }).click();
  await expect(page.getByRole("heading", { name: "Place poll" })).toBeVisible();

  await page.getByRole("radio", { name: "The park" }).check();
  await page.getByRole("button", { name: "Save vote" }).click();
  await page.getByRole("button", { name: "Close poll and confirm winner" }).click();
  await expect(page.getByText("This is the party's confirmed place.")).toBeVisible();

  await page.goto(partyPath);
  await expect(page.getByText("The park").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Change place" })).toBeVisible();

  // The previous poll stays readable, but no longer claims to be the current place.
  await page.goto(firstPollPath);
  await expect(page.getByText("The garden").first()).toBeVisible();
  await expect(page.getByText("A later poll has since replaced this winner.")).toBeVisible();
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
