import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const baseURL = "http://127.0.0.1:3199";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "npm start",
    url: baseURL + "/health/ready",
    env: {
      MUMMY_URL: baseURL,
      HOST: "127.0.0.1",
      PORT: "3199",
      MUMMY_BOOTSTRAP_TOKEN: "test-only-bootstrap-token-123",
      MUMMY_DATA: mkdtempSync(join(tmpdir(), "mummy-browser-")),
      MUMMY_SECRET: randomBytes(32).toString("hex"),
      GITHUB_APP_ID: "",
      GITHUB_PRIVATE_KEY: "",
      GITHUB_WEBHOOK_SECRET: "",
    },
  },
});
