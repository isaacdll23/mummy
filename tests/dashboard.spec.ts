import { createServer } from "node:http";
import { once } from "node:events";
import { test, expect } from "@playwright/test";
test("first run, create a profile, pause and sign back in", async ({
  page,
}) => {
  const password = "mummy-test-password";
  await page.goto("/");
  await expect(page).toHaveURL(/setup$/);
  await page.fill("[name=token]", "test-only-bootstrap-token-123");
  await page.fill("[name=password]", password);
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/3199\/$/);
  await expect(
    page.getByRole("heading", { name: "Review inbox" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Profiles", exact: true }).click();
  await expect(page).toHaveURL(/profiles$/);
  await page.goto("/profiles/new");
  await expect(
    page.getByRole("button", { name: "Create profile" }),
  ).toBeDisabled();
  await page.selectOption("[name=threshold]", "high");
  await expect(page.locator("#severity-help")).toContainText("High and higher");
  await page.fill("[name=cap]", "0");
  await expect(page.locator("#cap-help")).toContainText("Summary only");
  await page.fill("[name=name]", "Check exports");
  await page.fill("[name=instructions]", "Check every exported symbol.");
  await page
    .locator(
      "form:has(input[name=instructions], textarea[name=instructions]) button[type=submit]",
    )
    .click();
  await expect(page).toHaveURL(/profiles$/);
  await expect(page.getByText("Check exports").first()).toBeVisible();
  await page.getByText("Check exports", { exact: true }).click();
  await expect(page.locator("[name=threshold]")).toHaveValue("high");
  await expect(page.locator("[name=cap]")).toHaveValue("0");
  await page.fill("[name=cap]", "3");
  await page.getByRole("button", { name: "Save new revision" }).click();
  await expect(page.getByText("3 inline comments")).toBeVisible();
  await page.goto("/providers/new");
  await expect(
    page.getByRole("heading", { name: "OpenCode Go setup" }),
  ).toBeVisible();
  await page.route("**/api/go-models", (route) =>
    route.fulfill({ json: { models: ["demo-chat"] } }),
  );
  await page.fill("[name=key]", "synthetic");
  await page.getByRole("button", { name: "Load models" }).click();
  await page.selectOption("[name=model]", "demo-chat");
  await page.getByRole("button", { name: /Custom/ }).click();
  await expect(page.locator("[name=key]")).toHaveValue("");
  await page.fill("[name=endpoint]", "http://127.0.0.1:1/v1");
  await page.fill("[name=model]", "demo-model");
  await page.getByRole("button", { name: "Test and save" }).click();
  await expect(page.getByRole("alert")).toContainText("could not reach");
  await expect(page.locator("[name=model]")).toHaveValue("demo-model");
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    const choice =
      body.tool_choice === "required"
        ? {
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              tool_calls: [
                {
                  id: "demo",
                  function: {
                    name: "read_file",
                    arguments: JSON.stringify({
                      path: "demo.ts",
                      revision: "head",
                    }),
                  },
                },
              ],
            },
          }
        : {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                summary: "OK",
                complete: true,
                requirementsMet: true,
                reviewedPaths: ["demo.ts"],
                findings: [],
              }),
            },
          };
    res.end(JSON.stringify({ choices: [choice] }));
  });
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("Missing test port");
    await page.fill("[name=endpoint]", "http://127.0.0.1:" + addr.port + "/v1");
    await page.getByRole("button", { name: "Test and save" }).click();
    await expect(page.getByRole("status")).toContainText("valid sample review");
    await page
      .getByRole("link", { name: /Manage.*$/ })
      .first()
      .click();
    await page.getByRole("button", { name: "Retest connection" }).click();
    await expect(page.getByRole("status")).toContainText("valid sample review");
  } finally {
    server.close();
  }
  await page.goto("/settings");
  await page.locator("form:has([value=pause]) button").click();
  await page.locator("form:has([value=logout]) button").last().click();
  await expect(page).toHaveURL(/login$/);
  await page.fill("[name=password]", password);
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/3199\/$/);
  await page.setViewportSize({ width: 375, height: 760 });
  for (const path of [
    "/",
    "/profiles/new",
    "/providers",
    "/providers/new",
    "/reviews",
    "/repositories",
    "/settings",
  ]) {
    await page.goto(path);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
  }
});
