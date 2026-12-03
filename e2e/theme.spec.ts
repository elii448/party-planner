import { expect, test } from "@playwright/test";

import { E2E_BASE_URL, signUp } from "./helpers";

/** Matches the server-rendered <html> tag, before any client code runs. */
const htmlTheme = (theme: string) => new RegExp(`<html[^>]*data-theme="${theme}"`);

test.describe("colour theme", () => {
  test("server renders the theme named by the pp_theme cookie", async ({ page }) => {
    for (const theme of ["light", "medium", "dark"]) {
      const response = await page.request.get("/login", {
        headers: { cookie: `pp_theme=${theme}` },
      });

      expect(response.ok()).toBeTruthy();
      expect(await response.text()).toMatch(htmlTheme(theme));
    }

    const missing = await page.request.get("/login");
    expect(await missing.text()).toMatch(htmlTheme("light"));

    const garbage = await page.request.get("/login", {
      headers: { cookie: "pp_theme=neon" },
    });
    expect(await garbage.text()).toMatch(htmlTheme("light"));
  });

  test("first paint is already dark with JavaScript disabled", async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: E2E_BASE_URL,
      javaScriptEnabled: false,
    });
    await context.addCookies([{ name: "pp_theme", value: "dark", url: E2E_BASE_URL }]);
    const page = await context.newPage();

    await page.goto("/login");

    // No script ran: this is the server's first paint, so nothing can flash.
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#101217");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(16, 18, 23)");

    await context.close();
  });

  test("the switch repaints, writes the cookie, and survives a reload", async ({
    page,
    context,
  }) => {
    await signUp(page);

    await page.getByRole("radio", { name: "Dark" }).check();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(16, 18, 23)");

    const cookie = (await context.cookies()).find((item) => item.name === "pp_theme");
    expect(cookie?.value).toBe("dark");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(16, 18, 23)");

    // A display preference belongs to the browser, not to the session.
    // Clicked programmatically: in dev the Next.js indicator floats over the
    // header's top-right corner and would swallow a real pointer click.
    await page
      .getByRole("button", { name: "Sign out" })
      .evaluate((element) => (element as HTMLButtonElement).click());

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("each theme is a distinct palette with its own color-scheme", async ({ page }) => {
    await signUp(page);

    const seen: string[] = [];
    for (const mode of ["Light", "Medium", "Dark"]) {
      await page.getByRole("radio", { name: mode }).check();

      const background = await page
        .locator("body")
        .evaluate((element) => getComputedStyle(element).backgroundColor);
      const colorScheme = await page
        .locator("html")
        .evaluate((element) => getComputedStyle(element).colorScheme);

      seen.push(`${background} ${colorScheme}`);
    }

    expect(new Set(seen).size).toBe(3);
    expect(seen[0]).toContain("rgb(248, 250, 252)");
    expect(seen[1]).toContain("rgb(239, 230, 216)");
    expect(seen[2]).toContain("rgb(16, 18, 23)");
    expect(seen[0]).toContain("light");
    expect(seen[2]).toContain("dark");
  });

  test("the switch fits the 390 px header without horizontal overflow", async ({ page }) => {
    await signUp(page);

    await expect(page.getByRole("radio")).toHaveCount(3);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    const segment = await page.getByRole("radio", { name: "Light" }).boundingBox();
    expect(segment?.width).toBeGreaterThanOrEqual(24);
    expect(segment?.height).toBeGreaterThanOrEqual(24);

    // The header must not merely avoid scrolling: it must fit inside the viewport.
    const viewport = page.viewportSize()!;
    for (const name of ["Light", "Dark"]) {
      const box = (await page.getByRole("radio", { name }).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    }

    const signOut = (await page.getByRole("button", { name: "Sign out" }).boundingBox())!;
    expect(signOut.x + signOut.width).toBeLessThanOrEqual(viewport.width);
  });

  test("the auth shell hosts the switch without overlapping the card", async ({ page }) => {
    await page.goto("/login");

    const group = page.getByRole("group", { name: "Colour theme" });
    await expect(group).toBeVisible();

    const switchBox = await group.boundingBox();
    const buttonBox = await page.getByRole("button", { name: "Log in" }).boundingBox();

    expect(switchBox).not.toBeNull();
    expect(buttonBox).not.toBeNull();
    expect(switchBox!.y + switchBox!.height).toBeLessThan(buttonBox!.y);
  });

  test("each theme exposes its own focus colour", async ({ page }) => {
    await signUp(page);

    const expected: Record<string, string> = {
      Light: "#6366f1",
      Medium: "#4338ca",
      Dark: "#a5b4fc",
    };

    for (const [mode, color] of Object.entries(expected)) {
      await page.getByRole("radio", { name: mode }).check();

      const token = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--pp-focus").trim(),
      );
      expect(token).toBe(color);
    }
  });
});
