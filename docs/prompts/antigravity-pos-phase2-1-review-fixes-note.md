Prompt for Antigravity: Phase 2.1 review fixes
Copy everything below the line into Antigravity.

Review checked Phase 2.1 (units), from af35b9d to 33865c7. CI for 33865c7 (run 46100830876) is green:

test: 163 passed (9.7m);
smoke-prod: restarts=0;
load-check: scenario 1 p95 132 ms, scenario 3 salesCount 50000/50000.
The Section 0.1 fixes in af35b9d (run 46034887615, green) are accepted.

Review found 5 bugs, 2 small bugs and 2 process gaps. This is about 4 to 5 hours of work. Do it unattended, top to bottom. Do not start Phase 2.2.

All rules still apply:

CI results only from scripts/ci-status.cjs output, or from the public jobs and annotations API, pasted as they are;
each CI line in the form - CI: `<sha>` → run `<id>` → <status> <conclusion>;
never skip, add retries, fixme, or a longer blind timeout;
every number and output block must be copied from real command output;
wait about 12 minutes after a push, then check at most once every 5 minutes;
never delete or rewrite earlier lines in docs/overnight-log.md. Only add new lines at the end;
add files by name. Never use git add . or git add -A. Restore docs/screenshots with git restore docs/screenshots before each commit, unless this note asks for a screenshot;
run every new or changed spec locally, and pass, before you push it. Do not use CI to find out whether a spec works;
three failed CI fix attempts on one test means BLOCKED. Log it with the run URLs and the test name, and stop. In Phase 2.1 the units E2E failed 10 CI runs in a row. That must not happen again.
Save this text as docs/prompts/antigravity-pos-phase2-1-review-fixes-note.md in your first commit. Log the work under ### Phase 2.1 review fixes at the end of docs/overnight-log.md.

1. Bugs
1.1 Unit fields pass when the units module is off
The Phase 2.1 prompt says: when the module is not active, a request that sends any productUnitId returns 403 MODULE_DISABLED. Today only product create and update check this. These accept a productUnitId from a tenant whose units module is off:

sale create and offline sync, in sales.service.ts;
purchase order create, in purchase-orders.service.ts;
goods receipt create, in goods-receipts.service.ts;
exchange new lines, in exchanges.service.ts;
barcode create with productUnitId, if it does not check yet.
Fix:

In each place, if any line has a productUnitId, check modulesService.isModuleActiveForTenant(tenantId, "units") once per request. If it is false, throw 403 { code: "MODULE_DISABLED" } with the same Bangla message the guard uses.
Do the check only when a line has a productUnitId, so the fashion sale path does no extra query. Do not slow down load-check scenario 1.
Offline sync exception: an offline sale that has a productUnitId and was made while the module was on, but syncs after the platform or owner turned it off, must still be accepted. Do not reject a sale the customer already paid for. Save it with the unit as it is in the database and add a SaleReviewFlag with flag MODULE_DISABLED_AT_SYNC and a clear Bangla reason. Only online sales get the 403.
1.2 Purchasing accepts a unit of another product
purchase-orders.service.ts (around line 60) and goods-receipts.service.ts (around line 117) load the unit by id and tenant, but never check that unit.productId equals the line variant's productId. A caustic soda line with the HCl drum unit (factor 200) would add 200 times the stock.

Fix:

Load the variant for every line that has a productUnitId. If unit.productId !== variant.productId, return 400 UNIT_PRODUCT_MISMATCH, with the same Bangla message as in sales.service.ts.
In resolveReceiptItem, when the line comes from a purchase order item, check that poItem.variantId equals the line's variantId. If not, return 400 PO_ITEM_VARIANT_MISMATCH. Load the PO item with tenantId in the where too.
Load the variants and units for all lines in one query each, not one query per line inside the loop.
Use the product's baseUnit as unitName when there is no unit, in both files. Today the PO path does this, but check the GRN path when there is no PO item too.
1.3 Exchange new lines skip every unit check
In exchanges.service.ts around line 292:

an unknown productUnitId is ignored and the line is sold at factor 1 and base price;
a unit of another product, an inactive unit, or a unit that is not a sale unit is accepted;
allowDecimalQty is not checked;
the derived price uses Math.round(Number(priceMinor) * factor), not computeUnitDerivedPriceMinor;
unitName defaults to "pcs", not the product's baseUnit.
Fix: move the unit resolution in sales.service.ts (unit lookup, product match, active sale unit, override or derived price, baseQuantity, decimal check) into one shared helper, for example resolveSaleLineUnit() in a new file apps/api/src/modules/sales/sale-line-unit.helper.ts. Use it in both sales and exchanges, with the same error codes: UNIT_NOT_FOUND, UNIT_PRODUCT_MISMATCH, UNIT_NOT_ACTIVE_FOR_SALE, DECIMAL_QTY_NOT_ALLOWED. Exchanges are always online, so no offline exception there.

1.4 Damaged return loss report mixes units
reports.service.ts around line 780 computes the loss as saleItem.unitCostMinor × Math.round(ri.quantity). unitCostMinor is per base unit, but ri.quantity is in the sale unit. One damaged drum is counted as the loss of 1 liter, not 200. Math.round also turns 2.5 kg into 3.

Fix:

Use ri.baseQuantity for the loss and for the damaged units count. Do not round it. Keep the money in poisha, rounded half up once per line.
Search every report in reports.service.ts for quantity used with unitCostMinor, costMinor or a units total. List each hit in the log, with the line and "fixed" or "already uses baseQuantity". Remove the (it as any).baseQuantity casts: the Prisma types have the field now.
1.5 baseQuantity defaults to 1
To fix one test fixture, @default(1) was added to baseQuantity on SaleItem, PurchaseOrderItem, SaleReturnItem, and to baseQtyReceived on GoodsReceiptItem. Now any code that forgets the field writes 1 with no error, and stock goes wrong without anyone noticing.

Fix:

Add a new migration that drops the default on these 4 columns. Do not edit the Phase 2.1 migration. Remove @default(1) from schema.prisma.
Fix every test fixture and seed that then fails, by setting the field explicitly. restore-drill.spec.ts is one of them.
Run git grep -n "saleItem.create\|saleItems\|purchaseOrderItem.create\|goodsReceiptItem.create\|saleReturnItem.create\|createMany" -- apps scripts and check that every create path sets the field. Paste the list with one line per hit: <file>:<line> — sets baseQuantity.
2. Small bugs
Receipt shows the unit code. A sale in the base unit prints 2.5 kg or 1 l. Print the Bangla name from BASE_UNITS (কেজি, লিটার) in the receipt preview, the printed receipt, the cart and the hold list. Custom unit names like ড্রাম print as they are. Fashion receipts must still print exactly as today, with no pcs or পিস.
Offline crash with a missing variant. In sales.service.ts, an offline sale line with a productUnitId whose variant is not found reads v.productId on undefined and returns 500. Handle it the same way as an inactive variant offline: accept the sale and add a review flag. Add a test.
3. Tests
Add these to apps/api/test/units-pos.spec.ts. Each must fail before your fix and pass after it. For each, write in the log one line: the test name, and the failing output line you saw before the fix.

Fashion tenant (units off): online sale with a productUnitId → 403 MODULE_DISABLED. Same for purchase order, goods receipt and exchange.
Chemical tenant: offline sale with a unit, then turn units off for the tenant, then sync → accepted with flag MODULE_DISABLED_AT_SYNC, and stock goes down by the base quantity.
Purchase order line for caustic soda with the HCl drum unit → 400 UNIT_PRODUCT_MISMATCH. Same for goods receipt.
Goods receipt line whose PO item is another variant → 400 PO_ITEM_VARIANT_MISMATCH.
Exchange new line with an unknown unit id → 400 UNIT_NOT_FOUND. With an HCl unit on a caustic soda line → 400 UNIT_PRODUCT_MISMATCH. With 1.5 distilled water → 400 DECIMAL_QTY_NOT_ALLOWED. With 1 can of HCl → price ৳225, stock -5.
Damaged return of 1 HCl drum → loss report shows 200 liters and loss = 200 × the liter cost.
Creating a sale item without baseQuantity through Prisma → fails with a database error, not 1.
Receipt text for 2.5 kg caustic soda contains কেজি and not  kg. A fashion receipt is the same as before. Put this in packages/shared/test/printing.spec.ts.
4. Proof
Run apps/api/test/units-pos.spec.ts and paste the summary.
Run the whole API suite and paste the summary. 0 failed.
Run the shared suite and paste the summary.
Run the whole E2E suite locally once with retries: 0. Paste the summary as printed. 0 failed. Also do this for Phase 2.1: the Phase 2.1 log has no full local E2E summary, which its proof step 5 asked for. This run counts for both. Write that in the log.
Commit and push. Check every commit with ci-status.cjs on its exact head_sha. The last commit, including a docs-only one, must be green.
For the final commit, paste one line per job (test, smoke-prod, load-check), the Playwright Run Summary annotation, and the scenario 1 p95Ms, as printed.
In docs/overnight-report.md, add a row for each new commit to the Phase 2.1 table, with its run id and result.
In docs/units.md, add a short section: which endpoints check the module, the offline sync exception, and that baseQuantity has no default.
5. Correct the Phase 2.1 log
Under ### Phase 2.1 review fixes, add one correction line: "Phase 2.1 broke the three-attempt rule: units-pos-flow.spec.ts failed 10 CI runs (46074672447 to 46094593915) before it was green, and the spec was pushed without a local run. The Phase 2.1 log also had no full local E2E summary. Both are fixed in this note."

Then stop. Do not start Phase 2.2.
