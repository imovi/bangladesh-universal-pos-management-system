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
import {
  CreateQuotationSchema,
  UpdateQuotationSchema,
} from "@universal-pos/shared";
import { QuotationsService } from "./quotations.service.js";

@Controller("quotations")
@UseGuards(JwtAuthGuard, PermissionsGuard, ModuleGuard)
@RequireModule("b2b_wholesale")
export class QuotationsController {
  constructor(private readonly quotationsService: QuotationsService) {}

  @Get()
  @RequirePermission(PERMISSIONS.QUOTATION_VIEW)
  async findAll(@Req() req: any, @Query() query: any) {
    return this.quotationsService.findAll(req.user.tenantId, query);
  }

  @Post()
  @RequirePermission(PERMISSIONS.QUOTATION_MANAGE)
  async create(@Req() req: any, @Body() body: unknown) {
    const parse = CreateQuotationSchema.safeParse(body);
    if (!parse.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "কোটেশন তথ্য সঠিক নয়",
        errors: parse.error.flatten(),
      });
    }
    const userId = req.user.sub || req.user.userId || req.user.id;
    const permissions = req.user.isOwner
      ? ["*", ...(req.user.permissions || [])]
      : (req.user.permissions || []);
    return this.quotationsService.create(req.user.tenantId, userId, parse.data, permissions);
  }

  @Get(":id")
  @RequirePermission(PERMISSIONS.QUOTATION_VIEW)
  async findOne(@Req() req: any, @Param("id") id: string) {
    return this.quotationsService.findOne(req.user.tenantId, id);
  }

  @Patch(":id")
  @RequirePermission(PERMISSIONS.QUOTATION_MANAGE)
  async update(@Req() req: any, @Param("id") id: string, @Body() body: unknown) {
    const parse = UpdateQuotationSchema.safeParse(body);
    if (!parse.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "কোটেশন তথ্য সঠিক নয়",
        errors: parse.error.flatten(),
      });
    }
    const userId = req.user.sub || req.user.userId || req.user.id;
    const permissions = req.user.isOwner
      ? ["*", ...(req.user.permissions || [])]
      : (req.user.permissions || []);
    return this.quotationsService.update(req.user.tenantId, id, parse.data, userId, permissions);
  }

  @Patch(":id/sent")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.QUOTATION_MANAGE)
  async markSentPatch(@Req() req: any, @Param("id") id: string) {
    return this.quotationsService.markSent(req.user.tenantId, id);
  }

  @Post(":id/send")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.QUOTATION_MANAGE)
  async markSentPost(@Req() req: any, @Param("id") id: string) {
    return this.quotationsService.markSent(req.user.tenantId, id);
  }

  @Patch(":id/accepted")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.QUOTATION_MANAGE)
  async markAcceptedPatch(@Req() req: any, @Param("id") id: string) {
    return this.quotationsService.markAccepted(req.user.tenantId, id);
  }

  @Post(":id/accept")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.QUOTATION_MANAGE)
  async markAcceptedPost(@Req() req: any, @Param("id") id: string) {
    return this.quotationsService.markAccepted(req.user.tenantId, id);
  }

  @Patch(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.QUOTATION_MANAGE)
  async cancelPatch(@Req() req: any, @Param("id") id: string) {
    return this.quotationsService.cancel(req.user.tenantId, id);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.QUOTATION_MANAGE)
  async cancelPost(@Req() req: any, @Param("id") id: string) {
    return this.quotationsService.cancel(req.user.tenantId, id);
  }

  @Post(":id/load")
  @RequirePermission(PERMISSIONS.QUOTATION_VIEW)
  async loadForPos(@Req() req: any, @Param("id") id: string) {
    return this.quotationsService.loadQuotationForPos(req.user.tenantId, id);
  }
}
