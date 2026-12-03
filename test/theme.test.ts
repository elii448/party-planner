import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  DEFAULT_THEME,
  THEME_COOKIE,
  THEME_META,
  THEMES,
  parseThemeCookie,
  serializeThemeCookie,
} from "@/lib/theme";

const CSS = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

const THEME_BLOCKS = [":root", '[data-theme="medium"]', '[data-theme="dark"]'] as const;

/** Reads the `--pp-*` declarations of one CSS block. */
function tokens(selector: string): Record<string, string> {
  const pattern = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`);
  const body = CSS.match(pattern)?.[1];

  if (body === undefined) throw new Error(`globals.css is missing the ${selector} block`);

  const found: Record<string, string> = {};
  for (const declaration of body.split(";")) {
    const [name, value] = declaration.split(":");
    if (name?.trim().startsWith("--pp-") && value) found[name.trim()] = value.trim();
  }
  return found;
}

/** The `--color-*` declarations of the `@theme inline` block. */
function colorDeclarations(): string[] {
  const themeBlock = CSS.match(/@theme inline\s*\{([^}]*)\}/)?.[1];
  if (themeBlock === undefined) throw new Error("globals.css is missing the @theme block");

  return themeBlock
    .split(";")
    .map((declaration) => declaration.trim())
    .filter((declaration) => declaration.startsWith("--color-"));
}

/** WCAG 2.1 relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("theme cookie parsing", () => {
  it("falls back to the default for a missing or unusable cookie", () => {
    for (const value of [undefined, null, "", " ", "neon", "__proto__", "constructor", "DARK"]) {
      expect(parseThemeCookie(value)).toBe(DEFAULT_THEME);
    }
  });

  it("accepts exactly the three supported themes", () => {
    expect(THEMES).toEqual(["light", "medium", "dark"]);
    for (const theme of THEMES) {
      expect(parseThemeCookie(theme)).toBe(theme);
    }
  });
});

describe("theme cookie serialisation", () => {
  it("writes a year-long, root-scoped, lax cookie", () => {
    const cookie = serializeThemeCookie("dark");

    expect(cookie).toContain(`${THEME_COOKIE}=dark`);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=31536000");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toContain("HttpOnly");
    expect(cookie).not.toContain("Secure");
  });

  it("adds Secure only when asked", () => {
    expect(serializeThemeCookie("medium", { secure: true })).toContain("Secure");
  });
});

describe("theme metadata", () => {
  it("maps every theme to a distinct theme colour and a color-scheme", () => {
    const colors = THEMES.map((theme) => THEME_META[theme].themeColor);

    expect(new Set(colors).size).toBe(THEMES.length);
    expect(THEME_META.medium.colorScheme).toBe("light");
    expect(THEME_META.dark.colorScheme).toBe("dark");
    for (const theme of THEMES) {
      expect(THEME_META[theme].themeColor).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("keeps the browser theme colour in sync with the palette", () => {
    // The meta colour is a literal in theme.ts; if the palette moves, this fails
    // rather than silently desyncing the mobile browser chrome.
    for (const theme of THEMES) {
      expect(CSS, `themeColor for ${theme} is not in globals.css`).toContain(
        THEME_META[theme].themeColor,
      );
    }
  });
});

describe("theme tokens in globals.css", () => {
  it("defines the same token set in every theme block", () => {
    const light = Object.keys(tokens(":root")).sort();

    expect(light.length).toBeGreaterThanOrEqual(20);
    expect(Object.keys(tokens('[data-theme="medium"]')).sort()).toEqual(light);
    expect(Object.keys(tokens('[data-theme="dark"]')).sort()).toEqual(light);
  });

  it("exposes every token through @theme and maps only declared tokens", () => {
    const declared = new Set(Object.keys(tokens(":root")));
    const declarations = colorDeclarations();
    const mapped = declarations.map((declaration) => declaration.match(/var\((--pp-[a-z-]+)\)/)![1]);

    for (const declaration of declarations) {
      expect(declaration).toMatch(/^--color-[a-z-]+:\s*var\(--pp-[a-z-]+\)$/);
    }

    // A token with no `--color-*` mapping yields no utility; a mapping pointing
    // at a token that no block declares resolves to nothing.
    expect(new Set(mapped).size).toBe(mapped.length);
    for (const token of mapped) {
      expect(declared, `@theme maps undeclared ${token}`).toContain(token);
    }
    for (const token of declared) {
      expect(mapped, `${token} has no utility mapping`).toContain(token);
    }
  });

  it("keeps body and secondary text at WCAG AA in every theme", () => {
    for (const selector of THEME_BLOCKS) {
      const vars = tokens(selector);
      for (const ink of ["--pp-ink", "--pp-ink-muted"]) {
        for (const background of ["--pp-page", "--pp-surface"]) {
          expect(
            contrast(vars[ink], vars[background]),
            `${selector} ${ink} on ${background}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("keeps the focus ring visible against page and surface", () => {
    for (const selector of THEME_BLOCKS) {
      const vars = tokens(selector);
      for (const background of ["--pp-page", "--pp-surface"]) {
        expect(
          contrast(vars["--pp-focus"], vars[background]),
          `${selector} focus on ${background}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("palette migration", () => {
  it("leaves no raw palette utility anywhere in src", () => {
    // A missed class renders fine in light mode and breaks in dark, so the
    // migration is enforced mechanically rather than by review.
    const raw =
      /\b(bg|text|border|divide|ring|accent|outline|fill|stroke|from|to|via)-(white|black|slate|gray|zinc|neutral|stone|indigo|emerald|rose|amber|sky|blue|green|red|yellow|purple|pink|teal|cyan|lime|orange|violet|fuchsia)-?[0-9]{0,3}\b/;

    const offenders = sourceFiles("src").flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) => (raw.test(line) ? [`${file}:${index + 1}`] : [])),
    );

    expect(offenders).toEqual([]);
  });

  it("keeps focus indicators at full opacity", () => {
    // A translucent ring composites toward the background: `ring-focus/40`
    // lands near 2:1 and fails the 3:1 the token itself passes.
    const offenders = sourceFiles("src").flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) => (/ring-focus\/\d+/.test(line) ? [`${file}:${index + 1}`] : [])),
    );

    expect(offenders).toEqual([]);
  });
});
