"use client";

import { useId, useState } from "react";
import type { ReactElement } from "react";

import { cn } from "@/components/ui";
import { THEMES, THEME_META, serializeThemeCookie, type Theme } from "@/lib/theme";

type IconProps = { className?: string };

function SunIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function DimIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function MoonIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
    </svg>
  );
}

const ICONS: Record<Theme, (props: IconProps) => ReactElement> = {
  light: SunIcon,
  medium: DimIcon,
  dark: MoonIcon,
};

/**
 * Repaints without a round trip and remembers the choice.
 *
 * The root layout is not re-rendered on client-side navigation, so the server
 * cannot repaint `<html>` on its own; every styled byte is CSS driven by
 * `data-theme`, which is why setting the attribute is enough. The cookie is
 * then re-read on the next full request, so the first paint stays correct.
 */
function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.cookie = serializeThemeCookie(theme, {
    secure: window.location.protocol === "https:",
  });

  const themeColor = document.querySelector('meta[name="theme-color"]');
  themeColor?.setAttribute("content", THEME_META[theme].themeColor);
}

export function ThemeSwitch({
  initialTheme,
  className,
}: {
  initialTheme: Theme;
  className?: string;
}) {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const groupName = useId();

  return (
    <fieldset className={cn("m-0 min-w-0 border-0 p-0", className)}>
      <legend className="sr-only">Colour theme</legend>
      <div className="inline-flex divide-x divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {THEMES.map((value) => {
          const Icon = ICONS[value];
          return (
            <label
              key={value}
              className="relative flex h-8 w-8 cursor-pointer items-center justify-center text-ink-subtle transition hover:bg-surface-muted has-[:checked]:bg-brand-soft has-[:checked]:text-brand-text has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-focus"
            >
              <input
                type="radio"
                name={groupName}
                value={value}
                checked={theme === value}
                onChange={() => {
                  setTheme(value);
                  applyTheme(value);
                }}
                aria-label={THEME_META[value].label}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              <Icon className="pointer-events-none h-4 w-4" />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
