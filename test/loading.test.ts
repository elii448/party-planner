import { readFileSync } from "node:fs";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Loading from "@/app/(app)/loading";
import { PageSkeleton, Skeleton } from "@/components/skeleton";

const loadingSource = readFileSync(
  new URL("../src/app/(app)/loading.tsx", import.meta.url),
  "utf8",
);

const appNavSource = readFileSync(
  new URL("../src/components/app-nav.tsx", import.meta.url),
  "utf8",
);

const pollsPageSource = readFileSync(
  new URL("../src/app/(app)/parties/[id]/polls/page.tsx", import.meta.url),
  "utf8",
);

/** Number of matches, so "exactly one" can be asserted rather than "present". */
function count(haystack: string, pattern: RegExp): number {
  const global = new RegExp(pattern.source, `${pattern.flags.replace(/g/g, "")}g`);
  return haystack.match(global)?.length ?? 0;
}

/** Every `<Link>…</Link>` element in a source file, in document order. */
function links(source: string): string[] {
  return source.match(/<Link\b[\s\S]*?<\/Link>/g) ?? [];
}

/** The opening tag of one element, attributes included. */
function openingTag(element: string): string {
  return element.slice(0, element.indexOf(">") + 1);
}

const pageMarkup = renderToStaticMarkup(createElement(PageSkeleton));

describe("PageSkeleton", () => {
  it("announces one polite status region", () => {
    expect(count(pageMarkup, /role="status"/)).toBe(1);
    expect(count(pageMarkup, /aria-live="polite"/)).toBe(1);
    // A live region that is still busy when it unmounts may never announce, so
    // the status must not carry aria-busy.
    expect(pageMarkup).not.toContain("aria-busy");
  });

  it("says what is loading once, to screen readers only", () => {
    expect(count(pageMarkup, /Loading page/)).toBe(1);
    expect(pageMarkup).toMatch(/class="sr-only"[^>]*>\s*Loading page/);
  });

  it("renders a pulsing token-coloured placeholder that respects reduced motion", () => {
    expect(pageMarkup).toContain("animate-pulse");
    expect(pageMarkup).toContain("motion-reduce:animate-none");
    expect(pageMarkup).toContain("bg-surface-muted");
    // The visual blocks are decorative: the status text is the only announcement.
    expect(pageMarkup).toMatch(/aria-hidden="true"/);
  });

  it("stays generic so it fits every (app) route", () => {
    expect(pageMarkup).not.toMatch(/Parties|Calendar|Roulettes|Account|Polls/);
  });
});

describe("Skeleton primitive", () => {
  it("takes its size from the caller and keeps the shared surface", () => {
    const markup = renderToStaticMarkup(createElement(Skeleton, { className: "h-4 w-10" }));

    expect(markup).toContain("h-4 w-10");
    expect(markup).toContain("animate-pulse");
    expect(markup).toContain("bg-surface-muted");
    expect(markup).toContain("rounded");
  });
});

describe("(app) loading route", () => {
  it("renders exactly the shared page skeleton", () => {
    expect(renderToStaticMarkup(createElement(Loading))).toBe(pageMarkup);
  });

  it("is a server-only re-export with no data or client dependencies", () => {
    expect(loadingSource).toContain("export default");
    expect(loadingSource).toContain("@/components/skeleton");
    expect(loadingSource).not.toContain("@/server/");
    expect(loadingSource).not.toContain("use client");
    expect(loadingSource).not.toContain("next/headers");
  });
});

describe("pending wiring", () => {
  it("puts the bar and the positioning inside the bottom-nav anchor", () => {
    // `useLinkStatus` silently returns { pending: false } outside a <Link>, so the
    // bar must be inside the anchor and the anchor must be the positioned box.
    const [navLink, ...rest] = links(appNavSource);
    expect(rest).toHaveLength(0);
    expect(openingTag(navLink!)).toContain("relative");
    expect(navLink!).toContain("<LinkPending");
    // One template serves all four destinations.
    expect(count(appNavSource, /href: "\//)).toBe(4);
  });

  it("puts the bar and the positioning inside the poll card anchor only", () => {
    const [card, back] = links(pollsPageSource);

    expect(openingTag(card!)).toContain("relative");
    expect(card!).toContain("<LinkPending");
    // The back link is a plain text link: no bar, no positioning needed.
    expect(back!).not.toContain("<LinkPending");
    expect(openingTag(back!)).not.toContain("relative");
  });
});
