import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, signUp } from "./helpers";

test("the tour opens for a new account and walks the real screens", async ({ page }) => {
  await signUp(page, { prefix: "tour", keepTour: true });

  const tour = page.getByRole("region", { name: "Guided tour" });
  await expect(tour).toBeVisible();
  await expect(tour.getByText("Step 1 of 9")).toBeVisible();
  await expect(tour.getByRole("heading", { name: "Your parties" })).toBeVisible();

  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByText("Step 2 of 9")).toBeVisible();
  await expect(page).toHaveURL(/\/parties\/new$/);
  await expect(tour.getByRole("heading", { name: "Set up a party" })).toBeVisible();

  // Step 3 needs a party: it explains itself instead of navigating into a 404.
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByText("Step 3 of 9")).toBeVisible();
  await expect(tour).toContainText("Once you create or join a party");
  await expect(page).toHaveURL(/\/parties\/new$/);
});

test("closing keeps the place and the permanent entry resumes it", async ({ page }) => {
  await signUp(page, { prefix: "tourclose", keepTour: true });
  const tour = page.getByRole("region", { name: "Guided tour" });

  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByText("Step 2 of 9")).toBeVisible();

  await tour.getByRole("button", { name: "Close" }).click();
  await expect(tour).toHaveCount(0);

  await page.goto("/parties");
  await page.reload();
  await expect(page.getByRole("region", { name: "Guided tour" })).toHaveCount(0);

  await page.getByRole("button", { name: "Take the tour" }).click();
  await expect(page.getByRole("region", { name: "Guided tour" })).toContainText(
    "Step 2 of 9",
  );
});

test("progress follows the account into a second browser context", async ({
  page,
  browser,
}) => {
  const { username, password } = await signUp(page, {
    prefix: "touraccount",
    keepTour: true,
  });
  const tour = page.getByRole("region", { name: "Guided tour" });

  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByText("Step 2 of 9")).toBeVisible();
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByText("Step 3 of 9")).toBeVisible();
  await tour.getByRole("button", { name: "Close" }).click();

  const other = await browser.newContext({
    baseURL: E2E_BASE_URL,
    viewport: { width: 390, height: 844 },
  });
  const otherPage = await other.newPage();

  await otherPage.goto("/login");
  await otherPage.getByLabel("Username").fill(username);
  await otherPage.getByLabel("Password", { exact: true }).fill(password);
  await otherPage.getByRole("button", { name: "Log in" }).click();
  await expect(otherPage).toHaveURL(/\/parties$/);
  await expect(otherPage.getByRole("region", { name: "Guided tour" })).toHaveCount(0);

  await otherPage.getByRole("button", { name: "Take the tour" }).click();
  await expect(otherPage.getByRole("region", { name: "Guided tour" })).toContainText(
    "Step 3 of 9",
  );

  await other.close();
});

test("finishing stops the auto-open and a replay starts at the first step", async ({
  page,
}) => {
  await signUp(page, { prefix: "tourfinish", keepTour: true });
  const tour = page.getByRole("region", { name: "Guided tour" });

  for (let step = 1; step < 9; step += 1) {
    await tour.getByRole("button", { name: "Next" }).click();
    await expect(tour.getByText(`Step ${step + 1} of 9`)).toBeVisible();
  }

  await expect(tour.getByRole("button", { name: "Finish" })).toBeVisible();
  await tour.getByRole("button", { name: "Finish" }).click();
  await expect(tour).toHaveCount(0);

  await page.goto("/parties");
  await page.reload();
  await expect(page.getByRole("region", { name: "Guided tour" })).toHaveCount(0);

  await page.getByRole("button", { name: "Take the tour" }).click();
  await expect(page.getByRole("region", { name: "Guided tour" })).toContainText(
    "Step 1 of 9",
  );
});
