import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    exclude: [...configDefaults.exclude, "e2e/**", "provider-smoke/**"],
    coverage: {
      // Generated from the live database; correctness is checked by regeneration and DB tests.
      exclude: ["src/lib/supabase/database.types.ts", "src/**/*.d.ts"],
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      thresholds: {
        branches: 78,
        functions: 90,
        lines: 88,
        statements: 85,
      },
    },
    environment: "node",
  },
});
