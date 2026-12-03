import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The E2E suite drives the dev server through 127.0.0.1 while Next serves
  // assets for localhost; name both so dev-only cross-origin warnings stay quiet.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
