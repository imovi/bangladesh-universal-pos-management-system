import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { TenantContextService } from "../../common/database/tenant-context.service.js";
import { SystemDbService } from "../../common/database/system-db.service.js";
import {
  CreateQuotationDto,
  UpdateQuotationDto,
  resolveB2bLinePrice,
  formatDateKey,
  computeUnitDerivedPriceMinor,
  roundHalfUp,
  parseQuantityThousandths,
  formatQuantityFromThousandths,
} from "@universal-pos/shared";

@Injectable()
export class QuotationsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly systemDb: SystemDbService
  ) {}

  private async generateQuotationNumber(tx: any, tenantId: string, now: Date): Promise<string> {
    const dateKey = formatDateKey(now, "Asia/Dhaka");
    const counter = await tx.documentCounter.upsert({
      where: {
        tenantId_docType_dateKey: {
          tenantId,
          docType: "quotation",
          dateKey,
        },
      },
      update: {
        lastSeq: { increment: 1 },
      },
      create: {
        tenantId,
        docType: "quotation",
        dateKey,
        lastSeq: 1,
      },
    });

    const seqStr = String(counter.lastSeq).padStart(4, "0");
    return `QT-${dateKey}-${seqStr}`;
  }

  async findAll(tenantId: string, query?: any) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const where: any = {};
      if (query?.status) where.status = query.status;
      if (query?.customerId) where.customerId = query.customerId;
      if (query?.branchId) where.branchId = query.branchId;
      if (query?.search) {
        where.OR = [
          { quotationNumber: { contains: query.search, mode: "insensitive" } },
          { customer: { name: { contains: query.search, mode: "insensitive" } } },
          { customer: { phone: { contains: query.search, mode: "insensitive" } } },
        ];
      }

      const items = await tx.quotation.findMany({
        where,
        include: {
          customer: true,
          branch: true,
          createdByUser: { select: { id: true, name: true, email: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
      });

      // Check for expirations dynamically
      const now = new Date();
      for (const item of items) {
        if (
          item.status !== "converted" &&
          item.status !== "cancelled" &&
          item.status !== "expired" &&
          new Date(item.validUntil) < now
        ) {
          item.status = "expired";
          await tx.quotation.update({
            where: { id: item.id },
            data: { status: "expired" },
          });
        }
      }

      return items;
    });
  }

  async findOne(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const quotation = await tx.quotation.findUnique({
        where: { id },
        include: {
          customer: {
            include: { customerGroup: true },
          },
          branch: true,
          createdByUser: { select: { id: true, name: true, email: true } },
          items: {
            include: {
              variant: {
                include: {
                  product: {
                    include: { units: true, taxClass: true },
                  },
                },
              },
              productUnit: true,
            },
          },
        },
      });

      if (!quotation) {
        throw new NotFoundException({
          code: "QUOTATION_NOT_FOUND",
          message: "কোটেশন পাওয়া যায়নি",
        });
      }

      // If validUntil has passed and status is not converted/cancelled -> mark expired
      if (
        quotation.status !== "converted" &&
        quotation.status !== "cancelled" &&
        quotation.status !== "expired" &&
        new Date(quotation.validUntil) < new Date()
      ) {
        quotation.status = "expired";
        await tx.quotation.update({
          where: { id: quotation.id },
          data: { status: "expired" },
        });
      }

      return quotation;
    });
  }

  async create(tenantId: string, userId: string, dto: CreateQuotationDto, userPermissions: string[] = []) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const customer = await tx.customer.findUnique({
        where: { id: dto.customerId },
        include: { customerGroup: true },
      });

      if (!customer) {
        throw new NotFoundException({
          code: "CUSTOMER_NOT_FOUND",
          message: "গ্রাহক পাওয়া যায়নি",
        });
      }

      const branch = await tx.branch.findUnique({ where: { id: dto.branchId } });
      if (!branch) {
        throw new NotFoundException({
          code: "BRANCH_NOT_FOUND",
          message: "শাখা পাওয়া যায়নি",
        });
      }

      const tenant = await this.systemDb.findTenantById(tenantId);
      const settings = (tenant?.settings as any) || {};
      const validityDays = settings.quotationValidityDays || settings.quotation_validity_days || 7;

      const now = new Date();
      const validUntil = dto.validUntil
        ? new Date(dto.validUntil)
        : new Date(now.getTime() + validityDays * 24 * 60 * 60 * 1000);

      // Fetch group prices for customer's group
      let groupPrices: any[] = [];
      if (customer.customerGroupId) {
        groupPrices = await tx.customerGroupPrice.findMany({
          where: { customerGroupId: customer.customerGroupId },
        });
      }

      // Calculate lines
      let subtotalMinor = 0n;
      let discountMinor = 0n;
      let taxMinor = 0n;
      let totalMinor = 0n;

      const preparedItems: any[] = [];

      for (const item of dto.items) {
        const variant = await tx.productVariant.findUnique({
          where: { id: item.variantId },
          include: {
            product: { include: { taxClass: true, units: true } },
            unitPrices: true,
          },
        });

        if (!variant) {
          throw new NotFoundException({
            code: "VARIANT_NOT_FOUND",
            message: `ভ্যারিয়েন্ট ${item.variantId} পাওয়া যায়নি`,
          });
        }

        // Determine unit and factor
        let unitFactor = 1;
        let unitName = "pcs";
        let catalogLinePrice = BigInt(variant.priceMinor);

        if (item.productUnitId) {
          const pUnit = variant.product.units.find((u) => u.id === item.productUnitId);
          if (pUnit) {
            unitFactor = Number(pUnit.factor);
            unitName = pUnit.name;
            const unitPriceRow = variant.unitPrices.find((up) => up.productUnitId === item.productUnitId);
            if (unitPriceRow) {
              catalogLinePrice = BigInt(unitPriceRow.priceMinor);
            } else {
              catalogLinePrice = computeUnitDerivedPriceMinor(variant.priceMinor, unitFactor);
            }
          }
        }

        // Price resolution
        let resolvedUnitPrice = catalogLinePrice;
        if (customer.customerGroup && customer.customerGroup.isActive) {
          const res = resolveB2bLinePrice({
            group: customer.customerGroup,
            variantId: variant.id,
            productUnitId: item.productUnitId,
            unitFactor,
            catalogPriceMinor: catalogLinePrice,
            groupPrices,
          });
          resolvedUnitPrice = res.unitPriceMinor;
        }

        // Check if price override was passed
        if (item.unitPriceMinor !== undefined && item.unitPriceMinor !== null) {
          const overrideVal = BigInt(item.unitPriceMinor);
          if (overrideVal !== resolvedUnitPrice) {
            const canOverride =
              userPermissions.includes("*") ||
              userPermissions.includes("sale.price_override") ||
              userPermissions.includes("sale.price.override");
            if (!canOverride) {
              throw new ForbiddenException({
                code: "PRICE_OVERRIDE_FORBIDDEN",
                message: "মূল্য পরিবর্তন করার অনুমতি নেই",
              });
            }
            resolvedUnitPrice = overrideVal;
          }
        }

        const qtyThousandths = parseQuantityThousandths(String(item.quantity));
        const baseQtyThousandths = roundHalfUp(qtyThousandths * parseQuantityThousandths(String(unitFactor)), 1000n);
        const baseQuantityStr = formatQuantityFromThousandths(baseQtyThousandths);

        // Line math: gross = roundHalfUp(unitPriceMinor * qtyThousandths, 1000n)
        const lineGross = roundHalfUp(resolvedUnitPrice * qtyThousandths, 1000n);
        const lineDiscount = 0n;
        const lineNet = lineGross - lineDiscount;

        const taxRateBp = variant.product.taxClass?.rateBp || 0;
        const lineTax = roundHalfUp(lineNet * BigInt(taxRateBp), 10000n);
        const lineTotal = lineNet + lineTax;

        subtotalMinor += lineGross;
        discountMinor += lineDiscount;
        taxMinor += lineTax;
        totalMinor += lineTotal;

        preparedItems.push({
          tenantId,
          variantId: variant.id,
          productUnitId: item.productUnitId || null,
          unitName,
          unitFactor,
          quantity: item.quantity,
          baseQuantity: parseFloat(baseQuantityStr),
          unitPriceMinor: resolvedUnitPrice,
          discountMinor: lineDiscount,
          taxRateBp,
          taxMinor: lineTax,
          totalMinor: lineTotal,
        });
      }

      const quotationNumber = await this.generateQuotationNumber(tx, tenantId, now);

      const quotation = await tx.quotation.create({
        data: {
          tenantId,
          quotationNumber,
          customerId: customer.id,
          branchId: branch.id,
          status: "draft",
          validUntil,
          notes: dto.notes || null,
          subtotalMinor,
          discountMinor,
          taxMinor,
          totalMinor,
          createdByUserId: userId,
          items: {
            create: preparedItems,
          },
        },
        include: {
          customer: true,
          items: true,
        },
      });

      return quotation;
    });
  }

  async update(tenantId: string, id: string, dto: UpdateQuotationDto, userId: string, userPermissions: string[] = []) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const quotation = await this.findOne(tenantId, id);
      if (quotation.status !== "draft" && quotation.status !== "sent") {
        throw new BadRequestException({
          code: "QUOTATION_NOT_EDITABLE",
          message: "শুধুমাত্র ড্রাফট বা প্রেরিত কোটেশন সংশোধন করা যাবে",
        });
      }

      if (dto.items && dto.items.length > 0) {
        // Re-create items using create logic
        await tx.quotationItem.deleteMany({ where: { quotationId: id } });

        const customer = await tx.customer.findUnique({
          where: { id: dto.customerId || quotation.customerId },
          include: { customerGroup: true },
        });

        let groupPrices: any[] = [];
        if (customer?.customerGroupId) {
          groupPrices = await tx.customerGroupPrice.findMany({
            where: { customerGroupId: customer.customerGroupId },
          });
        }

        let subtotalMinor = 0n;
        let discountMinor = 0n;
        let taxMinor = 0n;
        let totalMinor = 0n;

        const preparedItems: any[] = [];
        for (const item of dto.items) {
          const variant = await tx.productVariant.findUnique({
            where: { id: item.variantId },
            include: {
              product: { include: { taxClass: true, units: true } },
              unitPrices: true,
            },
          });
          if (!variant) continue;

          let unitFactor = 1;
          let unitName = "pcs";
          let catalogLinePrice = BigInt(variant.priceMinor);

          if (item.productUnitId) {
            const pUnit = variant.product.units.find((u) => u.id === item.productUnitId);
            if (pUnit) {
              unitFactor = Number(pUnit.factor);
              unitName = pUnit.name;
              const unitPriceRow = variant.unitPrices.find((up) => up.productUnitId === item.productUnitId);
              if (unitPriceRow) {
                catalogLinePrice = BigInt(unitPriceRow.priceMinor);
              } else {
                catalogLinePrice = computeUnitDerivedPriceMinor(variant.priceMinor, unitFactor);
              }
            }
          }

          let resolvedUnitPrice = catalogLinePrice;
          if (customer?.customerGroup && customer.customerGroup.isActive) {
            const res = resolveB2bLinePrice({
              group: customer.customerGroup,
              variantId: variant.id,
              productUnitId: item.productUnitId,
              unitFactor,
              catalogPriceMinor: catalogLinePrice,
              groupPrices,
            });
            resolvedUnitPrice = res.unitPriceMinor;
          }

          if (item.unitPriceMinor !== undefined && item.unitPriceMinor !== null) {
            const overrideVal = BigInt(item.unitPriceMinor);
            if (overrideVal !== resolvedUnitPrice) {
              const canOverride =
                userPermissions.includes("*") ||
                userPermissions.includes("sale.price_override") ||
                userPermissions.includes("sale.price.override");
              if (!canOverride) {
                throw new ForbiddenException({
                  code: "PRICE_OVERRIDE_FORBIDDEN",
                  message: "মূল্য পরিবর্তন করার অনুমতি নেই",
                });
              }
              resolvedUnitPrice = overrideVal;
            }
          }

          const qtyThousandths = parseQuantityThousandths(String(item.quantity));
          const baseQtyThousandths = roundHalfUp(qtyThousandths * parseQuantityThousandths(String(unitFactor)), 1000n);
          const baseQuantityStr = formatQuantityFromThousandths(baseQtyThousandths);

          const lineGross = roundHalfUp(resolvedUnitPrice * qtyThousandths, 1000n);
          const lineTax = roundHalfUp(lineGross * BigInt(variant.product.taxClass?.rateBp || 0), 10000n);
          const lineTotal = lineGross + lineTax;

          subtotalMinor += lineGross;
          taxMinor += lineTax;
          totalMinor += lineTotal;

          preparedItems.push({
            tenantId,
            quotationId: id,
            variantId: variant.id,
            productUnitId: item.productUnitId || null,
            unitName,
            unitFactor,
            quantity: item.quantity,
            baseQuantity: parseFloat(baseQuantityStr),
            unitPriceMinor: resolvedUnitPrice,
            discountMinor: 0n,
            taxRateBp: variant.product.taxClass?.rateBp || 0,
            taxMinor: lineTax,
            totalMinor: lineTotal,
          });
        }

        await tx.quotationItem.createMany({ data: preparedItems });

        return tx.quotation.update({
          where: { id },
          data: {
            customerId: dto.customerId || undefined,
            branchId: dto.branchId || undefined,
            validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
            notes: dto.notes !== undefined ? dto.notes : undefined,
            subtotalMinor,
            discountMinor,
            taxMinor,
            totalMinor,
          },
          include: { customer: true, items: true },
        });
      }

      return tx.quotation.update({
        where: { id },
        data: {
          customerId: dto.customerId || undefined,
          branchId: dto.branchId || undefined,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
          notes: dto.notes !== undefined ? dto.notes : undefined,
        },
        include: { customer: true, items: true },
      });
    });
  }

  async markSent(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const q = await this.findOne(tenantId, id);
      if (q.status === "cancelled" || q.status === "converted" || q.status === "expired") {
        throw new BadRequestException({
          code: "INVALID_STATUS_TRANSITION",
          message: "এই অবস্থায় কোটেশন পাঠানো সম্ভব নয়",
        });
      }
      return tx.quotation.update({
        where: { id },
        data: { status: "sent" },
      });
    });
  }

  async markAccepted(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const q = await this.findOne(tenantId, id);
      if (q.status !== "sent" && q.status !== "draft") {
        throw new BadRequestException({
          code: "INVALID_STATUS_TRANSITION",
          message: "শুধুমাত্র প্রেরিত বা ড্রাফট কোটেশন গ্রহণ করা যাবে",
        });
      }
      return tx.quotation.update({
        where: { id },
        data: { status: "accepted" },
      });
    });
  }

  async cancel(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const q = await this.findOne(tenantId, id);
      if (q.status === "converted") {
        throw new BadRequestException({
          code: "QUOTATION_ALREADY_CONVERTED",
          message: "রূপান্তরিত কোটেশন বাতিল করা সম্ভব নয়",
        });
      }
      return tx.quotation.update({
        where: { id },
        data: { status: "cancelled" },
      });
    });
  }

  /**
   * Loads quotation into POS cart lines.
   */
  async loadQuotationForPos(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (_tx) => {
      const quotation = await this.findOne(tenantId, id);

      if (quotation.status === "expired" || new Date(quotation.validUntil) < new Date()) {
        throw new ConflictException({
          code: "QUOTATION_EXPIRED",
          message: "কোটেশনের মেয়াদ উত্তীর্ণ হয়ে গেছে",
        });
      }

      if (quotation.status === "converted") {
        throw new ConflictException({
          code: "QUOTATION_ALREADY_CONVERTED",
          message: "কোটেশনটি ইতিমধ্যে বিক্রয়ে রূপান্তরিত হয়েছে",
        });
      }

      if (quotation.status === "cancelled") {
        throw new BadRequestException({
          code: "QUOTATION_CANCELLED",
          message: "কোটেশনটি বাতিল করা হয়েছে",
        });
      }

      return {
        quotationId: quotation.id,
        quotationNumber: quotation.quotationNumber,
        customerId: quotation.customerId,
        customer: quotation.customer,
        items: quotation.items.map((it) => ({
          variantId: it.variantId,
          productUnitId: it.productUnitId,
          unitName: it.unitName,
          unitFactor: it.unitFactor,
          quantity: Number(it.quantity),
          unitPriceMinor: it.unitPriceMinor,
          quotedQuantity: Number(it.quantity),
          quotedPriceMinor: it.unitPriceMinor,
        })),
      };
    });
  }
}
