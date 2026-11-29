import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Put,
  Param,
  Body,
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
  CreateCustomerGroupSchema,
  UpdateCustomerGroupSchema,
  BatchSetCustomerGroupPricesSchema,
} from "@universal-pos/shared";
import { CustomerGroupsService } from "./customer-groups.service.js";

@Controller("customer-groups")
@UseGuards(JwtAuthGuard, PermissionsGuard, ModuleGuard)
@RequireModule("b2b_wholesale")
export class CustomerGroupsController {
  constructor(private readonly customerGroupsService: CustomerGroupsService) {}

  @Get()
  @RequirePermission(PERMISSIONS.CUSTOMER_READ)
  async findAll(@Req() req: any) {
    return this.customerGroupsService.findAll(req.user.tenantId);
  }

  @Post()
  @RequirePermission(PERMISSIONS.CUSTOMER_MANAGE)
  async create(@Req() req: any, @Body() body: unknown) {
    const parse = CreateCustomerGroupSchema.safeParse(body);
    if (!parse.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "তথ্য সঠিক নয়",
        errors: parse.error.flatten(),
      });
    }
    return this.customerGroupsService.create(req.user.tenantId, parse.data);
  }

  @Get(":id")
  @RequirePermission(PERMISSIONS.CUSTOMER_READ)
  async findOne(@Req() req: any, @Param("id") id: string) {
    return this.customerGroupsService.findOne(req.user.tenantId, id);
  }

  @Patch(":id")
  @RequirePermission(PERMISSIONS.CUSTOMER_MANAGE)
  async update(@Req() req: any, @Param("id") id: string, @Body() body: unknown) {
    const parse = UpdateCustomerGroupSchema.safeParse(body);
    if (!parse.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "তথ্য সঠিক নয়",
        errors: parse.error.flatten(),
      });
    }
    return this.customerGroupsService.update(req.user.tenantId, id, parse.data);
  }

  @Get(":id/prices")
  @RequirePermission(PERMISSIONS.CUSTOMER_READ)
  async getPrices(@Req() req: any, @Param("id") id: string) {
    return this.customerGroupsService.getPrices(req.user.tenantId, id);
  }

  @Put(":id/prices")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.CUSTOMER_MANAGE)
  async setPrices(@Req() req: any, @Param("id") id: string, @Body() body: unknown) {
    const parse = BatchSetCustomerGroupPricesSchema.safeParse(body);
    if (!parse.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "মূল্য তালিকা সঠিক নয়",
        errors: parse.error.flatten(),
      });
    }
    return this.customerGroupsService.setPrices(req.user.tenantId, id, parse.data);
  }

  @Post(":id/prices")
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSIONS.CUSTOMER_MANAGE)
  async setPricesPost(@Req() req: any, @Param("id") id: string, @Body() body: unknown) {
    return this.setPrices(req, id, body);
  }

  @Delete(":id/prices/:priceId")
  @RequirePermission(PERMISSIONS.CUSTOMER_MANAGE)
  async deletePrice(
    @Req() req: any,
    @Param("id") id: string,
    @Param("priceId") priceId: string
  ) {
    return this.customerGroupsService.deletePrice(req.user.tenantId, id, priceId);
  }
}
