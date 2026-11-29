import {
  Controller,
  Get,
  Query,
  UseGuards,
  Req,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard.js";
import { PermissionsGuard } from "../../common/guards/permissions.guard.js";
import { ModuleGuard } from "../../common/guards/module.guard.js";
import { RequirePermission } from "../../common/decorators/require-permission.decorator.js";
import { RequireModule } from "../../common/decorators/require-module.decorator.js";
import { PERMISSIONS } from "@universal-pos/shared";
import type { AuthenticatedRequest } from "../../common/types/request.js";
import { DueAgingService } from "./due-aging.service.js";

@Controller("reports/due-aging")
@UseGuards(JwtAuthGuard, PermissionsGuard, ModuleGuard)
@RequireModule("b2b_wholesale")
export class DueAgingController {
  constructor(private readonly dueAgingService: DueAgingService) {}

  @Get()
  @RequirePermission(PERMISSIONS.REPORT_SALES)
  async getDueAging(
    @Req() req: AuthenticatedRequest,
    @Query("branchId") branchId?: string,
    @Query("format") format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const report = await this.dueAgingService.getDueAgingReport(req.user.tenantId, { branchId });

    if (format === "csv" && res) {
      const csv = this.dueAgingService.generateCsv(report);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="due-aging-report.csv"');
      return res.send(csv);
    }

    return report;
  }
}
