import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // nodemailer resolves its transport modules at runtime; keep it unbundled.
  serverExternalPackages: ["nodemailer"],

  // The E2E suite drives the dev server through 127.0.0.1 while Next serves
  // assets for localhost; name both so dev-only cross-origin warnings stay quiet.
  allowedDevOrigins: ["127.0.0.1", "localhost"],

  // A reset link puts a live capability in the URL path. Keep it out of caches and
  // out of any Referer header a third party could read.
  async headers() {
    return [
      {
        source: "/reset-password/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },

  // The dev-tools button floats over the header's top-right corner and swallows
  // pointer events aimed at "Sign out" whenever the dev server has just
  // recompiled. Playwright sets this so E2E runs are deterministic; `pnpm dev`
  // and `pnpm dev:debug` keep the indicator.
  ...(process.env.NEXT_DISABLE_DEV_INDICATORS === "1" ? { devIndicators: false as const } : {}),
};

export default nextConfig;
