import { test, expect } from "@playwright/test";

// LifeOS runs without Supabase keys in these tests, so it uses its built-in demo mode
// (data is stored in the browser only).

// Before every test: switch the app to English so the texts are easy to find.
test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: "lifeos_lang", value: "en", url: "http://localhost:3100" }]);
});

test("without Supabase keys, the app shows the setup page", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/setup/);
  await expect(page.getByRole("heading", { name: "Supabase is not configured" })).toBeVisible();
});

test("the demo button opens the onboarding", async ({ page }) => {
  await page.goto("/setup");

  await page.getByRole("button", { name: "Try it without an account (demo)" }).click();

  await expect(page).toHaveURL(/\/onboarding/);
  await expect(page.getByRole("heading", { name: "Welcome to LifeOS" })).toBeVisible();
});

test("a new user can finish the onboarding", async ({ page }) => {
  await page.goto("/setup");
  await page.getByRole("button", { name: "Try it without an account (demo)" }).click();
  await expect(page.getByRole("heading", { name: "Welcome to LifeOS" })).toBeVisible();

  await page.getByLabel("Your name").fill("Test User");

  // The wizard has 7 steps: click "Next" 6 times, then finish.
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await page.getByRole("button", { name: "Start using LifeOS" }).click();

  await expect(page).toHaveURL(/\/checkin/);
});

test("after the onboarding, a reload does not start it again", async ({ page }) => {
  await page.goto("/setup");
  await page.getByRole("button", { name: "Try it without an account (demo)" }).click();
  await expect(page.getByRole("heading", { name: "Welcome to LifeOS" })).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await page.getByRole("button", { name: "Start using LifeOS" }).click();
  await expect(page).toHaveURL(/\/checkin/);

  await page.reload();

  await expect(page).toHaveURL(/\/checkin/);
  await expect(page.getByRole("heading", { name: "Welcome to LifeOS" })).not.toBeVisible();
});
test("the Back button is disabled on the first step", async({page})=> {
  await page.goto("/setup");
  await page.getByRole("button", {name: "Try it without an account (demo)"}).click();
  await expect(page.getByRole("heading", {name: "Welcome to LifeOS"})).toBeVisible();
  await expect(page.getByRole("button", {name: "Previous", exact: true})). toBeDisabled();
});
  
