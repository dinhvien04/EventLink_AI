import { test, expect } from "@playwright/test";
test("missing page has localized recovery and a working home link", async ({
  page,
}) => {
  const response = await page.goto("/missing-sprint5");
  expect(response?.status()).toBe(404);
  await expect(page.locator("h1")).toHaveText("Không tìm thấy trang", {
    timeout: 2000,
  });
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await page.getByRole("link", { name: "Back to discovery" }).click();
  await expect(page.locator("#stage-headline")).toBeVisible();
});
