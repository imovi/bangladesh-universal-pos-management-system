import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { TenantContextService } from "../../common/database/tenant-context.service.js";
import {
  CreateDeliveryChallanDto,
  formatDateKey,
  roundHalfUp,
  parseQuantityThousandths,
} from "@universal-pos/shared";

@Injectable()
export class ChallansService {
  constructor(private readonly tenantContext: TenantContextService) {}

  private async generateChallanNumber(tx: any, tenantId: string, now: Date): Promise<string> {
    const dateKey = formatDateKey(now, "Asia/Dhaka");
    const counter = await tx.documentCounter.upsert({
      where: {
        tenantId_docType_dateKey: {
          tenantId,
          docType: "challan",
          dateKey,
        },
      },
      update: {
        lastSeq: { increment: 1 },
      },
      create: {
        tenantId,
        docType: "challan",
        dateKey,
        lastSeq: 1,
      },
    });

    const seqStr = String(counter.lastSeq).padStart(4, "0");
    return `DC-${dateKey}-${seqStr}`;
  }

  async findAll(tenantId: string, query?: any) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const where: any = {};
      if (query?.saleId) where.saleId = query.saleId;
      if (query?.branchId) where.branchId = query.branchId;
      if (query?.status) where.status = query.status;

      return tx.deliveryChallan.findMany({
        where,
        include: {
          sale: {
            include: { customer: true },
          },
          branch: true,
          createdByUser: { select: { id: true, name: true, email: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
      });
    });
  }

  async findOne(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const challan = await tx.deliveryChallan.findUnique({
        where: { id },
        include: {
          sale: {
            include: { customer: true },
          },
          branch: true,
          createdByUser: { select: { id: true, name: true, email: true } },
          items: {
            include: {
              saleItem: {
                include: {
                  variant: {
                    include: { product: true },
                  },
                  productUnit: true,
                },
              },
            },
          },
        },
      });

      if (!challan) {
        throw new NotFoundException({
          code: "CHALLAN_NOT_FOUND",
          message: "চালান পাওয়া যায়নি",
        });
      }

      return challan;
    });
  }

  async getDeliverySummaryForSale(tenantId: string, saleId: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const sale = await tx.sale.findUnique({
        where: { id: saleId },
        include: {
          items: {
            include: {
              variant: { include: { product: true } },
              productUnit: true,
              returnItems: true,
              challanItems: {
                include: { challan: true },
              },
            },
          },
        },
      });

      if (!sale) {
        throw new NotFoundException({
          code: "SALE_NOT_FOUND",
          message: "বিক্রয় রেকর্ড পাওয়া যায়নি",
        });
      }

      return sale.items.map((it) => {
        const soldQty = Number(it.quantity);
        const returnedQty = it.returnItems.reduce((acc: number, r: any) => acc + Number(r.quantity), 0);
        const activeChallanQty = it.challanItems
          .filter((ci: any) => ci.challan.status !== "cancelled")
          .reduce((acc: number, ci: any) => acc + Number(ci.quantity), 0);
        const deliveredQty = it.challanItems
          .filter((ci: any) => ci.challan.status === "delivered")
          .reduce((acc: number, ci: any) => acc + Number(ci.quantity), 0);

        const remainingToDeliver = Math.max(0, soldQty - returnedQty - activeChallanQty);

        return {
          saleItemId: it.id,
          variantId: it.variantId,
          variantName: `${it.variant.product.name} ${it.variant.sku}`.trim(),
          unitName: it.unitName,
          soldQuantity: soldQty,
          returnedQuantity: returnedQty,
          activeChallanQuantity: activeChallanQty,
          deliveredQuantity: deliveredQty,
          remainingToDeliver,
        };
      });
    });
  }

  async create(tenantId: string, userId: string, dto: CreateDeliveryChallanDto) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      // 1. Lock sale row with FOR UPDATE to prevent concurrent over-issuance
      const lockedSales = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sales
        WHERE id = ${dto.saleId}::uuid AND tenant_id = ${tenantId}::uuid
        FOR UPDATE;
      `;
      if (!lockedSales || lockedSales.length === 0) {
        throw new NotFoundException({
          code: "SALE_NOT_FOUND",
          message: "বিক্রয় রেকর্ড পাওয়া যায়নি",
        });
      }

      const sale = await tx.sale.findUnique({
        where: { id: dto.saleId },
        include: {
          customer: true,
          items: {
            include: {
              returnItems: true,
              challanItems: {
                include: { challan: true },
              },
            },
          },
        },
      });

      if (!sale) {
        throw new NotFoundException({
          code: "SALE_NOT_FOUND",
          message: "বিক্রয় রেকর্ড পাওয়া যায়নি",
        });
      }

      // Check each item's requested quantity using integer thousandths
      const preparedItems: any[] = [];
      for (const item of dto.items) {
        const saleItem = sale.items.find((si) => si.id === item.saleItemId);
        if (!saleItem) {
          throw new NotFoundException({
            code: "SALE_ITEM_NOT_FOUND",
            message: `বিক্রয় আইটেম ${item.saleItemId} পাওয়া যায়নি`,
          });
        }

        const soldQtyThousandths = parseQuantityThousandths(saleItem.quantity);
        const returnedQtyThousandths = saleItem.returnItems.reduce(
          (acc: bigint, r: any) => acc + parseQuantityThousandths(r.quantity),
          0n,
        );
        // Earlier non-cancelled challans
        const existingChallanQtyThousandths = saleItem.challanItems
          .filter((ci: any) => ci.challan.status !== "cancelled")
          .reduce((acc: bigint, ci: any) => acc + parseQuantityThousandths(ci.quantity), 0n);

        const availableQtyThousandths = soldQtyThousandths - returnedQtyThousandths - existingChallanQtyThousandths;
        const requestedQtyThousandths = parseQuantityThousandths(item.quantity);

        if (requestedQtyThousandths <= 0n) {
          throw new BadRequestException({
            code: "INVALID_CHALLAN_QUANTITY",
            message: "চালানের পরিমাণ শূন্য বা তার কম হতে পারে না",
          });
        }

        if (requestedQtyThousandths > availableQtyThousandths) {
          const availableFormatted = (Number(availableQtyThousandths) / 1000).toFixed(3);
          throw new BadRequestException({
            code: "CHALLAN_QTY_EXCEEDS_SOLD",
            message: `চালানের পরিমাণ অনুমোদিত পরিমাণের চেয়ে বেশি (বাকি রয়েছে: ${availableFormatted})`,
          });
        }

        preparedItems.push({
          tenantId,
          saleItemId: item.saleItemId,
          quantity: item.quantity,
        });
      }

      const now = new Date();
      const challanNumber = await this.generateChallanNumber(tx, tenantId, now);

      const deliveryAddress =
        dto.deliveryAddress ||
        sale.customer?.deliveryAddress ||
        sale.customer?.address ||
        null;

      const challan = await tx.deliveryChallan.create({
        data: {
          tenantId,
          challanNumber,
          saleId: sale.id,
          branchId: dto.branchId || sale.branchId,
          deliveryAddress,
          vehicleNo: dto.vehicleNo || null,
          driverName: dto.driverName || null,
          driverPhone: dto.driverPhone || null,
          notes: dto.notes || null,
          status: "issued",
          createdByUserId: userId,
          items: {
            create: preparedItems,
          },
        },
        include: {
          sale: { include: { customer: true } },
          items: {
            include: {
              saleItem: {
                include: { variant: { include: { product: true } } },
              },
            },
          },
        },
      });

      return challan;
    });
  }

  async markDelivered(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const challan = await this.findOne(tenantId, id);
      if (challan.status === "cancelled") {
        throw new BadRequestException({
          code: "CHALLAN_ALREADY_CANCELLED",
          message: "বাতিলকৃত চালান ডেলিভার্ড হিসেবে চিহ্নিত করা যাবে না",
        });
      }

      return tx.deliveryChallan.update({
        where: { id },
        data: {
          status: "delivered",
          deliveredAt: new Date(),
        },
        include: {
          sale: { include: { customer: true } },
          items: true,
        },
      });
    });
  }

  async cancel(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const challan = await this.findOne(tenantId, id);
      if (challan.status === "delivered") {
        throw new BadRequestException({
          code: "CHALLAN_ALREADY_DELIVERED",
          message: "ডেলিভার্ড চালান বাতিল করা যাবে না",
        });
      }

      return tx.deliveryChallan.update({
        where: { id },
        data: { status: "cancelled" },
        include: { items: true },
      });
    });
  }
}
