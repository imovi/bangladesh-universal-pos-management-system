import { describe, it, expect } from "vitest";
import { resolveB2bLinePrice, amountInWordsBn, allocateQuotationPrices } from "../src/b2b.js";

describe("Phase 2.2: B2B Pricing & Bengali Amount in Words", () => {
  describe("resolveB2bLinePrice()", () => {
    const groupActive = {
      id: "group-wholesaler",
      name: "পাইকারি",
      discountBp: 500, // 5%
      isActive: true,
    };

    const groupInactive = {
      id: "group-inactive",
      name: "নিষ্ক্রিয়",
      discountBp: 1000,
      isActive: false,
    };

    const variantId = "var-hcl-01";
    const canUnitId = "unit-can-5l";
    const drumUnitId = "unit-drum-200l";

    const groupPrices = [
      // Base price for variant with no unit: 160000 poisha (৳1,600/L)
      {
        customerGroupId: "group-wholesaler",
        variantId,
        productUnitId: null,
        priceMinor: 160000,
      },
      // Override for 200L drum: 30000000 poisha (৳3,00,000)
      {
        customerGroupId: "group-wholesaler",
        variantId,
        productUnitId: drumUnitId,
        priceMinor: 30000000,
      },
    ];

    it("Tier 1: CustomerGroupPrice for G + variant + unit override takes top precedence", () => {
      const res = resolveB2bLinePrice({
        group: groupActive,
        variantId,
        productUnitId: drumUnitId,
        unitFactor: 200,
        catalogPriceMinor: 34000000, // normal 200L drum catalog is ৳3,40,000
        groupPrices,
      });

      expect(res.source).toBe("group_unit_override");
      expect(res.unitPriceMinor).toBe(30000000n);
      expect(res.originalUnitPriceMinor).toBe(34000000n);
    });

    it("Tier 2: CustomerGroupPrice for G + variant without unit × unit factor (rounded half up)", () => {
      // 5L Can: factor = 5. Group base price = 160000.
      // Derived = 160000 * 5 = 800000 poisha (৳8,000)
      const res = resolveB2bLinePrice({
        group: groupActive,
        variantId,
        productUnitId: canUnitId,
        unitFactor: 5,
        catalogPriceMinor: 850000, // catalog is ৳8,500
        groupPrices,
      });

      expect(res.source).toBe("group_derived");
      expect(res.unitPriceMinor).toBe(800000n);
      expect(res.originalUnitPriceMinor).toBe(850000n);
    });

    it("Tier 3: Normal catalog price minus G's discountBp (rounded half up)", () => {
      // Variant with no group price rows
      // Catalog price: ৳1,000 = 100000 poisha. Discount 500 bp (5%) -> 5000 poisha discount -> 95000 poisha
      const res = resolveB2bLinePrice({
        group: groupActive,
        variantId: "other-variant",
        catalogPriceMinor: 100000,
        groupPrices,
      });

      expect(res.source).toBe("group_discount_bp");
      expect(res.unitPriceMinor).toBe(95000n);
      expect(res.originalUnitPriceMinor).toBe(100000n);
      expect(res.discountBpApplied).toBe(500);
    });

    it("Tier 3 rounding test: discountBp 333 on ৳225.50 rounds half up", () => {
      // ৳225.50 = 22550 poisha
      // discountBp = 333
      // 22550 * 333 = 7509150 / 10000 = 750.915 -> 751 poisha discount
      // 22550 - 751 = 21799 poisha
      const groupWithOddDiscount = {
        id: "odd-group",
        discountBp: 333,
        isActive: true,
      };

      const res = resolveB2bLinePrice({
        group: groupWithOddDiscount,
        variantId: "some-variant",
        catalogPriceMinor: 22550,
        groupPrices: [],
      });

      expect(res.source).toBe("group_discount_bp");
      expect(res.unitPriceMinor).toBe(21799n);
      expect(res.originalUnitPriceMinor).toBe(22550n);
    });

    it("Tier 4: No group or inactive group uses normal catalog price", () => {
      const resInactive = resolveB2bLinePrice({
        group: groupInactive,
        variantId,
        catalogPriceMinor: 170000,
        groupPrices,
      });
      expect(resInactive.source).toBe("catalog");
      expect(resInactive.unitPriceMinor).toBe(170000n);

      const resNoGroup = resolveB2bLinePrice({
        group: null,
        variantId,
        catalogPriceMinor: 170000,
        groupPrices,
      });
      expect(resNoGroup.source).toBe("catalog");
      expect(resNoGroup.unitPriceMinor).toBe(170000n);
    });
  });

  describe("amountInWordsBn()", () => {
    it("converts 0 -> শূন্য টাকা মাত্র", () => {
      expect(amountInWordsBn(0)).toBe("শূন্য টাকা মাত্র");
    });

    it("converts 1 -> এক টাকা মাত্র", () => {
      expect(amountInWordsBn(1)).toBe("এক টাকা মাত্র");
    });

    it("converts 21 -> একুশ টাকা মাত্র", () => {
      expect(amountInWordsBn(21)).toBe("একুশ টাকা মাত্র");
    });

    it("converts 100 -> এক শত টাকা মাত্র", () => {
      expect(amountInWordsBn(100)).toBe("এক শত টাকা মাত্র");
    });

    it("converts 1,05,000 -> এক লক্ষ পাঁচ হাজার টাকা মাত্র", () => {
      expect(amountInWordsBn(105000)).toBe("এক লক্ষ পাঁচ হাজার টাকা মাত্র");
      expect(amountInWordsBn("1,05,000")).toBe("এক লক্ষ পাঁচ হাজার টাকা মাত্র");
    });

    it("converts 12,34,56,789.50 (with poisha)", () => {
      const expected = "বারো কোটি চৌত্রিশ লক্ষ ছাপ্পান্ন হাজার সাত শত ঊননব্বই টাকা পঞ্চাশ পয়সা মাত্র";
      expect(amountInWordsBn(123456789.50)).toBe(expected);
      expect(amountInWordsBn("12,34,56,789.50")).toBe(expected);
      // As BigInt poisha
      expect(amountInWordsBn(12345678950n)).toBe(expected);
    });

    it("handles large amounts with multiple crores", () => {
      // 100 crore
      expect(amountInWordsBn(1000000000)).toBe("এক শত কোটি টাকা মাত্র");
    });
  });

  describe("allocateQuotationPrices()", () => {
    const drumVariantId = "var-hcl-drum";
    const drumUnitId = "unit-drum-200l";
    const quotedDrumPriceMinor = 790000n; // ৳7,900
    const normalGroupPriceMinor = 850000n; // ৳8,500

    it("quote 1 drum; sale has two lines of 1 drum -> first line ৳7,900, second line normal group price", () => {
      const quotationItems = [
        {
          id: "qi-1",
          variantId: drumVariantId,
          productUnitId: drumUnitId,
          quantity: "1",
          unitPriceMinor: quotedDrumPriceMinor,
        },
      ];
      const lines = [
        {
          variantId: drumVariantId,
          productUnitId: drumUnitId,
          quantity: 1,
          normalUnitPriceMinor: normalGroupPriceMinor,
        },
        {
          variantId: drumVariantId,
          productUnitId: drumUnitId,
          quantity: 1,
          normalUnitPriceMinor: normalGroupPriceMinor,
        },
      ];

      const allocations = allocateQuotationPrices(lines, quotationItems);
      expect(allocations).toHaveLength(2);

      // First line gets ৳7,900 quoted price
      expect(allocations[0].isQuotationPriced).toBe(true);
      expect(allocations[0].unitPriceMinor).toBe(790000n);
      expect(allocations[0].quotationItemId).toBe("qi-1");

      // Second line gets normal group price ৳8,500
      expect(allocations[1].isQuotationPriced).toBe(false);
      expect(allocations[1].unitPriceMinor).toBe(850000n);
    });

    it("quote 2 drums; sale has two lines of 1 drum -> both ৳7,900", () => {
      const quotationItems = [
        {
          id: "qi-2",
          variantId: drumVariantId,
          productUnitId: drumUnitId,
          quantity: "2",
          unitPriceMinor: quotedDrumPriceMinor,
        },
      ];
      const lines = [
        {
          variantId: drumVariantId,
          productUnitId: drumUnitId,
          quantity: 1,
          normalUnitPriceMinor: normalGroupPriceMinor,
        },
        {
          variantId: drumVariantId,
          productUnitId: drumUnitId,
          quantity: 1,
          normalUnitPriceMinor: normalGroupPriceMinor,
        },
      ];

      const allocations = allocateQuotationPrices(lines, quotationItems);
      expect(allocations).toHaveLength(2);

      expect(allocations[0].isQuotationPriced).toBe(true);
      expect(allocations[0].unitPriceMinor).toBe(790000n);
      expect(allocations[1].isQuotationPriced).toBe(true);
      expect(allocations[1].unitPriceMinor).toBe(790000n);
    });

    it("quote 2 drums; sale has one line of 3 drums -> whole line normal price", () => {
      const quotationItems = [
        {
          id: "qi-3",
          variantId: drumVariantId,
          productUnitId: drumUnitId,
          quantity: "2",
          unitPriceMinor: quotedDrumPriceMinor,
        },
      ];
      const lines = [
        {
          variantId: drumVariantId,
          productUnitId: drumUnitId,
          quantity: 3,
          normalUnitPriceMinor: normalGroupPriceMinor,
        },
      ];

      const allocations = allocateQuotationPrices(lines, quotationItems);
      expect(allocations).toHaveLength(1);

      expect(allocations[0].isQuotationPriced).toBe(false);
      expect(allocations[0].unitPriceMinor).toBe(850000n);
    });

    it("quote 1.5 kg; lines 1 kg and 0.5 kg -> both quoted price", () => {
      const kgVariantId = "var-powder-kg";
      const quotedKgPriceMinor = 12000n; // ৳120
      const normalKgPriceMinor = 15000n; // ৳150

      const quotationItems = [
        {
          id: "qi-4",
          variantId: kgVariantId,
          productUnitId: null,
          quantity: "1.5",
          unitPriceMinor: quotedKgPriceMinor,
        },
      ];
      const lines = [
        {
          variantId: kgVariantId,
          productUnitId: null,
          quantity: 1,
          normalUnitPriceMinor: normalKgPriceMinor,
        },
        {
          variantId: kgVariantId,
          productUnitId: null,
          quantity: 0.5,
          normalUnitPriceMinor: normalKgPriceMinor,
        },
      ];

      const allocations = allocateQuotationPrices(lines, quotationItems);
      expect(allocations).toHaveLength(2);

      expect(allocations[0].isQuotationPriced).toBe(true);
      expect(allocations[0].unitPriceMinor).toBe(12000n);
      expect(allocations[1].isQuotationPriced).toBe(true);
      expect(allocations[1].unitPriceMinor).toBe(12000n);
    });
  });
});
