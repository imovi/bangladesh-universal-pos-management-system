# B2B & Wholesale Architecture (Phase 2.2)

This document describes the design, database models, pricing engine precedence, workflows, and invariants governing the B2B & Wholesale module (`b2b_wholesale`) in the Universal POS system.

---

## 1. Core Principles & Tenant Isolation

1. **Optional B2B Module:**
   - B2B and wholesale features are encapsulated under the module identifier `b2b_wholesale`.
   - When active (e.g. in wholesale chemical, building materials, electronics distributors such as `chemical-demo`), wholesale operations—including tiered customer pricing, quotations, delivery challans, and due aging—are fully available.
   - When disabled (e.g. fashion retail like `artisan-apparel`), retail operations remain 100% clean and standard. B2B sidebar items ("পাইকারি"), customer group pricing, quotation actions, and delivery challans are strictly omitted from UI and blocked at the API level via `@RequireModule('b2b_wholesale')` returning `403 MODULE_DISABLED`.

2. **Zero Breaking Changes to Retail:**
   - The retail sales engine, POS cart calculations, receipt printing, and cashier operations behave identically to Phase 2.1 when no customer group is attached to a customer.
   - Retail sales without a quotation or customer group evaluate pricing strictly at Tier 3 / Tier 4 standard catalog prices.

---

## 2. 4-Tier Pricing Engine Precedence

Wholesale pricing resolves through an unambiguous 4-tier precedence hierarchy implemented in `@universal-pos/shared` via `resolveB2bLinePrice()`:

$$\begin{aligned}
\text{Tier 1} &\longrightarrow \text{Customer Group Unit Price Override} \\
\text{Tier 2} &\longrightarrow \text{Customer Group Variant Price Override} \times \text{Unit Factor} \\
\text{Tier 3} &\longrightarrow \text{Standard Variant Unit Price Override} \\
\text{Tier 4} &\longrightarrow \text{Standard Variant Base Price} \times \text{Unit Factor}
\end{aligned}$$

### Precedence Resolution Hierarchy:
1. **Tier 1 (Customer Group + Unit Override):**
   - If the selected customer belongs to a `CustomerGroup`, and a `CustomerGroupPrice` record exists matching `(customerGroupId, variantId, productUnitId)` with `unitPriceMinor != null`, that price applies directly.
   - Source: `group_unit`.
2. **Tier 2 (Customer Group + Variant Override Proportional):**
   - If the customer belongs to a `CustomerGroup`, and a `CustomerGroupPrice` record exists matching `(customerGroupId, variantId, productUnitId = null)` with `unitPriceMinor != null`, the unit price is derived by multiplying the group variant price by the unit's conversion factor:
     $$\text{priceMinor} = \text{round}(\text{groupVariantPriceMinor} \times \text{unitFactor})$$
   - Source: `group_variant`.
3. **Tier 3 (Standard Variant Unit Override):**
   - If no customer group price matches, but a `VariantUnitPrice` record exists for `(variantId, productUnitId)` with `priceMinor != null`, that price applies.
   - Source: `standard_unit`.
4. **Tier 4 (Base Variant Catalog Price Proportional):**
   - Default catalog fallback: Variant base price multiplied by the unit's conversion factor:
     $$\text{priceMinor} = \text{round}(\text{variantCatalogPriceMinor} \times \text{unitFactor})$$
   - Source: `standard_catalog`.

### POS Cart Display:
- When Tier 1 or Tier 2 applies and resolves to a price lower than the standard catalog price:
  - The standard price is shown with a strikethrough (e.g. `~~৳1,200~~`).
  - The customer group discount is visibly presented alongside the customer's group tag (e.g. `ডিলার`).

---

## 3. Amount in Words in Bengali (`amountInWordsBn`)

Under Bangladeshi commercial regulations, formal B2B financial documents (A4 Quotations, Delivery Challans, Invoices, Customer Statements) require the grand total in Bengali words followed by the traditional completion word "মাত্র" (Only).

### Conversion Rules:
- Number ranges follow the South Asian numbering system:
  - কোটি (Crore: $10^7 = 1,00,00,000$)
  - লাখ (Lakh: $10^5 = 1,00,000$)
  - হাজার (Thousand: $10^3 = 1,000$)
  - শত (Hundred: $10^2 = 100$)
- Numbers 1 to 99 are mapped to standard Bengali word forms (`এক`, `দুই`, ... `নিরানব্বই`).
- Major currency unit: **টাকা** (Taka).
- Minor currency unit: **পয়সা** (Poisha).
- Zero poisha is omitted.
- Non-zero poisha: e.g. `... টাকা পঞ্চাশ পয়সা মাত্র`.
- Example:
  - `৳ 12,50,750.50` $\to$ **বারো লাখ পঞ্চাশ হাজার সাত শত পঞ্চাশ টাকা পঞ্চাশ পয়সা মাত্র**
  - `৳ 5,000` $\to$ **পাঁচ হাজার টাকা মাত্র**

---

## 4. Quotations Workflow

Quotations enable B2B sales negotiation before stock deduction or financial commitment.

### Lifecycle & Status Transitions:
$$\text{draft} \xrightarrow{\text{send}} \text{sent} \xrightarrow{\text{load into POS sale}} \text{converted}$$
$$\text{sent} \xrightarrow{\text{reject / expire}} \text{rejected} \ / \ \text{expired}$$

1. **Creation & Estimation:**
   - Quotation records items, quantities, resolved group/unit prices, line tax rates, and optional validity period (`validUntil`).
   - Line prices default to resolved B2B prices. Custom price overrides during quotation creation are validated against role permissions.
2. **A4 Formal Print Sheet (`/b2b/quotations/[id]/print`):**
   - Professional A4 printable view containing:
     - Header: Company name, Trade License, TIN, BIN, Contact numbers, Branch address.
     - Customer details: Business/Company name, Contact person, Phone, Address.
     - Quotation number (`QT-YYYYMM-XXXXXX`), Date, Validity Date.
     - Tabular items: SL, Description, Packing Unit, Qty, Unit Rate, VAT %, Total (৳).
     - Subtotal, Tax Breakdown, Grand Total, and Grand Total in Bengali words (`amountInWordsBn`).
     - Notes, Terms & Conditions, and Signature blocks (Prepared By, Authorized Signatory).
3. **POS Integration & Conversion:**
   - In `/pos`, cashiers can click **"কোটেশন লোড" (Load Quotation)**.
   - Only active `sent` or `draft` quotations for the tenant are listed.
   - Loading populates the POS cart with customer, items, units, and locked quotation rates.
   - **Quotation Price Allocation across Lines:** Quoted quantities are allocated sequentially across sale lines matching variant and unit using `allocateQuotationPrices` (pure function in `@universal-pos/shared`). A line receives the quoted price only if its full quantity fits in the remaining quoted quota. A line that exceeds the remaining quota receives the standard catalog/group price for the entire line (no line splitting).
   - **Expired Quotation Status Handling:** A quotation whose `validUntil` date has passed is treated as `expired`. The application works out the "expired" status on read (`findAll`, `findOne`, `findActiveForCustomer`) for all non-converted, non-cancelled quotations whose validity has lapsed. When a cashier attempts to convert an expired quotation into a sale, the conversion fails immediately with `409 Conflict` (`QUOTATION_EXPIRED`). Because status is calculated on read, the quotation list and detail views immediately reflect `status: "expired"` without requiring separate write-ahead transactions that could deadlock with the sale's exclusive row lock.
   - When the sale completes, the resulting sale stores `quotationId` and the quotation status automatically updates to `converted`.

---

## 5. Delivery Challan Workflow

In wholesale and manufacturing distribution, goods frequently ship separately from invoice issuance, or across multiple partial truckloads.

### Multi-Challan Partial Delivery Architecture:
- A sale tracks total sold quantity per item (`sale_items.quantity`).
- Each `delivery_challan` records the specific quantities dispatched on that run (`delivery_challan_items.quantity`).
- Delivered quantity per line is calculated dynamically:
  $$\text{deliveredQty} = \sum_{\text{challans}} \text{challanItem.quantity}$$
  $$\text{remainingQty} = \text{saleItem.quantity} - \text{deliveredQty}$$

### Sale Delivery Status:
- `pending`: $\text{deliveredQty} = 0$ for all items.
- `partial`: $0 < \text{deliveredQty} < \text{soldQty}$ for at least one item.
- `delivered`: $\text{deliveredQty} \ge \text{soldQty}$ across all items.

### A4 Challan Print (`/b2b/challans/[id]/print`):
- Non-priced delivery document containing:
  - Challan No (`CH-YYYYMM-XXXXXX`), Date, Reference Sale Invoice No.
  - Transport details: Vehicle number, Driver name & phone number.
  - Items dispatched with packing units and quantities.
  - Bengali amount in words omitted (goods transit manifest).
  - Four signature blocks: Prepared By, Dispatched By, Transport Carrier, Received By (with date & stamp).

---

## 6. Due Aging & Credit Controls

Wholesale transactions operate heavily on credit with defined payment terms.

### 6.1 Due Aging Buckets (`/reports/due-aging`)
The due aging report organizes customer outstanding receivables across four standard aging buckets based on calendar days elapsed since sale:

| Bucket | Age Range | Risk Level |
|---|---|---|
| **Current** | 0 – 30 days | Normal operating credit |
| **31–60 Days** | 31 – 60 days | Follow-up required |
| **61–90 Days** | 61 – 90 days | Overdue warning |
| **90+ Days** | > 90 days | Critical / default risk |

Report features:
- Customer summary cards: Total B2B Due, Total Overdue, Customer Count, Oldest Outstanding Due.
- Filter by Customer Group, Search by Name/Phone/Company.
- Per-customer expansion showing individual unpaid invoices and days overdue.
- Quick link to print Customer Ledger Statement (`/customers/[id]/statement`).

### 6.2 Overdue Blocking & Credit Limits
1. **Credit Limit:**
   - If `customer.creditLimitMinor` is configured, a credit sale is rejected if:
     $$\text{currentDueMinor} + \text{newDueMinor} > \text{creditLimitMinor}$$
2. **Overdue Days Block:**
   - If `customer.paymentTermsDays` is configured, a credit sale is blocked if the customer has any unpaid sale where:
     $$\text{daysElapsed} > \text{paymentTermsDays}$$
3. **Manager / Owner Override:**
   - Users with the `sale.credit_override` permission (by default Owner) can authorize and bypass overdue days or credit limit blocks when special trade terms are granted.

---

## 7. Database Migration & Schema Summary

Migration `20261129040000_phase2_2_b2b_wholesale` introduces:
- `customer_groups`: `(id, tenant_id, code, name, description, is_active, created_at, updated_at)`
- `customer_group_prices`: `(id, tenant_id, customer_group_id, variant_id, product_unit_id, unit_price_minor)`
- `customers` additions: `company_name`, `trade_license_number`, `tin_number`, `bin_number`, `customer_group_id`, `payment_terms_days`
- `quotations`: `(id, tenant_id, quotation_number, customer_id, branch_id, status, subtotal_minor, tax_minor, total_minor, valid_until, notes, terms_and_conditions)`
- `quotation_items`: `(id, quotation_id, variant_id, product_unit_id, unit_name, unit_factor, quantity, base_quantity, unit_price_minor, tax_rate, line_subtotal_minor, line_tax_minor, line_total_minor)`
- `delivery_challans`: `(id, tenant_id, challan_number, sale_id, branch_id, vehicle_number, driver_name, driver_phone, status, notes)`
- `delivery_challan_items`: `(id, challan_id, sale_item_id, quantity)`
- `sales` additions: `quotation_id`, `delivery_status`
