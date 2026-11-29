import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard.js";
import { PermissionsGuard } from "../../common/guards/permissions.guard.js";
import { ModuleGuard } from "../../common/guards/module.guard.js";
import { RequireModule } from "../../common/decorators/require-module.decorator.js";
import { RequirePermission } from "../../common/decorators/require-permission.decorator.js";
import { PERMISSIONS } from "@universal-pos/shared";
import { CreateDeliveryChallanSchema } from "@universal-pos/shared";
import { ChallansService } from "./challans.service.js";

@Controller("challans")
@UseGuards(JwtAuthGuard, PermissionsGuard, ModuleGuard)
@RequireModule("b2b_wholesale")
export class ChallansController {
  constructor(private readonly challansService: ChallansService) {}

  @Get()
  @RequirePermission(PERMISSIONS.CHALLAN_VIEW)
  async findAll(@Req() req: any, @Query() query: any) {
    return this.challansService.findAll(req.user.tenantId, query);
  }

  @Post()
  @RequirePermission(PERMISSIONS.CHALLAN_MANAGE)
  async create(@Req() req: any, @Body() body: unknown) {
    const parse = CreateDeliveryChallanSchema.safeParse(body);
    if (!parse.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "চালান তথ্য সঠিক নয়",
        errors: parse.error.flatten(),
      });
    }
    const userId = req.user.sub || req.user.userId || req.user.id;
    return this.challansService.create(req.user.tenantId, userId, parse.data);
  }

  @Get("by-sale/:saleId")
  @RequirePermission(PERMISSIONS.CHALLAN_VIEW)
  async getDeliverySummary(@Req() req: any, @Param("saleId") saleId: string) {
    return this.challansService.getDeliverySummaryForSale(req.user.tenantId, saleId);
  }

  @Get(":id")
  @RequirePermission(PERMISSIONS.CHALLAN_VIEW)
  async findOne(@Req() req: any, @Param("id") id: string) {
    return this.challansService.findOne(req.user.tenantId, id);
  }

  @Patch(":id/deliver")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.CHALLAN_MANAGE)
  async markDeliveredPatch(@Req() req: any, @Param("id") id: string) {
    return this.challansService.markDelivered(req.user.tenantId, id);
  }

  @Post(":id/deliver")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.CHALLAN_MANAGE)
  async markDeliveredPost(@Req() req: any, @Param("id") id: string) {
    return this.challansService.markDelivered(req.user.tenantId, id);
  }

  @Patch(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.CHALLAN_MANAGE)
  async cancelPatch(@Req() req: any, @Param("id") id: string) {
    return this.challansService.cancel(req.user.tenantId, id);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.CHALLAN_MANAGE)
  async cancelPost(@Req() req: any, @Param("id") id: string) {
    return this.challansService.cancel(req.user.tenantId, id);
  }
}
