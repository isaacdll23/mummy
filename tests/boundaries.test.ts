import { parseSync } from "oxc-parser";
import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
it("keeps decision logic independent of infrastructure and UI", () => {
  const file = "app/.server/policy.ts";
  const { module, errors } = parseSync(file, readFileSync(file, "utf8"));
  expect(errors).toEqual([]);
  const runtimeImports = module.staticImports
    .filter((i) => !i.entries.length || i.entries.some((e) => !e.isType))
    .map((i) => i.moduleRequest.value);
  expect(
    runtimeImports.filter((name) => !["zod", "minimatch"].includes(name)),
  ).toEqual([]);
  expect(module.dynamicImports).toEqual([]);
});
