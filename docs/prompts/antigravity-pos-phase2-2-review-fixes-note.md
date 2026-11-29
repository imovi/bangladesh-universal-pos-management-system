Prompt for Antigravity: Phase 2.2 review fixes
Copy everything below the line into Antigravity.

Review checked Phase 2.2 (B2B), from e1f09cb to 1b1e945. CI for e37f755 (run 46266584069) is green:

test: 165 passed (9.3m);
load-check: scenario 1 p95 124 ms.
fea4087 (run 46183814435) is green too. Most of Phase 2.2 is accepted: batch_expiry retirement, offline review summary, RLS on all 6 new tables, NULLS NOT DISTINCT, quotation row lock, overdue block, aging, and the A4 prints.

Review found 2 bugs, 1 rule break in existing tests, and 2 small bugs. This is about 3 to 4 hours of work. Do it unattended, top to bottom. Do not start Phase 2.3.

All rules still apply:

CI results only from scripts/ci-status.cjs output, or from the public jobs and annotations API, pasted as they are;
each CI line in the form - CI: `<sha>` → run `<id>` → <status> <conclusion>;
never skip, add retries, fixme, or a longer blind timeout;
never wrap test setup in try { } catch { } that ignores errors. If a setup step fails, the test must fail;
every number and output block must be copied from real command output;
wait about 12 minutes after a push, then check at most once every 5 minutes;
never delete or rewrite earlier lines in docs/overnight-log.md. Only add new lines at the end;
add files by name. Never use git add . or git add -A. Restore docs/screenshots with git restore docs/screenshots before each commit;
run every new or changed spec locally, and pass, before you push it;
three failed CI fix attempts on one test means BLOCKED. Log it with the run URLs and the test name, and stop;
a log line must say only what the command output shows.
Save this text as docs/prompts/antigravity-pos-phase2-2-review-fixes-note.md in your first commit. Log the work under ### Phase 2.2 review fixes at the end of docs/overnight-log.md.

First, check the CI of 1b1e945 (the Phase 2.2 docs commit) with ci-status.cjs and log its CI line. Review saw it still running.

1. Bugs
1.1 A quoted price can be used more than once
In sales.service.ts, each sale line looks for a quotation item with the same variant and unit and quantity <= quoted quantity. Nothing tracks how much of the quoted quantity earlier lines already used. A quotation for 1 HCl drum at ৳7,900 lets the cashier sell 2 drums as two lines of 1 drum, both at ৳7,900.

Fix:

Keep a remaining quantity per quotation item, in thousandths (parseQuantityThousandths), for the whole sale.
A line gets the quoted price only if its quantity fits in what is left for that item. Then subtract it.
A line that does not fit gets the normal price for the whole line, as the Phase 2.2 prompt says. Do not split a line.
Put this in a small pure function, for example allocateQuotationPrices(lines, quotationItems) in packages/shared/src/b2b.ts, and use it on the server. The POS can use it to show the price before checkout.
Tests, with exact poisha:
quote 1 drum; sale has two lines of 1 drum → first line ৳7,900, second line normal group price;
quote 2 drums; sale has two lines of 1 drum → both ৳7,900;
quote 2 drums; sale has one line of 3 drums → whole line normal price;
quote 1.5 kg; lines 1 kg and 0.5 kg → both quoted price.
1.2 Extra queries on every sale with a customer
The Phase 2.2 prompt said: "the sale path does no extra query" when the module is off. Now every sale with a customerId runs isModuleActiveForTenant(tenantId, "b2b_wholesale") and a separate tx.customer.findUnique, even for fashion. Fashion uses customers for loyalty, so this slows normal sales. load-check does not show it, because its sales have no customer.

Fix:

Read the module flags once per sale. The sale path already reads tenant settings and, for units, the module state. Load all active modules once with one query at the start of createSale (or reuse req._activeModules from ModuleGuard if the controller has it), and pass the list down. Do not call isModuleActiveForTenant more than once per sale.
Do not load the customer twice. If the sale path already loads the customer later (for the credit limit, loyalty or the due check), load it once with every field the sale needs, and reuse it.
When b2b_wholesale is not active, do not query customer_groups, customer_group_prices or quotations at all.
Prove it with a test that counts queries: use Prisma's $on("query") or a query spy. For a fashion tenant sale with a customer, the number of queries must be the same as at 270e716 (before Phase 2.2), or lower. Paste both numbers in the log.
Add a load scenario or a flag to scripts/load-check.mjs so scenario 1 also sends some sales with a customer, for example every third sale. Keep the 400 ms budget. If you add a scenario, give it its own budget line in the annotation.
2. Existing tests were weakened
Phase 2.2 changed existing tests in ways the rules do not allow, and the log does not say why.

apps/admin/e2e/promotions-pos-flow.spec.ts: in two places, the shift opening is now inside try { ... } catch { // Shift already opened or button detached }. If the shift fails to open, the test goes on silently. Remove both try/catch blocks. Find the real cause of the failure you saw (for example, a shift left open by another spec, or the button re-rendering) and fix that cause. If a shift may already be open, check it through the API or a visible state and branch on that, not on a caught error.

Timeouts raised:

apps/api/test/restore-drill.spec.ts: 60 s → 180 s, 45 s → 120 s, and a hook timeout;
apps/api/vitest.config.ts: testTimeout: 60000, hookTimeout: 180000;
apps/admin/vitest.config.ts: testTimeout: 20000;
apps/admin/e2e/offline-selling.spec.ts: two tests at 30 s;
apps/admin/e2e/products-flow.spec.ts: 15 s on the heading check;
apps/admin/e2e/promotions-pos-flow.spec.ts: payment button 5 s → 10 s.
For each one:

put the old value back and run the test locally three times;
if it passes three times, keep the old value;
if it fails, find what got slower (paste the timing before and after Phase 2.2, for example from --reporter=verbose or a timer around the slow step), fix the slowness if Phase 2.2 caused it, and only then decide. If a longer timeout is still needed, keep it with a code comment that gives the measured time and the reason, and write the same in the log.
In the log, add a table: file, old timeout, new timeout, measured time, kept or reverted, reason.

The shared packages/shared/test/promotions.spec.ts change: write in the log what changed and why. If it changed an expected value, explain why the old value was wrong.

3. Small bugs
Expired quotation status is rolled back. On convert, the code saves status: "expired" and then throws QUOTATION_EXPIRED in the same transaction, so the save is undone. Either save the expired status in its own short transaction before throwing, or work out "expired" on read and never store it. Pick one, write it in docs/b2b.md, and test that the quotation list shows it as expired after a failed convert.
Challan quantity uses floats and has no lock. In challans.service.ts, sold, returned and earlier challan quantities are added with Number. Use thousandths (parseQuantityThousandths). Lock the sale row with SELECT ... FOR UPDATE before the check, so two challans created at the same time cannot go over the sold quantity. Test: two challans of 1 drum each, at the same time with Promise.all, on a sale of 1 drum → exactly one succeeds.
4. Proof
Run apps/api/test/b2b.spec.ts, the whole API suite, the shared suite and the admin unit tests. Paste each summary. 0 failed.
Run the whole E2E suite locally once with retries: 0. Paste the summary as printed. 0 failed.
Commit and push. Check every commit with ci-status.cjs on its exact head_sha. The last commit, including a docs-only one, must be green.
For the final commit, paste one line per job (test, smoke-prod, load-check), the Playwright Run Summary annotation, and every load scenario's p95Ms, as printed.
In docs/overnight-report.md, add a row for each new commit to the Phase 2.2 table.
Then stop. Do not start Phase 2.3.
