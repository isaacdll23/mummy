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
  await page.fill("[name=name]", "Check exports");
  await page.fill("[name=instructions]", "Check every exported symbol.");
  await page
    .locator(
      "form:has(input[name=instructions], textarea[name=instructions]) button[type=submit]",
    )
    .click();
  await expect(page).toHaveURL(/profiles$/);
  await expect(page.getByText("Check exports").first()).toBeVisible();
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
