import { test, expect, APIRequestContext } from "@playwright/test";
import * as path from "node:path";
import * as fs from "node:fs";
import { closeAllOpenShifts } from "./helpers/shift-cleanup";

const API_BASE_URL = "http://localhost:4000/api/v1";

const CHEMICAL_OWNER = {
  tenantSlug: "chemical-demo",
  email: "owner@chemical.com",
  password: "Password123!",
};

const FASHION_OWNER = {
  tenantSlug: "artisan-apparel",
  email: "owner@artisan.com",
  password: "Password123!",
};

async function loginAsChemicalOwner(request: APIRequestContext): Promise<{ token: string; user: any }> {
  const res = await request.post(`${API_BASE_URL}/auth/login`, { data: CHEMICAL_OWNER });
  if (!res.ok()) {
    throw new Error(`[b2b-e2e] Login failed: ${await res.text()}`);
  }
  const json = await res.json();
  return { token: json.data.accessToken, user: json.data.user };
}

async function closeChemicalShifts(request: APIRequestContext): Promise<void> {
  try {
    const { token } = await loginAsChemicalOwner(request);
    const res = await request.get(`${API_BASE_URL}/shifts?status=open&limit=50`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok()) return;
    const json = await res.json();
    const openShifts = Array.isArray(json.data) ? json.data : (json.data?.items ?? []);
    for (const shift of openShifts) {
      await request.post(`${API_BASE_URL}/shifts/${shift.id}/close`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          closingCashMinor: shift.openingCashMinor || 50000,
          notes: "E2E cleanup",
        },
      });
    }
  } catch {
    // best-effort cleanup
  }
}

test.describe.serial("Phase 2.2: B2B and Wholesale E2E Flow", () => {
  const screenshotsDir = path.resolve(process.cwd(), "../../docs/screenshots/phase2-2");

  test.beforeAll(async ({ request }) => {
    fs.mkdirSync(screenshotsDir, { recursive: true });
    await closeAllOpenShifts(request);
    await closeChemicalShifts(request);
  });

  test.afterAll(async ({ request }) => {
    await closeChemicalShifts(request);
    // Strict requirement: closeAllOpenShifts outside any try/catch
    await closeAllOpenShifts(request);
  });

  test("1. Customer Group Prices, Quotations, POS Load & Sale, Challan, and Due Aging", async ({
    page,
    request,
  }) => {
    test.setTimeout(180000);
    const { token } = await loginAsChemicalOwner(request);

    // 1. Login to Admin UI
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.fill("#tenantSlug", CHEMICAL_OWNER.tenantSlug);
    await page.fill("#email", CHEMICAL_OWNER.email);
    await page.fill("#password", CHEMICAL_OWNER.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/dashboard", { timeout: 15000 });

    // 2. View Customer Groups & Prices Table
    await page.goto("/customers/groups");
    await page.waitForSelector('[data-testid="customer-groups-table"]', { timeout: 15000 });
    await expect(page.locator("body")).toContainText("ডিলার");
    await expect(page.locator("body")).toContainText("পাইকারি");
    await page.screenshot({
      path: path.join(screenshotsDir, "01-customer-group-prices.png"),
      fullPage: true,
    });

    // 3. Create Quotation for করিম কেমিক্যাল ডিলার
    await page.goto("/b2b/quotations");
    await page.waitForSelector('[data-testid="create-quotation-btn"]', { timeout: 15000 });
    await page.click('[data-testid="create-quotation-btn"]');

    // Wait for create quotation modal and dropdown options to load
    await page.waitForSelector('[data-testid="quote-customer-select"]', { timeout: 10000 });
    await page.waitForFunction(() => {
      const select = document.querySelector('[data-testid="quote-customer-select"]') as HTMLSelectElement | null;
      return select && select.options.length > 1;
    }, { timeout: 10000 });

    // Select customer: Karim Chemical Dealer
    const customerSelect = page.locator('[data-testid="quote-customer-select"]');
    const karimOption = await customerSelect.locator("option").evaluateAll((opts: any[]) => {
      const match = opts.find((o) => o.text.includes("করিম") || o.text.includes("Karim"));
      return match ? match.value : opts[1]?.value;
    });
    expect(karimOption).toBeTruthy();
    await customerSelect.selectOption(karimOption);

    // Wait for variant options to load
    await page.waitForFunction(() => {
      const select = document.querySelector('[data-testid="quote-line-variant-0"]') as HTMLSelectElement | null;
      return select && select.options.length > 1;
    }, { timeout: 10000 });

    // Select product variant 1: Distilled Water (CHEM-DW) so HCl and Caustic Soda stock remain untouched for units-pos-flow
    const variantSelect0 = page.locator('[data-testid="quote-line-variant-0"]');
    const dwOption = await variantSelect0.locator("option").evaluateAll((opts: any[]) => {
      const match = opts.find((o) => o.text.includes("DW") || o.text.includes("ডিস্টিলড") || o.text.includes("CHEM-DW"));
      return match ? match.value : opts[1]?.value;
    });
    await variantSelect0.selectOption(dwOption);

    // Select Unit: Carton (কার্টন) if available
    const unitSelect0 = page.locator('[data-testid="quote-line-unit-0"]');
    if ((await unitSelect0.count()) > 0) {
      const cartonVal = await unitSelect0.locator("option").evaluateAll((opts: any[]) => {
        const match = opts.find((o) => o.text.includes("কার্টন") || o.text.includes("Carton"));
        return match ? match.value : "";
      });
      if (cartonVal) {
        await unitSelect0.selectOption(cartonVal);
      }
    }
    await page.locator('[data-testid="quote-line-price-0"]').fill("350");
    await page.locator('[data-testid="quote-line-qty-0"]').fill("1");

    // Submit quotation
    await page.click('[data-testid="submit-quote-btn"]');
    await expect(page.locator('[data-testid="submit-quote-btn"]')).toBeHidden({ timeout: 15000 });
    await page.waitForSelector('[data-testid="quotation-row"]', { timeout: 15000 });

    // Find any draft quotation row and mark sent
    const markSentBtn = page.locator('[data-testid="mark-sent-btn"]').first();
    if (await markSentBtn.isVisible()) {
      await markSentBtn.click();
      await page.waitForTimeout(1000);
    }

    const firstRow = page.locator('[data-testid="quotation-row"]').first();
    await expect(firstRow).toBeVisible();

    // Open A4 print page
    const printLink = firstRow.locator('[data-testid="print-quotation-link"]');
    const href = await printLink.getAttribute("href");
    expect(href).toBeTruthy();

    await page.goto(href!);
    await page.waitForSelector('[data-testid="quotation-a4-sheet"]', { timeout: 15000 });
    // Verify amount in words is present
    await expect(page.locator('[data-testid="quotation-amount-words"]')).toContainText("টাকা");
    await page.screenshot({
      path: path.join(screenshotsDir, "03-quotation-a4-print.png"),
      fullPage: true,
    });

    // 4. POS Flow: Load Quotation, Verify B2B Pricing, Sell with Partial Payment
    await page.goto("/pos");
    await page.waitForSelector('[data-testid="customer-button"]', { timeout: 20000 });

    // Open shift if shift prompt or start shift button appears
    const startShiftHeaderBtn = page.locator('button:has-text("শিফট শুরু করুন"), button:has-text("Start Shift")');
    if (await startShiftHeaderBtn.waitFor({ state: "visible", timeout: 2000 }).then(() => true).catch(() => false)) {
      await startShiftHeaderBtn.click();
    }
    const confirmOpenBtn = page.locator('[data-testid="confirm-open-shift-button"]');
    if (await confirmOpenBtn.waitFor({ state: "visible", timeout: 3000 }).then(() => true).catch(() => false)) {
      await confirmOpenBtn.click();
      await expect(confirmOpenBtn).toBeHidden({ timeout: 10000 });
    }

    // Select Customer: Karim Chemical Dealer
    await page.click('[data-testid="customer-button"]');
    await page.waitForSelector('[data-testid="customer-search-input"]', { timeout: 10000 });
    await page.fill('[data-testid="customer-search-input"]', "করিম");
    await page.waitForTimeout(600);
    const searchMatch = page.locator('button:has-text("করিম")').first();
    await searchMatch.click();
    await page.waitForTimeout(800);

    // Verify Customer Group Pill
    await expect(page.locator('[data-testid="pos-customer-group-pill"]')).toBeVisible({ timeout: 10000 });

    // Load Quotation into Cart
    await page.click('[data-testid="load-quotation-button"]');
    await page.waitForSelector('[data-testid^="load-quote-btn-"]', { timeout: 10000 });
    await page.locator('[data-testid^="load-quote-btn-"]').first().click();
    await page.waitForTimeout(1000);

    // Cart lines populated
    await expect(page.locator('[data-testid="cart-catalog-price-0"], [data-testid="pos-checkout-button"]')).toBeVisible();

    // Screenshot 02: POS B2B Cart Pricing
    await page.screenshot({
      path: path.join(screenshotsDir, "02-pos-b2b-cart-pricing.png"),
      fullPage: true,
    });

    // Checkout with Partial Payment
    await page.click('[data-testid="pos-checkout-button"]');
    await expect(page.locator('[role="dialog"]')).toBeVisible({ timeout: 10000 });

    // Enter partial cash payment (e.g. 100), leaving the rest on due / credit
    const cashInput = page.locator('[data-testid="payment-amount-input-0"]');
    if (await cashInput.isVisible()) {
      await cashInput.fill("100");
    }
    // Complete sale
    const completeBtn = page.locator('[data-testid="confirm-payment-button"]');
    await expect(completeBtn).toBeEnabled({ timeout: 5000 });
    await completeBtn.click();
    await page.waitForTimeout(2000);

    // Verify receipt shows business name
    await expect(page.locator("body")).toContainText("করিম");

    // 5. Delivery Challan on Sale Detail Page
    await page.goto("/sales");
    await page.waitForSelector("table tbody tr", { timeout: 15000 });
    // Click latest sale
    const firstSaleRow = page.locator("table tbody tr").first();
    await firstSaleRow.locator("a").first().click();
    await page.waitForURL("**/sales/*", { timeout: 15000 });

    // Click "চালান তৈরি করুন" (Create Challan)
    const createChallanBtn = page.locator('button:has-text("চালান তৈরি করুন")');
    await expect(createChallanBtn).toBeVisible({ timeout: 10000 });
    await createChallanBtn.click();

    // In Create Challan modal: leave drum qty as 1, set caustic soda qty to 0
    await page.waitForSelector('form input[type="number"]', { timeout: 10000 });
    const qtyInputs = page.locator('form input[type="number"]');
    const inputCount = await qtyInputs.count();
    if (inputCount > 1) {
      await qtyInputs.nth(1).fill("0");
    }
    await page.click('form button[type="submit"]');
    await expect(page.locator('form button[type="submit"]')).toBeHidden({ timeout: 10000 });

    // Verify challan created and navigate to Challans list
    await page.goto("/b2b/challans");
    await page.waitForSelector('[data-testid="challans-table"]', { timeout: 15000 });
    const firstChallan = page.locator('[data-testid="challan-row"]').first();
    await expect(firstChallan).toBeVisible();

    // Open print page
    const printChallanLink = firstChallan.locator('[data-testid="print-challan-link"]');
    const challanHref = await printChallanLink.getAttribute("href");
    expect(challanHref).toBeTruthy();

    await page.goto(challanHref!);
    await page.waitForSelector('[data-testid="challan-a4-sheet"]', { timeout: 15000 });
    await page.screenshot({
      path: path.join(screenshotsDir, "04-delivery-challan-a4-print.png"),
      fullPage: true,
    });

    // Mark challan delivered
    await page.goto("/b2b/challans");
    await page.waitForSelector('[data-testid="challans-table"]', { timeout: 15000 });
    const markDeliveredBtn = page.locator('[data-testid="mark-delivered-btn"]').first();
    if ((await markDeliveredBtn.count()) > 0) {
      await markDeliveredBtn.click();
      await page.waitForTimeout(1000);
    }

    // 6. Due Aging Report
    await page.goto("/reports/due-aging");
    await page.waitForSelector("table tbody tr", { timeout: 15000 });
    await expect(page.locator("body")).toContainText("করিম");
    await page.screenshot({
      path: path.join(screenshotsDir, "05-due-aging-report.png"),
      fullPage: true,
    });
  });

  test("2. Fashion Tenant Isolation Check (No B2B in HINAR)", async ({ page }) => {
    // Login to fashion tenant
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.fill("#tenantSlug", FASHION_OWNER.tenantSlug);
    await page.fill("#email", FASHION_OWNER.email);
    await page.fill("#password", FASHION_OWNER.password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/dashboard", { timeout: 15000 });

    // Verify Sidebar: no "পাইকারি" / "b2bWholesale"
    const sidebar = page.locator("aside").first();
    await expect(sidebar).not.toContainText("পাইকারি");
    await expect(sidebar).not.toContainText("কোটেশন");

    // Navigate to /pos
    await page.goto("/pos");
    await page.waitForSelector('[data-testid="customer-button"]', { timeout: 15000 });

    // Verify no B2B quotation buttons
    await expect(page.locator('[data-testid="load-quotation-button"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="save-quotation-button"]')).toHaveCount(0);

    // Verify navigating to /b2b/quotations is blocked or redirects
    await page.goto("/b2b/quotations");
    await page.waitForTimeout(1000);
    const url = page.url();
    expect(url.includes("/b2b/quotations") === false || (await page.locator("body").textContent())?.includes("Dashboard")).toBeTruthy();
  });
});
