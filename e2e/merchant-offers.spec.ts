import { expect, test } from "@playwright/test";
import model from "../public/commercehub-model.json";

test("validates, saves and reopens a merchant offer against the selected API", async ({ page }) => {
  const title = "Synthetic browser offer";
  await page.goto("/");
  await expect(page.locator(".store-page")).toHaveAttribute(
    "data-mode",
    process.env.NEXT_PUBLIC_IS_MOCK === "false" ? "live" : "mock",
  );
  const role = page.locator("#synthetic-role");
  await expect(role).toBeEnabled();
  await role.selectOption("MERCHANT");
  const workspace = page.getByRole("region", { name: model.messages["offers.title"] });
  const save = workspace.getByRole("button", { name: model.messages["offers.saveDraft"] });
  await save.click();
  await expect(workspace.getByRole("alert")).toHaveText(model.messages["offers.validation.requiredFields"]);

  await workspace.getByLabel(model.messages["offers.field.sku"]).fill("BROWSER-OFFER");
  const offerTitle = workspace.getByLabel(model.messages["offers.field.title"]);
  await offerTitle.fill(title);
  await save.click();
  await expect(workspace.getByRole("status")).toHaveText(
    model.messages["offers.savedAnnouncement"].replace("{{title}}", title),
  );
  const offer = workspace.locator("article").filter({ has: page.getByRole("heading", { name: title }) });
  await expect(offer).toContainText(model.messages["offers.state.DRAFT"]);
  await workspace.getByRole("button", { name: model.messages["offers.newOffer"] }).click();
  await expect(offerTitle).toBeEmpty();
  await offer.getByRole("button", { name: model.messages["offers.editAction"] }).click();
  await expect(offerTitle).toHaveValue(title);
});
