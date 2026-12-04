import { expect, type Page } from "@playwright/test";

export const E2E_BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";

let counter = 0;

/** Unique usernames keep runs from colliding when the E2E database is reused. */
export function uniqueUsername(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter}`;
}

export async function signUp(
  page: Page,
  options: {
    prefix?: string;
    fullName?: string;
    password?: string;
    /** Keep the auto-opened tour on screen (e2e/tour.spec.ts). */
    keepTour?: boolean;
  } = {},
): Promise<{ username: string; password: string; email: string }> {
  const username = uniqueUsername(options.prefix ?? "guest");
  const password = options.password ?? "password123";
  const email = `${username}@example.test`;

  await page.goto("/signup");
  await page.getByLabel("Full name").fill(options.fullName ?? "Guest Person");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/parties$/);

  // A new account auto-opens the tour. Close it so callers start on the party
  // list; the tour spec opts out to drive the real overlay.
  if (!options.keepTour) {
    const tour = page.getByRole("region", { name: "Guided tour" });
    if (await tour.count()) {
      await tour.getByRole("button", { name: "Close" }).click();
    }
  }

  return { username, password, email };
}

export async function createParty(
  page: Page,
  options: {
    name: string;
    details?: string;
    visibility?: "Private" | "Public";
    joinPolicy?: "Open join" | "Approval required";
  },
): Promise<void> {
  await page.goto("/parties");
  await page.getByRole("link", { name: "New party" }).click();
  await expect(page).toHaveURL(/\/parties\/new$/);

  await page.getByLabel("Party name").fill(options.name);
  if (options.details) {
    await page.getByLabel("Details (optional)").fill(options.details);
  }

  if (options.visibility) {
    await page.getByRole("radio", { name: new RegExp(`^${options.visibility}`) }).check();
  }
  if (options.joinPolicy) {
    await page
      .getByRole("radio", { name: new RegExp(`^${options.joinPolicy}`) })
      .check();
  }

  await page.getByRole("button", { name: "Create party" }).click();
  await expect(page).toHaveURL(/\/parties\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { name: options.name, level: 1 })).toBeVisible();
}
