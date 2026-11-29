import { Module } from "@nestjs/common";
import { CustomerGroupsController } from "./customer-groups.controller.js";
import { CustomerGroupsService } from "./customer-groups.service.js";
import { QuotationsController } from "./quotations.controller.js";
import { QuotationsService } from "./quotations.service.js";
import { ChallansController } from "./challans.controller.js";
import { ChallansService } from "./challans.service.js";
import { DueAgingController } from "./due-aging.controller.js";
import { DueAgingService } from "./due-aging.service.js";
import { TenantContextService } from "../../common/database/tenant-context.service.js";
import { SystemDbService } from "../../common/database/system-db.service.js";
import { PrismaService } from "../../common/database/prisma.service.js";
import { ConfigService } from "../../common/config/config.service.js";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ModulesModule } from "../modules/modules.module.js";

@Module({
  imports: [AuthModule, AuditModule, ModulesModule],
  controllers: [
    CustomerGroupsController,
    QuotationsController,
    ChallansController,
    DueAgingController,
  ],
  providers: [
    CustomerGroupsService,
    QuotationsService,
    ChallansService,
    DueAgingService,
    TenantContextService,
    SystemDbService,
    PrismaService,
    ConfigService,
  ],
  exports: [
    CustomerGroupsService,
    QuotationsService,
    ChallansService,
    DueAgingService,
  ],
})
export class B2bModule {}
