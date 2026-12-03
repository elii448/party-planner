import { cache } from "react";
import { cookies } from "next/headers";

import { THEME_COOKIE, parseThemeCookie, type Theme } from "@/lib/theme";

/**
 * The theme for the current request, read once from the `pp_theme` cookie and
 * shared by the root layout and `generateViewport` (hence `cache`).
 *
 * This is a deliberate, documented exception to the rule that only `auth.ts`
 * and `access.ts` touch Next request APIs — see `docs/CODEMAP.md`. The value is
 * user input, so it is narrowed through `parseThemeCookie`, never trusted.
 */
export const getTheme = cache(async (): Promise<Theme> => {
  const store = await cookies();
  return parseThemeCookie(store.get(THEME_COOKIE)?.value);
});
