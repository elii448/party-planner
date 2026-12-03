/**
 * Theme preference: a pure, dependency-free description of the three palettes.
 *
 * Kept out of `src/server/` on purpose — this file is imported by the root
 * layout (server) AND by the client switch, so it must stay free of
 * React/Prisma/`next/*` imports, exactly like the rest of `src/lib/`.
 */

export const THEMES = ["light", "medium", "dark"] as const;

export type Theme = (typeof THEMES)[number];

/** The mode used when the cookie is missing or not one of `THEMES`. */
export const DEFAULT_THEME: Theme = "light";

/** Name of the preference cookie. Not HttpOnly: the switch writes it in the browser. */
export const THEME_COOKIE = "pp_theme";

/** One year, in seconds. A preference should outlive the 30-day session. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const THEME_META: Record<
  Theme,
  { label: string; themeColor: string; colorScheme: "light" | "dark" }
> = {
  light: { label: "Light", themeColor: "#4f46e5", colorScheme: "light" },
  medium: { label: "Medium", themeColor: "#efe6d8", colorScheme: "light" },
  dark: { label: "Dark", themeColor: "#101217", colorScheme: "dark" },
};

const THEME_SET: ReadonlySet<string> = new Set(THEMES);

/**
 * Narrows an untrusted value (a cookie is user input) to a known theme.
 * Uses an allow-list, so prototype keys like `__proto__` are rejected.
 */
export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && THEME_SET.has(value);
}

/** Reads a `pp_theme` cookie value; anything unrecognised falls back to the default. */
export function parseThemeCookie(value: string | null | undefined): Theme {
  return isTheme(value) ? value : DEFAULT_THEME;
}

/**
 * Builds the browser cookie string for `document.cookie`.
 * No HttpOnly: the preference is not a secret and the switch must write it.
 */
export function serializeThemeCookie(theme: Theme, options: { secure?: boolean } = {}): string {
  const flags = [
    "Path=/",
    `Max-Age=${THEME_COOKIE_MAX_AGE}`,
    "SameSite=Lax",
    options.secure ? "Secure" : null,
  ].filter(Boolean);

  return [`${THEME_COOKIE}=${theme}`, ...flags].join("; ");
}
