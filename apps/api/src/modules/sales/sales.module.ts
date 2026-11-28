import { Module } from "@nestjs/common";
import { SalesService } from "./sales.service.js";
import { ReturnsService } from "./returns.service.js";
import { ExchangesService } from "./exchanges.service.js";
import { SalesController } from "./sales.controller.js";
import { PosController } from "./pos.controller.js";
import { PosCatalogService } from "./pos-catalog.service.js";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { InventoryModule } from "../inventory/inventory.module.js";
import { ShiftsModule } from "../shifts/shifts.module.js";
import { ModulesModule } from "../modules/modules.module.js";
import { PrismaService } from "../../common/database/prisma.service.js";
import { TenantContextService } from "../../common/database/tenant-context.service.js";
import { ConfigService } from "../../common/config/config.service.js";
import { SystemDbService } from "../../common/database/system-db.service.js";

@Module({
  imports: [AuthModule, AuditModule, InventoryModule, ShiftsModule, ModulesModule],
  controllers: [SalesController, PosController],
  providers: [
    SalesService,
    ReturnsService,
    ExchangesService,
    PosCatalogService,
    PrismaService,
    TenantContextService,
    ConfigService,
    SystemDbService,
  ],
  exports: [SalesService, ReturnsService, ExchangesService, PosCatalogService],
})
export class SalesModule {}
