import { expect, test } from "@playwright/test";
import model from "../public/commercehub-model.json";

test("keeps the storefront available and swaps in fresh content after retry", async ({ page }) => {
  let attempts = 0;
  let upstreamRecovered = false;
  await page.route("**/commercehub-model.json", async (route) => {
    attempts += 1;
    if (!upstreamRecovered) {
      await route.fulfill({ status: 500 });
    } else {
      await route.fulfill({
        json: { ...model, messages: { ...model.messages, "meta.title": "Refreshed storefront" } },
      });
    }
  });
  await page.goto("/");
  await expect(page.locator(".store-page")).toHaveAttribute(
    "data-mode",
    process.env.NEXT_PUBLIC_IS_MOCK === "false" ? "live" : "mock",
  );
  await expect(page.getByRole("heading", { name: "Daybreak Coffee" })).toBeVisible();
  const banner = page.locator(".content-model-banner");
  await expect(banner.getByRole("status")).toHaveText(model.messages["content.fallback"]);
  const initialAttempts = attempts;
  upstreamRecovered = true;
  await banner.getByRole("button", { name: model.messages["content.retry"] }).press("Enter");
  await expect(page).toHaveTitle("Refreshed storefront");
  await expect(banner).toHaveCount(0);
  expect(attempts).toBe(initialAttempts + 1);
});
