import { resolve } from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // `tsconfig.json` keeps `jsx: "preserve"` for Next, so Vitest needs the plugin
  // to compile the `.tsx` modules the render tests import.
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    environment: "node",
    // One Postgres database is shared by the suite; keep files from interleaving.
    fileParallelism: false,
    setupFiles: ["./test/setup.ts"],
    globalSetup: ["./test/global-setup.ts"],
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
  },
});
