import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { TenantContextService } from "../../common/database/tenant-context.service.js";
import { SystemDbService } from "../../common/database/system-db.service.js";

export interface DueAgingCustomerBucket {
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerType: string;
  businessName: string | null;
  branchName: string;
  totalDueMinor: number;
  bucket0to30Minor: number;
  bucket31to60Minor: number;
  bucket61to90Minor: number;
  bucketOver90Minor: number;
  oldestDueDate: string | null;
  unpaidInvoicesCount: number;
}

export interface DueAgingReportResponse {
  summary: {
    totalDueMinor: number;
    bucket0to30Minor: number;
    bucket31to60Minor: number;
    bucket61to90Minor: number;
    bucketOver90Minor: number;
    customerCount: number;
    invoiceCount: number;
  };
  customers: DueAgingCustomerBucket[];
}

@Injectable()
export class DueAgingService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly systemDb: SystemDbService,
  ) {}

  async getDueAgingReport(
    tenantId: string,
    filter?: { branchId?: string },
  ): Promise<DueAgingReportResponse> {
    return this.tenantContext.runWithTenant(tenantId, async (tx) => {
      const where: Prisma.SaleWhereInput = {
        tenantId,
        status: "completed",
        dueMinor: { gt: 0n },
      };
      if (filter?.branchId) {
        where.branchId = filter.branchId;
      }

      const sales = await tx.sale.findMany({
        where,
        include: {
          customer: true,
          branch: { select: { id: true, name: true, code: true } },
        },
        orderBy: { occurredAt: "asc" },
      });

      const now = new Date();
      let totalDueMinor = 0n;
      let bucket0to30Minor = 0n;
      let bucket31to60Minor = 0n;
      let bucket61to90Minor = 0n;
      let bucketOver90Minor = 0n;

      const customerMap = new Map<string, DueAgingCustomerBucket>();

      for (const s of sales) {
        const due = BigInt(s.dueMinor);
        totalDueMinor += due;

        const refDate = s.dueDate ? new Date(s.dueDate) : (s.occurredAt || s.createdAt);
        const ageDays = Math.floor((now.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24));

        let b0 = 0n;
        let b31 = 0n;
        let b61 = 0n;
        let bover = 0n;

        if (ageDays <= 30) {
          bucket0to30Minor += due;
          b0 = due;
        } else if (ageDays <= 60) {
          bucket31to60Minor += due;
          b31 = due;
        } else if (ageDays <= 90) {
          bucket61to90Minor += due;
          b61 = due;
        } else {
          bucketOver90Minor += due;
          bover = due;
        }

        const cId = s.customerId || "walk-in";
        const cName = s.customer?.name || "Walk-in Customer";
        const cPhone = s.customer?.phone || "-";
        const cType = s.customer?.customerType || "retail";
        const bName = s.customer?.businessName || null;

        const existing = customerMap.get(cId) || {
          customerId: cId,
          customerName: cName,
          customerPhone: cPhone,
          customerType: cType,
          businessName: bName,
          branchName: s.branch.name,
          totalDueMinor: 0,
          bucket0to30Minor: 0,
          bucket31to60Minor: 0,
          bucket61to90Minor: 0,
          bucketOver90Minor: 0,
          oldestDueDate: refDate.toISOString(),
          unpaidInvoicesCount: 0,
        };

        existing.totalDueMinor += Number(due);
        existing.bucket0to30Minor += Number(b0);
        existing.bucket31to60Minor += Number(b31);
        existing.bucket61to90Minor += Number(b61);
        existing.bucketOver90Minor += Number(bover);
        existing.unpaidInvoicesCount += 1;
        customerMap.set(cId, existing);
      }

      return {
        summary: {
          totalDueMinor: Number(totalDueMinor),
          bucket0to30Minor: Number(bucket0to30Minor),
          bucket31to60Minor: Number(bucket31to60Minor),
          bucket61to90Minor: Number(bucket61to90Minor),
          bucketOver90Minor: Number(bucketOver90Minor),
          customerCount: customerMap.size,
          invoiceCount: sales.length,
        },
        customers: Array.from(customerMap.values()),
      };
    });
  }

  generateCsv(report: DueAgingReportResponse): string {
    const sanitize = (cell: any) => {
      if (cell === null || cell === undefined) return '""';
      const str = String(cell);
      if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return `"${str}"`;
    };

    const headers = [
      "গ্রাহকের নাম (Customer)",
      "ফোন (Phone)",
      "ধরন (Type)",
      "প্রতিষ্ঠানের নাম (Business)",
      "০-৩০ দিন (0-30 Days)",
      "৩১-৬০ দিন (31-60 Days)",
      "৬১-৯০ দিন (61-90 Days)",
      "৯০+ দিন (90+ Days)",
      "মোট বকেয়া (Total Due)",
    ];

    const rows = report.customers.map((c) => [
      c.customerName,
      c.customerPhone,
      c.customerType,
      c.businessName || "-",
      (c.bucket0to30Minor / 100).toFixed(2),
      (c.bucket31to60Minor / 100).toFixed(2),
      (c.bucket61to90Minor / 100).toFixed(2),
      (c.bucketOver90Minor / 100).toFixed(2),
      (c.totalDueMinor / 100).toFixed(2),
    ]);

    // Totals row
    rows.push([
      "সর্বমোট (Total)",
      "-",
      "-",
      "-",
      (report.summary.bucket0to30Minor / 100).toFixed(2),
      (report.summary.bucket31to60Minor / 100).toFixed(2),
      (report.summary.bucket61to90Minor / 100).toFixed(2),
      (report.summary.bucketOver90Minor / 100).toFixed(2),
      (report.summary.totalDueMinor / 100).toFixed(2),
    ]);

    const headerLine = headers.map(sanitize).join(",");
    const dataLines = rows.map((r) => r.map(sanitize).join(","));
    return "\uFEFF" + [headerLine, ...dataLines].join("\r\n");
  }

  async checkCustomerOverdue(
    tenantId: string,
    customerId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ isOverdue: boolean; overdueAmountMinor: bigint; blockDays: number }> {
    const tenant = await this.systemDb.findTenantById(tenantId);
    const settings = (tenant?.settings as Record<string, any>) || {};
    const blockDays = Number(settings.blockSaleOnOverdueDays ?? settings.block_sale_on_overdue_days ?? 0);
    if (!blockDays || blockDays <= 0) {
      return { isOverdue: false, overdueAmountMinor: 0n, blockDays: 0 };
    }

    const unpaidSales = await tx.sale.findMany({
      where: {
        tenantId,
        customerId,
        status: "completed",
        dueMinor: { gt: 0n },
      },
      select: {
        id: true,
        dueMinor: true,
        dueDate: true,
        occurredAt: true,
        createdAt: true,
      },
    });

    const now = new Date();
    let overdueAmountMinor = 0n;

    for (const s of unpaidSales) {
      const refDate = s.dueDate ? new Date(s.dueDate) : (s.occurredAt || s.createdAt);
      const days = Math.floor((now.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24));
      if (days > blockDays) {
        overdueAmountMinor += s.dueMinor;
      }
    }

    return {
      isOverdue: overdueAmountMinor > 0n,
      overdueAmountMinor,
      blockDays,
    };
  }
}
