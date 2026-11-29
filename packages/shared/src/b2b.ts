import { computeUnitDerivedPriceMinor } from "./units.js";
import { roundHalfUp, parseQuantityThousandths } from "./money.js";
import { z } from "zod";

export const CreateCustomerGroupSchema = z.object({
  name: z.string().trim().min(1).max(100),
  discountBp: z.coerce.number().int().min(0).max(5000).default(0),
  creditDays: z.coerce.number().int().min(0).max(365).default(0),
  isActive: z.boolean().default(true),
});
export type CreateCustomerGroupDto = z.infer<typeof CreateCustomerGroupSchema>;

export const UpdateCustomerGroupSchema = CreateCustomerGroupSchema.partial();
export type UpdateCustomerGroupDto = z.infer<typeof UpdateCustomerGroupSchema>;

export const CustomerGroupPriceItemSchema = z.object({
  variantId: z.string().uuid(),
  productUnitId: z.string().uuid().nullable().optional(),
  priceMinor: z.coerce.bigint().min(0n),
});
export type CustomerGroupPriceItemDto = z.infer<typeof CustomerGroupPriceItemSchema>;

export const BatchSetCustomerGroupPricesSchema = z.object({
  prices: z.array(CustomerGroupPriceItemSchema),
});
export type BatchSetCustomerGroupPricesDto = z.infer<typeof BatchSetCustomerGroupPricesSchema>;

export const CreateQuotationItemSchema = z.object({
  variantId: z.string().uuid(),
  productUnitId: z.string().uuid().nullable().optional(),
  unitName: z.string().nullable().optional(),
  unitFactor: z.coerce.number().positive().nullable().optional(),
  quantity: z.coerce.number().positive(),
  unitPriceMinor: z.coerce.bigint().min(0n).optional(), // allowed only with price_override permission
});
export type CreateQuotationItemDto = z.infer<typeof CreateQuotationItemSchema>;

export const CreateQuotationSchema = z.object({
  customerId: z.string().uuid(),
  branchId: z.string().uuid(),
  validUntil: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(CreateQuotationItemSchema).min(1),
});
export type CreateQuotationDto = z.infer<typeof CreateQuotationSchema>;

export const UpdateQuotationSchema = z.object({
  customerId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  validUntil: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(CreateQuotationItemSchema).min(1).optional(),
});
export type UpdateQuotationDto = z.infer<typeof UpdateQuotationSchema>;

export const CreateDeliveryChallanItemSchema = z.object({
  saleItemId: z.string().uuid(),
  quantity: z.coerce.number().positive(),
});
export type CreateDeliveryChallanItemDto = z.infer<typeof CreateDeliveryChallanItemSchema>;

export const CreateDeliveryChallanSchema = z.object({
  saleId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  deliveryAddress: z.string().trim().max(500).nullable().optional(),
  vehicleNo: z.string().trim().max(100).nullable().optional(),
  driverName: z.string().trim().max(100).nullable().optional(),
  driverPhone: z.string().trim().max(50).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(CreateDeliveryChallanItemSchema).min(1),
});
export type CreateDeliveryChallanDto = z.infer<typeof CreateDeliveryChallanSchema>;

export interface B2bCustomerGroupInput {
  id: string;
  name?: string;
  discountBp: number;
  creditDays?: number;
  isActive: boolean;
}

export interface B2bCustomerGroupPriceItem {
  customerGroupId?: string;
  variantId: string;
  productUnitId?: string | null;
  priceMinor: bigint | number;
}

export interface ResolveB2bLinePriceInput {
  group?: B2bCustomerGroupInput | null;
  variantId: string;
  productUnitId?: string | null;
  unitFactor?: number | string | null;
  catalogPriceMinor: bigint | number;
  groupPrices?: B2bCustomerGroupPriceItem[] | null;
}

export interface ResolveB2bLinePriceResult {
  unitPriceMinor: bigint;
  originalUnitPriceMinor: bigint;
  source: "group_unit_override" | "group_derived" | "group_discount_bp" | "catalog";
  discountBpApplied?: number;
}

/**
 * Resolves B2B line price with exact 4-tier precedence:
 * 1) CustomerGroupPrice for G + variant + unit
 * 2) CustomerGroupPrice for G + variant with no unit × unit factor (round half up via computeUnitDerivedPriceMinor)
 * 3) Normal catalog price minus G's discountBp (round half up)
 * 4) Normal catalog price (no group or inactive)
 */
export function resolveB2bLinePrice(input: ResolveB2bLinePriceInput): ResolveB2bLinePriceResult {
  const catalogPriceMinor = BigInt(input.catalogPriceMinor);
  const group = input.group;
  const unitFactor = input.unitFactor ? Number(input.unitFactor) : 1;

  if (!group || !group.isActive) {
    return {
      unitPriceMinor: catalogPriceMinor,
      originalUnitPriceMinor: catalogPriceMinor,
      source: "catalog",
    };
  }

  const groupPrices = input.groupPrices || [];

  // Tier 1: CustomerGroupPrice for G, variant, and productUnitId
  if (input.productUnitId) {
    const unitPriceRow = groupPrices.find(
      (gp) =>
        (!gp.customerGroupId || gp.customerGroupId === group.id) &&
        gp.variantId === input.variantId &&
        gp.productUnitId === input.productUnitId
    );
    if (unitPriceRow) {
      return {
        unitPriceMinor: BigInt(unitPriceRow.priceMinor),
        originalUnitPriceMinor: catalogPriceMinor,
        source: "group_unit_override",
      };
    }
  }

  // Tier 2: CustomerGroupPrice for G, variant with NO unit, times unit factor
  // Applies when the line has a unit (productUnitId is set or unitFactor != 1)
  const isLineUsingUnit = Boolean(input.productUnitId) || unitFactor !== 1;
  const basePriceRow = groupPrices.find(
    (gp) =>
      (!gp.customerGroupId || gp.customerGroupId === group.id) &&
      gp.variantId === input.variantId &&
      (!gp.productUnitId || gp.productUnitId === null)
  );

  if (basePriceRow) {
    if (isLineUsingUnit) {
      const derivedMinor = computeUnitDerivedPriceMinor(basePriceRow.priceMinor, unitFactor);
      return {
        unitPriceMinor: derivedMinor,
        originalUnitPriceMinor: catalogPriceMinor,
        source: "group_derived",
      };
    } else {
      // Direct base price match without unit
      return {
        unitPriceMinor: BigInt(basePriceRow.priceMinor),
        originalUnitPriceMinor: catalogPriceMinor,
        source: "group_unit_override",
      };
    }
  }

  // Tier 3: Normal catalog price minus G's discountBp (rounded half up)
  const discountBp = group.discountBp || 0;
  if (discountBp > 0) {
    // Discount amount = roundHalfUp(catalogPriceMinor * discountBp, 10000n)
    // E.g. discountBp 333 on 225.50 (22550 poisha) -> 22550 * 333 = 7509150 -> 751 discount -> 21799 poisha
    const discountAmount = roundHalfUp(catalogPriceMinor * BigInt(discountBp), 10000n);
    const discountedPrice = catalogPriceMinor > discountAmount ? catalogPriceMinor - discountAmount : 0n;
    return {
      unitPriceMinor: discountedPrice,
      originalUnitPriceMinor: catalogPriceMinor,
      source: "group_discount_bp",
      discountBpApplied: discountBp,
    };
  }

  // Tier 4: Normal catalog price
  return {
    unitPriceMinor: catalogPriceMinor,
    originalUnitPriceMinor: catalogPriceMinor,
    source: "catalog",
  };
}

export interface AllocateQuotationPriceLineInput {
  variantId: string;
  productUnitId?: string | null;
  quantity: number | string;
  normalUnitPriceMinor?: bigint | number;
}

export interface AllocateQuotationPriceItemInput {
  id?: string;
  variantId: string;
  productUnitId?: string | null;
  quantity: number | string;
  unitPriceMinor: bigint | number;
}

export interface AllocatedQuotationPriceResult {
  isQuotationPriced: boolean;
  unitPriceMinor?: bigint;
  quotationUnitPriceMinor?: bigint;
  quotationItemId?: string;
}

/**
 * Pure function to allocate quotation prices to sale lines sequentially.
 * Tracks remaining quantity in thousandths per quotation item.
 * A line receives the quoted price only if its full quantity fits in what remains.
 * If it fits, that quantity is deducted from the quotation item's remaining quota.
 * If it does not fit, the whole line gets the normal price (no line splitting).
 */
export function allocateQuotationPrices(
  lines: AllocateQuotationPriceLineInput[],
  quotationItems: AllocateQuotationPriceItemInput[] | null | undefined,
): AllocatedQuotationPriceResult[] {
  if (!quotationItems || quotationItems.length === 0) {
    return lines.map((line) => ({
      isQuotationPriced: false,
      unitPriceMinor: line.normalUnitPriceMinor !== undefined ? BigInt(line.normalUnitPriceMinor) : undefined,
    }));
  }

  const quotas = quotationItems.map((qi) => ({
    id: qi.id,
    variantId: qi.variantId,
    productUnitId: qi.productUnitId ?? null,
    unitPriceMinor: BigInt(qi.unitPriceMinor),
    remainingThousandths: parseQuantityThousandths(qi.quantity),
  }));

  return lines.map((line) => {
    const lineQtyThousandths = parseQuantityThousandths(line.quantity);
    const lineUnitId = line.productUnitId ?? null;

    const match = quotas.find(
      (q) =>
        q.variantId === line.variantId &&
        q.productUnitId === lineUnitId &&
        q.remainingThousandths >= lineQtyThousandths,
    );

    if (match) {
      match.remainingThousandths -= lineQtyThousandths;
      return {
        isQuotationPriced: true,
        unitPriceMinor: match.unitPriceMinor,
        quotationUnitPriceMinor: match.unitPriceMinor,
        quotationItemId: match.id,
      };
    }

    return {
      isQuotationPriced: false,
      unitPriceMinor: line.normalUnitPriceMinor !== undefined ? BigInt(line.normalUnitPriceMinor) : undefined,
    };
  });
}

// -------------------------------------------------------------
// Bengali Words Dictionary (1-99)
// -------------------------------------------------------------
const BN_ONES_AND_TEENS: Record<number, string> = {
  0: "শূন্য",
  1: "এক",
  2: "দুই",
  3: "তিন",
  4: "চার",
  5: "পাঁচ",
  6: "ছয়",
  7: "সাত",
  8: "আট",
  9: "নয়",
  10: "দশ",
  11: "এগারো",
  12: "বারো",
  13: "তেরো",
  14: "চৌদ্দ",
  15: "পনেরো",
  16: "ষোলো",
  17: "সতেরো",
  18: "আঠারো",
  19: "উনিশ",
  20: "বিশ",
  21: "একুশ",
  22: "বাইশ",
  23: "তেইশ",
  24: "চব্বিশ",
  25: "পঁচিশ",
  26: "ছাব্বিশ",
  27: "সাতাইশ",
  28: "আঠাশ",
  29: "ঊনত্রিশ",
  30: "ত্রিশ",
  31: "একত্রিশ",
  32: "বত্রিশ",
  33: "তেত্রিশ",
  34: "চৌত্রিশ",
  35: "পঁয়ত্রিশ",
  36: "ছত্রিশ",
  37: "সাঁইত্রিশ",
  38: "আটত্রিশ",
  39: "ঊনচল্লিশ",
  40: "চল্লিশ",
  41: "একচল্লিশ",
  42: "বিয়াল্লিশ",
  43: "তেতাল্লিশ",
  44: "চুয়াল্লিশ",
  45: "পঁয়তাল্লিশ",
  46: "ছেচল্লিশ",
  47: "সাতচল্লিশ",
  48: "আটচল্লিশ",
  49: "ঊনপঞ্চাশ",
  50: "পঞ্চাশ",
  51: "একান্ন",
  52: "বায়ান্ন",
  53: "তিপ্পান্ন",
  54: "চুয়ান্ন",
  55: "পঞ্চান্ন",
  56: "ছাপ্পান্ন",
  57: "সাতান্ন",
  58: "আটান্ন",
  59: "ঊনষাট",
  60: "ষাট",
  61: "একষট্টি",
  62: "বাষট্টি",
  63: "তেষট্টি",
  64: "চৌষট্টি",
  65: "পঁয়ষট্টি",
  66: "ছেষট্টি",
  67: "সাতষট্টি",
  68: "আটষট্টি",
  69: "ঊনসত্তর",
  70: "সত্তর",
  71: "একাত্তর",
  72: "বাহাত্তর",
  73: "তিয়াত্তর",
  74: "চুয়াত্তর",
  75: "পঁচাত্তর",
  76: "ছিয়াত্তর",
  77: "সাতাত্তর",
  78: "আটাত্তর",
  79: "ঊনআশি",
  80: "আশি",
  81: "একাশি",
  82: "বিরাশি",
  83: "তিরাশি",
  84: "চুরাশি",
  85: "পঁচাশি",
  86: "ছিয়াশি",
  87: "সাতাশি",
  88: "আটাশি",
  89: "ঊননব্বই",
  90: "নব্বই",
  91: "একানব্বই",
  92: "বিরানব্বই",
  93: "তিরানব্বই",
  94: "চুরানব্বই",
  95: "পঁচানব্বই",
  96: "ছিয়ানব্বই",
  97: "সাতানব্বই",
  98: "আটানব্বই",
  99: "নিরানব্বই",
};

function convertIntegerBelowCroreToWords(n: bigint): string {
  const parts: string[] = [];

  // Lakh (1,00,000)
  const lakh = n / 100000n;
  n %= 100000n;
  if (lakh > 0n) {
    parts.push(`${BN_ONES_AND_TEENS[Number(lakh)]} লক্ষ`);
  }

  // Thousand (1,000)
  const thousand = n / 1000n;
  n %= 1000n;
  if (thousand > 0n) {
    parts.push(`${BN_ONES_AND_TEENS[Number(thousand)]} হাজার`);
  }

  // Hundred (100)
  const hundred = n / 100n;
  n %= 100n;
  if (hundred > 0n) {
    parts.push(`${BN_ONES_AND_TEENS[Number(hundred)]} শত`);
  }

  // Remainder (1-99)
  if (n > 0n) {
    parts.push(BN_ONES_AND_TEENS[Number(n)]);
  }

  return parts.join(" ");
}

function convertBigIntTakaToWords(taka: bigint): string {
  if (taka === 0n) return "শূন্য";

  const parts: string[] = [];
  const oneCrore = 10000000n;

  // Crore (1,00,00,000)
  const crore = taka / oneCrore;
  const remainder = taka % oneCrore;

  if (crore > 0n) {
    // If crore >= 1 crore, recurse
    const croreWords = convertBigIntTakaToWords(crore);
    parts.push(`${croreWords} কোটি`);
  }

  if (remainder > 0n) {
    const remainderWords = convertIntegerBelowCroreToWords(remainder);
    if (remainderWords) {
      parts.push(remainderWords);
    }
  }

  return parts.join(" ");
}

export interface AmountInWordsOptions {
  /**
   * If true, input is in poisha (e.g. 100 = 1 Taka).
   * Default: true if input is BigInt, or if number is an integer without decimal fraction in currency contexts.
   */
  isPoisha?: boolean;
  includeMatro?: boolean;
}

/**
 * Converts financial amount into standard Bengali words.
 * Handles values up to crore with exact poisha attribution.
 *
 * Examples:
 * 0 -> "শূন্য টাকা মাত্র"
 * 1 -> "এক টাকা মাত্র"
 * 21 -> "একুশ টাকা মাত্র"
 * 100 -> "এক শত টাকা মাত্র"
 * 1,05,000 -> "এক লক্ষ পাঁচ হাজার টাকা মাত্র"
 * 12,34,56,789.50 -> "বারো কোটি চৌত্রিশ লক্ষ ছাপ্পান্ন হাজার সাত শত ঊননব্বই টাকা পঞ্চাশ পয়সা মাত্র"
 */
export function amountInWordsBn(
  amount: bigint | number | string,
  options?: AmountInWordsOptions
): string {
  const includeMatro = options?.includeMatro ?? true;
  let taka: bigint = 0n;
  let poisha: bigint = 0n;

  if (typeof amount === "bigint") {
    // In POS/accounting, BigInt is stored in minor units (poisha) unless options.isPoisha === false
    const isPoisha = options?.isPoisha ?? true;
    if (isPoisha) {
      const absAmount = amount < 0n ? -amount : amount;
      taka = absAmount / 100n;
      poisha = absAmount % 100n;
    } else {
      taka = amount < 0n ? -amount : amount;
      poisha = 0n;
    }
  } else if (typeof amount === "number") {
    const absVal = Math.abs(amount);
    if (options?.isPoisha === true) {
      const totalPoisha = Math.round(absVal);
      taka = BigInt(Math.floor(totalPoisha / 100));
      poisha = BigInt(totalPoisha % 100);
    } else if (options?.isPoisha === false) {
      taka = BigInt(Math.floor(absVal));
      poisha = 0n;
    } else {
      // Auto-detect: if has decimal fraction (e.g. 123456789.50) -> Taka + Poisha
      // If integer: treat as Taka
      taka = BigInt(Math.floor(absVal));
      poisha = BigInt(Math.round((absVal - Math.floor(absVal)) * 100));
    }
  } else if (typeof amount === "string") {
    const clean = amount.replace(/,/g, "").trim();
    const parsed = parseFloat(clean);
    if (isNaN(parsed)) return "শূন্য টাকা মাত্র";
    return amountInWordsBn(parsed, options);
  }

  const parts: string[] = [];

  if (taka > 0n || (taka === 0n && poisha === 0n)) {
    const takaWords = convertBigIntTakaToWords(taka);
    parts.push(`${takaWords} টাকা`);
  }

  if (poisha > 0n) {
    const poishaWords = BN_ONES_AND_TEENS[Number(poisha)] || String(poisha);
    parts.push(`${poishaWords} পয়সা`);
  }

  if (includeMatro) {
    parts.push("মাত্র");
  }

  return parts.join(" ");
}
