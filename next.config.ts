import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The E2E suite drives the dev server through 127.0.0.1 while Next serves
  // assets for localhost; name both so dev-only cross-origin warnings stay quiet.
  allowedDevOrigins: ["127.0.0.1", "localhost"],

  // The dev-tools button floats over the header's top-right corner and swallows
  // pointer events aimed at "Sign out" whenever the dev server has just
  // recompiled. Playwright sets this so E2E runs are deterministic; `pnpm dev`
  // and `pnpm dev:debug` keep the indicator.
  ...(process.env.NEXT_DISABLE_DEV_INDICATORS === "1" ? { devIndicators: false as const } : {}),
};

export default nextConfig;
