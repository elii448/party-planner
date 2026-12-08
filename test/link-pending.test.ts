import { readFileSync } from "node:fs";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PendingBar } from "@/components/link-pending";

const source = readFileSync(
  new URL("../src/components/link-pending.tsx", import.meta.url),
  "utf8",
);

const pending = renderToStaticMarkup(createElement(PendingBar, { pending: true }));
const idle = renderToStaticMarkup(createElement(PendingBar, { pending: false }));

describe("PendingBar", () => {
  it("is a decorative, absolutely positioned bar in both states", () => {
    for (const markup of [pending, idle]) {
      expect(markup).toContain('aria-hidden="true"');
      expect(markup).toContain("bg-brand");
      expect(markup).toContain("pointer-events-none");
      expect(markup).toContain("absolute");
      expect(markup).toContain("inset-x-");
      expect(markup).toContain("bottom-");
    }

    expect(pending).toContain('data-pending="true"');
    expect(idle).toContain('data-pending="false"');
  });

  it("pulses only while the navigation is pending", () => {
    expect(pending).toContain("animate-pulse");
    expect(pending).toContain("motion-reduce:animate-none");
    expect(pending).not.toContain("opacity-0");
  });

  it("hides itself when the navigation is idle", () => {
    expect(idle).toContain("opacity-0");
    expect(idle).not.toContain("animate-pulse");
  });
});

describe("link-pending module", () => {
  it("is the client component that reads the link status", () => {
    expect(source).toContain('"use client"');
    expect(source).toContain('from "next/link"');
    expect(source).toContain("useLinkStatus");
    expect(source).toContain("export function LinkPending");
  });
});
