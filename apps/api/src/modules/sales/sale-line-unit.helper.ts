import { BadRequestException } from "@nestjs/common";
import {
  computeBaseQuantity,
  computeUnitDerivedPriceMinor,
} from "@universal-pos/shared";

export interface SaleLineUnitInput {
  variantId: string;
  productUnitId?: string | null;
  quantity: number | string;
  unitPriceMinor?: number | bigint;
}

export interface ResolvedSaleLineUnit {
  unitName: string;
  unitFactor: number;
  catalogPriceMinor: bigint;
  baseQuantity: number;
  priceFlags: Array<{ flag: string; details?: any }>;
}

/**
 * Shared helper for resolving unit lookup, product match, active sale unit,
 * override or derived price, baseQuantity, and allowDecimalQty check.
 * Used by sales.service.ts and exchanges.service.ts.
 */
export function resolveSaleLineUnit(
  line: SaleLineUnitInput,
  variant: any | undefined,
  options: { isOffline?: boolean; unitMap?: Map<string, any> } = {},
): ResolvedSaleLineUnit {
  const isOffline = Boolean(options.isOffline);
  const priceFlags: Array<{ flag: string; details?: any }> = [];

  let unitName = variant?.product?.baseUnit || "pcs";
  let unitFactor = 1;
  let catalogPriceMinor = variant ? BigInt(variant.priceMinor) : 0n;

  if (line.productUnitId) {
    if (!variant) {
      if (!isOffline) {
        throw new BadRequestException({
          code: "UNIT_NOT_FOUND",
          message: "একক পাওয়া যায়নি।",
        });
      } else {
        // Offline sale line with missing variant: accept offline, record review flag
        priceFlags.push({
          flag: "INACTIVE_PRODUCT_OR_VARIANT",
          details: {
            variantId: line.variantId,
            productUnitId: line.productUnitId,
            reason: "অফলাইন বিক্রয়ের পণ্য বা ভ্যারিয়েন্ট পাওয়া যায়নি।",
          },
        });
      }
    } else {
      const unit =
        options.unitMap?.get(line.productUnitId) ??
        variant.product?.units?.find(
          (u: any) => u.id === line.productUnitId,
        );
      if (!unit) {
        throw new BadRequestException({
          code: "UNIT_NOT_FOUND",
          message: "একক পাওয়া যায়নি।",
        });
      }
      if (unit.productId !== variant.productId) {
        throw new BadRequestException({
          code: "UNIT_PRODUCT_MISMATCH",
          message: "এককটি এই পণ্যের জন্য প্রযোজ্য নয়।",
        });
      }

      if (!isOffline && (!unit.isActive || !unit.isSaleUnit)) {
        throw new BadRequestException({
          code: "UNIT_NOT_ACTIVE_FOR_SALE",
          message: "এককটি বিক্রয়ের জন্য সক্রিয় নয়।",
        });
      }

      if (isOffline && (!unit.isActive || !unit.isSaleUnit)) {
        priceFlags.push({
          flag: "UNIT_DEACTIVATED",
          details: {
            variantId: line.variantId,
            productUnitId: line.productUnitId,
            reason:
              "অফলাইন বিক্রয়ে ব্যবহৃত এককটি পরবর্তীতে নিষ্ক্রিয় বা অনুপলব্ধ করা হয়েছে।",
          },
        });
      }

      unitName = unit.name;
      unitFactor = Number(unit.factor);

      const override = variant.unitPrices?.find(
        (up: any) => up.productUnitId === line.productUnitId,
      );
      if (override) {
        catalogPriceMinor = BigInt(override.priceMinor);
      } else {
        catalogPriceMinor = computeUnitDerivedPriceMinor(
          variant.priceMinor,
          unitFactor,
        );
      }
    }
  }

  const baseQuantity = computeBaseQuantity(line.quantity, unitFactor);

  // Validate allowDecimalQty: when false, both quantity and baseQuantity must be whole numbers
  const isDecimal =
    !Number.isInteger(Number(line.quantity)) ||
    !Number.isInteger(baseQuantity);
  if (isDecimal && variant?.product && !variant.product.allowDecimalQty) {
    throw new BadRequestException({
      code: "DECIMAL_QTY_NOT_ALLOWED",
      message: "এই পণ্যের জন্য ভগ্নাংশ (দশমিক) পরিমাণ গ্রহণযোগ্য নয়।",
    });
  }

  return {
    unitName,
    unitFactor,
    catalogPriceMinor,
    baseQuantity,
    priceFlags,
  };
}
