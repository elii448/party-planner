import { expect, type Page, test } from "@playwright/test";

import { createParty, signUp } from "./helpers";

/**
 * Holds every RSC payload the page asks for until `release()` is called.
 *
 * The pending bar is optimistic over the router transition, so holding the data
 * request keeps it on screen for as long as the test needs. Releasing in a
 * `finally` matters: a failed assertion must not leave a navigation stuck.
 */
async function holdRscPayload(page: Page): Promise<() => void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route(/[?&]_rsc=/, async (route) => {
    await held;
    await route.continue().catch(() => {});
  });

  return release;
}

test("a soft navigation shows the pending bar inside the tapped nav link", async ({ page }) => {
  await signUp(page);

  const release = await holdRscPayload(page);
  try {
    await page.getByRole("link", { name: "Calendar" }).click();
    // Inside the anchor: `useLinkStatus` only reports the status of the nearest Link.
    await expect(page.locator('a[href="/calendar"] [data-pending="true"]')).toBeVisible();
  } finally {
    release();
  }

  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  await expect(page).toHaveURL(/\/calendar$/);
});

test("a poll card shows the pending bar inside its own anchor", async ({ page }) => {
  await signUp(page, { prefix: "poll" });
  await createParty(page, { name: `Pending Party ${Date.now()}`, visibility: "Private" });
  const partyPath = new URL(page.url()).pathname;

  await page.getByRole("link", { name: "Create date poll" }).click();
  await page.getByLabel("Date 1").fill("2027-05-10");
  await page.getByLabel("Date 2").fill("2027-05-17");
  await page.getByRole("button", { name: "Create poll" }).click();
  await expect(page.getByRole("heading", { name: "Date poll" })).toBeVisible();
  const pollPath = new URL(page.url()).pathname;

  // The poll list is a server component; the bar arrives as a client child of the card Link.
  await page.goto(`${partyPath}/polls`);
  const release = await holdRscPayload(page);
  try {
    await page.locator(`a[href="${pollPath}"]`).click();
    await expect(
      page.locator(`a[href="${pollPath}"] [data-pending="true"]`),
    ).toBeVisible();
  } finally {
    release();
  }

  await expect(page).toHaveURL(new RegExp(`${pollPath}$`));
});
