import { Injectable, NotFoundException, BadRequestException, ConflictException } from "@nestjs/common";
import { TenantContextService } from "../../common/database/tenant-context.service.js";
import {
  CreateCustomerGroupDto,
  UpdateCustomerGroupDto,
  BatchSetCustomerGroupPricesDto,
} from "@universal-pos/shared";

@Injectable()
export class CustomerGroupsService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async findAll(tenantId: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const groups = await tx.customerGroup.findMany({
        orderBy: { name: "asc" },
        include: {
          _count: {
            select: { customers: true, prices: true },
          },
        },
      });
      return groups;
    });
  }

  async findOne(tenantId: string, id: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const group = await tx.customerGroup.findUnique({
        where: { id },
        include: {
          prices: {
            include: {
              variant: {
                include: { product: true },
              },
              productUnit: true,
            },
          },
          _count: {
            select: { customers: true },
          },
        },
      });
      if (!group) {
        throw new NotFoundException({
          code: "CUSTOMER_GROUP_NOT_FOUND",
          message: "গ্রাহক গ্রুপ পাওয়া যায়নি",
        });
      }
      return group;
    });
  }

  async create(tenantId: string, dto: CreateCustomerGroupDto) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const existing = await tx.customerGroup.findUnique({
        where: { tenantId_name: { tenantId, name: dto.name } },
      });
      if (existing) {
        throw new ConflictException({
          code: "CUSTOMER_GROUP_EXISTS",
          message: "এই নামের গ্রাহক গ্রুপ ইতিমধ্যে বিদ্যমান",
        });
      }

      return tx.customerGroup.create({
        data: {
          tenantId,
          name: dto.name,
          discountBp: dto.discountBp ?? 0,
          creditDays: dto.creditDays ?? 0,
          isActive: dto.isActive ?? true,
        },
      });
    });
  }

  async update(tenantId: string, id: string, dto: UpdateCustomerGroupDto) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      await this.findOne(tenantId, id);

      if (dto.name) {
        const existing = await tx.customerGroup.findFirst({
          where: { tenantId, name: dto.name, id: { not: id } },
        });
        if (existing) {
          throw new ConflictException({
            code: "CUSTOMER_GROUP_EXISTS",
            message: "এই নামের গ্রাহক গ্রুপ ইতিমধ্যে বিদ্যমান",
          });
        }
      }

      return tx.customerGroup.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.discountBp !== undefined && { discountBp: dto.discountBp }),
          ...(dto.creditDays !== undefined && { creditDays: dto.creditDays }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
      });
    });
  }

  async getPrices(tenantId: string, groupId: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      await this.findOne(tenantId, groupId);
      return tx.customerGroupPrice.findMany({
        where: { customerGroupId: groupId },
        include: {
          variant: {
            include: { product: true },
          },
          productUnit: true,
        },
        orderBy: { createdAt: "desc" },
      });
    });
  }

  async setPrices(tenantId: string, groupId: string, dto: BatchSetCustomerGroupPricesDto) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      await this.findOne(tenantId, groupId);

      for (const item of dto.prices) {
        // Find existing row using raw query or findFirst to handle NULL product_unit_id cleanly
        const existing = await tx.customerGroupPrice.findFirst({
          where: {
            customerGroupId: groupId,
            variantId: item.variantId,
            productUnitId: item.productUnitId ?? null,
          },
        });

        if (existing) {
          await tx.customerGroupPrice.update({
            where: { id: existing.id },
            data: { priceMinor: item.priceMinor },
          });
        } else {
          await tx.customerGroupPrice.create({
            data: {
              tenantId,
              customerGroupId: groupId,
              variantId: item.variantId,
              productUnitId: item.productUnitId ?? null,
              priceMinor: item.priceMinor,
            },
          });
        }
      }

      return this.getPrices(tenantId, groupId);
    });
  }

  async deletePrice(tenantId: string, groupId: string, priceId: string) {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const price = await tx.customerGroupPrice.findFirst({
        where: { id: priceId, customerGroupId: groupId },
      });
      if (!price) {
        throw new NotFoundException({
          code: "PRICE_NOT_FOUND",
          message: "মূল্য পাওয়া যায়নি",
        });
      }
      await tx.customerGroupPrice.delete({ where: { id: priceId } });
      return { success: true };
    });
  }
}
