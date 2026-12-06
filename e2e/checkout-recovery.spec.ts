import { expect, test } from "@playwright/test";
import model from "../public/commercehub-model.json";

test("recovers a committed checkout after the browser loses its reply", async ({ page }) => {
  const requests: { key: string; body: string | null }[] = [];
  const replies: { status: number; id: string; duplicate: boolean }[] = [];
  await page.route("**/api/v1/orders", async (route) => {
    const request = route.request();
    requests.push({ key: request.headers()["idempotency-key"], body: request.postData() });
    const response = await route.fetch();
    const body = await response.json();
    replies.push({ status: response.status(), id: body.order.orderId, duplicate: body.duplicate });
    if (requests.length === 1) await route.abort();
    else await route.fulfill({ response });
  });
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto("/");
  await expect(page.locator(".store-page")).toHaveAttribute(
    "data-mode",
    process.env.NEXT_PUBLIC_IS_MOCK === "false" ? "live" : "mock",
  );
  await page.getByRole("button", { name: "Add Daybreak Coffee to bag" }).click();
  await page.getByRole("button", { name: /Bag 1/ }).click();
  const checkout = page.getByRole("button", { name: /Continue to checkout/ });
  await expect(checkout).toBeEnabled();
  await checkout.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: model.messages["checkout.title"] });
  const placeOrder = dialog.getByRole("button", { name: model.messages["checkout.placeOrder"] });
  await expect(placeOrder).toBeVisible();
  await placeOrder.focus();
  await page.keyboard.press("Enter");
  const checkStatus = dialog.getByRole("button", { name: model.messages["checkout.checkOrderStatus"] });
  await expect(checkStatus).toBeFocused();
  await expect(dialog.getByRole("status")).toHaveText(model.messages["checkout.outcome.unknown"]);
  await expect(page.locator("dialog.receipt-dialog")).not.toBeVisible();

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    const buttonSize = await checkStatus.boundingBox();
    expect(buttonSize?.height).toBeGreaterThanOrEqual(44);
    expect(buttonSize?.width).toBeGreaterThanOrEqual(44);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: model.messages["receipt.title"] })).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  expect(replies[0]).toMatchObject({ status: 201, duplicate: false });
  expect(replies[1]).toEqual({ status: 200, id: replies[0].id, duplicate: true });
});
