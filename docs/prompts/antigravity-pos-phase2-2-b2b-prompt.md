Prompt for Antigravity: Phase 2.2, B2B and wholesale (module b2b_wholesale)
Copy everything below the line into Antigravity.

Review checked the Phase 2.1 review fixes. CI for 4ebe889 (run 46167223324) and 270e716 (run 46169965483) is green, 163 passed. Phase 2.1 (units) is accepted.

Plan change from the owner: batch and expiry (M2, module batch_expiry) will not be built. Phase 2.2 is now M6, B2B and wholesale. Pharmacy (M3) will be built later without batch and expiry.

This is a long unattended batch, about 6 to 7 hours. Work top to bottom. Do not stop to ask. If something is unclear, choose the simplest option that keeps fashion (HINAR) unchanged, write the choice in the log, and go on.

All rules still apply:

CI results only from scripts/ci-status.cjs output, or from the public jobs and annotations API, pasted as they are;
each CI line in the form - CI: `<sha>` → run `<id>` → <status> <conclusion>;
never skip, add retries, fixme, or a longer blind timeout;
every number and output block must be copied from real command output;
wait about 12 minutes after a push, then check at most once every 5 minutes;
never delete or rewrite earlier lines in docs/overnight-log.md. Only add new lines at the end;
add files by name. Never use git add . or git add -A. Restore docs/screenshots with git restore docs/screenshots before each commit, except the screenshots this prompt asks for;
run every new or changed spec locally, and pass, before you push it. Do not use CI to find out whether a spec works;
three failed CI fix attempts on one test means BLOCKED. Log it with the run URLs and the test name, and stop;
a log line must say only what the command output shows. Do not label unrelated lines to fill a list.
Save this text as docs/prompts/antigravity-pos-phase2-2-b2b-prompt.md in your first commit. Log the work under ## Phase 2.2: B2B and wholesale at the end of docs/overnight-log.md.

0. Before B2B: small changes, own commit
Do these first, commit them, and check CI before section 1.

0.1 Retire batch_expiry
In packages/shared/src/modules.ts:
remove "batch_expiry" from pharmacy_catalog.dependsOn. It now depends on units only;
remove batch_expiry from every list in DEFAULT_MODULES_BY_BUSINESS_TYPE;
keep the key in MODULE_KEYS, so old feature_flags rows still parse, but add isAvailable: false to its MODULE_INFO. Add isAvailable (default true) to the module info type.
Modules with isAvailable: false:
are not shown on the owner page settings/modules or the platform tenant page;
cannot be allowed or enabled: PATCH returns 400 MODULE_NOT_AVAILABLE;
are never in getActiveModules() output.
Do not delete existing module.batch_expiry rows. Add a migration only if you need one; a data change on feature_flags is not needed.
Tests: getActiveModules never returns batch_expiry even when allowed and enabled; pharmacy_catalog is active with only units; PATCH on batch_expiry returns 400; signup of a pharmacy tenant does not create a batch_expiry row.
Update docs/units.md or the module doc if it mentions batch_expiry.
0.2 Units E2E: select the can by id
In apps/admin/e2e/units-pos-flow.spec.ts, the can is now chosen with selectOption({ index: 1 }). That picks whatever the second option is. Select it by the can unit's id, which the spec already loads from the API, and assert the selected option's text contains ক্যান.

0.3 Offline sales: make misuse visible
A register with allowOffline can send any sale with isOffline: true. The server then accepts things it would reject online (a stale price, an inactive unit, a module that is off), and only adds a review flag. This is by design, because the customer has already paid. But the owner must be able to see it.

On sales/offline-review, add a summary at the top: for the chosen date range, per cashier and per register, the number of offline sales and the number of open review flags.
When a sale arrives with isOffline: true and syncedAt is less than 60 seconds after occurredAt, add a review flag OFFLINE_SYNCED_IMMEDIATELY with a Bangla reason. A real offline sale normally syncs later; one that syncs at once may be a cashier using offline mode to skip checks. Put the 60 seconds in a named constant. Do not reject the sale.
Tests: one for the summary numbers, one for the new flag, and one showing a sale synced 10 minutes later gets no such flag.
1. What B2B means here
The chemical business sells to two kinds of buyer:

walk-in retail buyers, at the normal price, as today;
business buyers (factories, dealers, other shops), at a group price, often on credit, with a quotation first, a proper A4 invoice, and a delivery challan.
Everything in this phase is behind the module b2b_wholesale. When the module is not active:

every new endpoint returns 403 MODULE_DISABLED (use @UseGuards(JwtAuthGuard, PermissionsGuard, ModuleGuard) and @RequireModule("b2b_wholesale"));
a sale or customer request that sends any new B2B field (customerGroupId, quotationId, or a business field on a customer) returns 403 MODULE_DISABLED;
reads return the new fields with default values;
menus, pages and fields are hidden in the admin and the POS;
the sale path does no extra query. load-check scenario 1 p95 must stay under 400 ms and not rise more than 20% from the last green run (131 ms).
Rules that do not change:

money is always in poisha (BigInt), rounded half up once per line;
the server never trusts a price from the client. It works out every price itself;
stock goes down at sale time, as now. Quotations and challans do not move stock.
2. Data model
One migration. Every new table has tenant_id, RLS enabled and forced, the tenant policy for pos_app, and grants, exactly like product_units in the Phase 2.1 migration. Add each table to the restore drill list and to any backup or export table list.

CustomerGroup (customer_groups): name (unique per tenant), discountBp Int @default(0) (a percent off the catalog price, in basis points, 0 to 5000), creditDays Int @default(0) (payment terms), isActive.
CustomerGroupPrice (customer_group_prices): customerGroupId, variantId, nullable productUnitId, priceMinor BigInt. Unique on (customerGroupId, variantId, productUnitId). Note that Postgres treats two NULLs as different in a unique index: use NULLS NOT DISTINCT or a partial unique index for the productUnitId IS NULL case, and test it.
Customer: add nullable customerGroupId, customerType String @default("retail") (retail or business), and nullable businessName, binNumber, tradeLicenseNo, contactPerson, billingAddress, deliveryAddress. creditLimitMinor already exists; keep it.
Quotation (quotations): quotationNumber (unique per tenant, QT-YYMMDD-NNNN from DocumentCounter), customerId, branchId, status (draft, sent, accepted, converted, expired, cancelled), validUntil, notes, subtotalMinor, discountMinor, taxMinor, totalMinor, createdByUserId, nullable convertedSaleId, timestamps.
QuotationItem (quotation_items): quotationId, variantId, nullable productUnitId, unitName, unitFactor, quantity Decimal(14,3), baseQuantity Decimal(14,3) (no default), unitPriceMinor, discountMinor, taxRateBp, taxMinor, totalMinor.
Sale: add nullable quotationId and customerGroupId (a snapshot of the group used for pricing), and dueDate DateTime? (occurredAt + the group's creditDays, only when dueMinor > 0).
DeliveryChallan (delivery_challans): challanNumber (DC-YYMMDD-NNNN), saleId, branchId, deliveryAddress, vehicleNo, driverName, driverPhone, notes, status (issued, delivered, cancelled), deliveredAt, createdByUserId, timestamps.
DeliveryChallanItem (delivery_challan_items): challanId, saleItemId, quantity Decimal(14,3) in the sale line's unit.
3. Pricing
Write one shared function resolveB2bLinePrice() in packages/shared/src/b2b.ts, used by the API and by the POS for display. For a sale line of a customer in group G, in this order:

a CustomerGroupPrice for G, the variant and the line's productUnitId;
if the line has a unit and there is no unit row: the CustomerGroupPrice for G and the variant with no unit, × the unit factor, rounded half up (computeUnitDerivedPriceMinor);
else the normal Phase 2.1 catalog price for the line (unit override or base price × factor), minus G's discountBp, rounded half up;
no group, or group inactive: the normal catalog price, as today.
Then:

promotions and coupons apply on top, as now. A group price is not a promotion;
sale.price_override still works and wins, as now;
the sale stores the group in Sale.customerGroupId and the catalog price in originalUnitPriceMinor, so reports can show the B2B discount;
if the client sends a customerGroupId that is not the customer's current group, return 400 CUSTOMER_GROUP_MISMATCH. The server always uses the customer's group from the database;
offline: the POS catalog carries active groups and group prices when the module is on. An offline sale whose group price changed before sync is accepted with the server's price check result, and gets the usual PRICE_CHANGED flag. Due sales stay online only, as now.
4. Quotations
API (apps/api/src/modules/b2b/), all behind the module, with new permissions quotation.view, quotation.manage:

Create, update (only draft or sent), list (filters: status, customer, date), get, cancel, mark sent, mark accepted. Prices are worked out by resolveB2bLinePrice() at save time and stored on the items. The client cannot set a line price except with sale.price_override, which is logged in the audit log.
validUntil defaults to 7 days, a tenant setting quotationValidityDays. A daily check is not needed: when a quotation is read or converted after validUntil, treat it as expired and save that status.
Convert to sale: POST /quotations/:id/load returns the cart lines for the POS. The POS opens the cart with those lines and the customer. The sale is then made through the normal sale endpoint with quotationId. The server:
checks the quotation is accepted or sent, not expired, same tenant and same customer;
uses the quotation's stored line prices for lines that match a quotation item (same variant, unit, and quantity not above the quoted quantity). Other lines are priced normally;
sets the quotation to converted with convertedSaleId, in the same transaction. A second conversion returns 409 QUOTATION_ALREADY_CONVERTED.
Print: an A4 quotation page in the admin (/b2b/quotations/[id]/print), with the shop name, branch address, BIN if set, customer business name, address and BIN, lines with unit names in Bangla, totals in words in Bangla (write amountInWordsBn() in shared, with tests up to crore), validity date, and a signature line.
5. Delivery challan
From a sale with a customer, create a challan for some or all of its lines. A line's challan quantity plus earlier non-cancelled challans for that line must not exceed the sold quantity minus the returned quantity. Otherwise 400 CHALLAN_QTY_EXCEEDS_SOLD.
Mark delivered, or cancel. A cancelled challan frees its quantity.
A4 print page: challan number, sale invoice number, delivery address (default from the customer), vehicle, driver, lines with quantity and unit, and signature lines for "প্রদানকারী" and "গ্রহণকারী". No prices on the challan.
On the sale detail page: delivered quantity per line and a "চালান তৈরি করুন" button.
Permissions challan.view, challan.manage.
6. Credit and due
creditLimitMinor and the credit limit check already exist. Add:

Sale.dueDate, as in section 2.
Aging report (/reports/due-aging): per customer, due split into 0–30, 31–60, 61–90 and 90+ days past dueDate (a sale with no dueDate uses occurredAt). Totals row. CSV export like the other reports. Use the payment allocation data that already exists to know how much of each sale is still unpaid.
Block on overdue (tenant setting blockSaleOnOverdueDays, default 0 = off): when on, a new due sale for a customer with any sale overdue by more than that many days returns 409 CUSTOMER_OVERDUE, with a Bangla message that shows the overdue amount. A user with the new permission sale.credit_override can pass creditOverride: true; that is written to the audit log.
Customer statement: an A4 print page for one customer and a date range: opening balance, each sale (debit), each payment and return (credit), running balance, closing balance. The numbers must match the customer's due on the customer page. Test that.
7. Admin and POS UI
Customers: customer type, business fields, and group on the customer form, shown only when the module is on. A "গ্রাহক গ্রুপ" page under customers to create groups, set discountBp and creditDays, and set group prices per variant and unit (a table with search, like the unit price table in Phase 2.1).
Sidebar: a "পাইকারি" section with module b2b_wholesale: quotations, challans, due aging.
POS:
when a business customer is chosen, show the group name next to the customer and re-price the cart with resolveB2bLinePrice(); show the catalog price struck through next to the group price;
a "কোটেশন লোড" button to open a quotation by number;
a "কোটেশন হিসেবে সংরক্ষণ" button that saves the cart as a draft quotation instead of selling (online only);
the receipt shows the business name for a business customer. Fashion receipts stay exactly as today.
A4 invoice: on the sale detail page, a "A4 ইনভয়েস" print for any sale with a customer: shop and customer business details, lines, totals, amount in words, paid, due, due date, signature line.
All new text in Bangla, through the existing i18n setup. Keep inline-i18n-count.spec.ts under its ceiling.
8. Seed
In scripts/seed-demo.ts, for chemical-demo (module b2b_wholesale on):

groups "পাইকারি" (discountBp 500, creditDays 30) and "ডিলার" (discountBp 800, creditDays 45);
a group price for "ডিলার": HCl drum ৳7,900;
business customers "রহমান টেক্সটাইল লিমিটেড" (পাইকারি, credit limit ৳2,00,000) and "করিম কেমিক্যাল ডিলার" (ডিলার, credit limit ৳5,00,000), with BIN and addresses;
one sent quotation and one old due sale 45 days ago, so the aging report shows data.
Use made-up BIN numbers that look valid in format. No real business data.

9. Tests
API tests in apps/api/test/b2b.spec.ts. Each must fail before its feature and pass after; you do not need to log the failing line for new features, only for bugs.

Group price order: unit row, then variant row × factor, then discountBp, then catalog. Four cases with exact poisha.
Rounding: discountBp 333 on ৳225.50 rounds half up.
CUSTOMER_GROUP_MISMATCH when the client sends another group.
Module off: create group, quotation, challan → 403; a sale with quotationId → 403; a normal fashion sale works and does not query customer_groups (check with a Prisma query log or a spy).
Quotation convert: quoted price used; a line above the quoted quantity is priced normally for the whole line; expired quotation → 409 QUOTATION_EXPIRED; second convert → 409 QUOTATION_ALREADY_CONVERTED; another customer → 400.
Two conversions of the same quotation at the same time: exactly one succeeds. Run them with Promise.all.
Challan: over-quantity → 400; after a return of 1 drum, the challan limit drops by 1; cancel frees quantity.
dueDate = occurredAt + creditDays.
Aging buckets with sales at 10, 40, 70 and 100 days, and a partial payment.
CUSTOMER_OVERDUE when the setting is on; creditOverride with permission passes and writes an audit row; without permission → 403.
Statement closing balance equals the customer page due.
RLS: tenant A cannot read tenant B's groups, group prices, quotations or challans.
amountInWordsBn(): 0, 1, 21, 100, 1,05,000, 12,34,56,789.50 (with poisha).
The Section 0 tests.
E2E apps/admin/e2e/b2b-flow.spec.ts for chemical-demo:

Create a quotation for "করিম কেমিক্যাল ডিলার": 1 HCl drum and 2 bags caustic soda. Check the drum line shows ৳7,900. Mark sent. Open the print page and check the amount in words is there.
In the POS, load the quotation, sell it with part payment, so a due is left. Check the receipt shows the business name.
Create a challan for the drum only, mark delivered. Check the sale page shows 1 of 1 drum delivered and 0 of 2 bags.
Open the aging report and check the new due is in the 0–30 bucket.
Fashion check: in the existing fashion tenant, the POS has no B2B buttons and the sidebar has no "পাইকারি".
Close shifts with closeAllOpenShifts(request) in afterAll, outside any try.

10. Docs and screenshots
docs/b2b.md: the price order with an example, quotation states, the convert rules, challan limits, due date and aging, the overdue block, and what is offline and what is online only.
Screenshots in docs/screenshots/phase2-2/: the group price table, the POS cart with a business customer and struck-through prices, the A4 quotation, the A4 challan, the aging report.
11. Proof
Run apps/api/test/b2b.spec.ts and paste the summary.
Run the whole API suite and the shared suite, and paste both summaries. 0 failed.
Run the whole E2E suite locally once with retries: 0. Paste the summary as printed. 0 failed.
Paste the migration's table list with \dt filtered to the new tables, and \d+ of customer_group_prices showing the unique index.
Commit and push. Check every commit with ci-status.cjs on its exact head_sha. The last commit, including a docs-only one, must be green.
For the final commit, paste one line per job (test, smoke-prod, load-check), the Playwright Run Summary annotation, and the scenario 1 p95Ms, as printed.
In docs/overnight-report.md, add a ## Phase 2.2 table with one row per commit, its run id and result.
Then stop. Do not start Phase 2.3.
