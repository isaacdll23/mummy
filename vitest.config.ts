import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      enabled: true,
      provider: "v8",
      include: [
        "app/.server/**/*.{ts,js,mjs}",
        "app/{health,webhook,go-models}.ts",
        "app/page.tsx",
        "server/**/*.{ts,js,mjs}",
      ],
      reporter: ["text", "html", "json-summary"],
      thresholds: { lines: 70, functions: 70, statements: 70, branches: 70 },
    },
  },
});
