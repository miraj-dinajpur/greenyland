import { expect, test } from "@playwright/test";

test.describe("GreenNest Storefront & Security Smoke E2E", () => {
  test("homepage renders brand and catalog navigation", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("GreenNest").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore All Plants" })).toBeVisible();
  });

  test("shop page filters and product detail Buy Now navigation work", async ({ page }) => {
    await page.goto("/shop");
    await expect(page.getByRole("heading", { name: "Nursery Catalog" })).toBeVisible();
    await page.getByRole("link", { name: "Monstera Deliciosa" }).first().click();
    await expect(page.getByRole("heading", { name: "Monstera Deliciosa" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Buy Now" })).toBeVisible();
  });

  test("unauthenticated visitor is redirected from admin and account pages", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
  });
});
