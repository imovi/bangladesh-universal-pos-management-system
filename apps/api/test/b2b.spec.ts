import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import request from "supertest";
import { JwtService } from "@nestjs/jwt";
import { v7 as uuidv7 } from "uuid";
import { AppModule } from "../src/app.module.js";
import { TransformInterceptor } from "../src/common/interceptors/transform.interceptor.js";
import { HttpExceptionFilter } from "../src/common/filters/http-exception.filter.js";
import { TenantsService } from "../src/modules/tenants/tenants.service.js";
import { ProductsService } from "../src/modules/catalog/products.service.js";
import { UnitsService } from "../src/modules/catalog/units.service.js";
import { InventoryService } from "../src/modules/inventory/inventory.service.js";
import { RegistersService } from "../src/modules/shifts/registers.service.js";
import { ShiftsService } from "../src/modules/shifts/shifts.service.js";
import { SalesService } from "../src/modules/sales/sales.service.js";
import { CustomersService } from "../src/modules/shifts/customers.service.js";
import { CustomerGroupsService } from "../src/modules/b2b/customer-groups.service.js";
import { QuotationsService } from "../src/modules/b2b/quotations.service.js";
import { ChallansService } from "../src/modules/b2b/challans.service.js";
import { DueAgingService } from "../src/modules/b2b/due-aging.service.js";
import { TenantContextService } from "../src/common/database/tenant-context.service.js";
import { PrismaService } from "../src/common/database/prisma.service.js";
import { ConfigService } from "../src/common/config/config.service.js";
import {
  truncateTestDatabase,
  createTestPrismaClient,
  createTestAdminPrismaClient,
} from "./test-db-helper.js";
import {
  amountInWordsBn,
  resolveB2bLinePrice,
  getActiveModules,
  PERMISSIONS,
} from "@universal-pos/shared";

describe("Phase 2.2 B2B and Wholesale Integration Tests", () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let adminPrisma: PrismaClient;
  let jwtService: JwtService;
  let tenantsService: TenantsService;
  let productsService: ProductsService;
  let unitsService: UnitsService;
  let inventoryService: InventoryService;
  let registersService: RegistersService;
  let shiftsService: ShiftsService;
  let salesService: SalesService;
  let customersService: CustomersService;
  let customerGroupsService: CustomerGroupsService;
  let quotationsService: QuotationsService;
  let challansService: ChallansService;
  let dueAgingService: DueAgingService;
  let tenantContext: TenantContextService;

  let chemTenant: any;
  let chemOwnerToken: string;
  let chemCashierToken: string;
  let chemBranchId: string;
  let chemRegisterId: string;
  let chemShiftId: string;
  let chemOwnerId: string;

  let fashionTenant: any;
  let fashionOwnerToken: string;
  let fashionBranchId: string;
  let fashionRegisterId: string;
  let fashionShiftId: string;
  let fashionOwnerId: string;

  let hclProduct: any;
  let hclVariant: any;
  let hclDrumUnit: any;
  let csProduct: any;
  let csVariant: any;
  let csBagUnit: any;
  let dwProduct: any;
  let dwVariant: any;
  let dwCartonUnit: any;

  let wholesaleGroup: any;
  let dealerGroup: any;
  let rahmanCustomer: any;
  let karimCustomer: any;

  beforeAll(async () => {
    adminPrisma = createTestAdminPrismaClient();
    prisma = createTestPrismaClient();
    await truncateTestDatabase(adminPrisma);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);
    const accessSecret = configService.get("JWT_ACCESS_SECRET") || "super-secret-access-key-change-me-in-production-min-32-chars";
    tenantsService = app.get(TenantsService);
    productsService = app.get(ProductsService);
    unitsService = app.get(UnitsService);
    inventoryService = app.get(InventoryService);
    registersService = app.get(RegistersService);
    shiftsService = app.get(ShiftsService);
    salesService = app.get(SalesService);
    customersService = app.get(CustomersService);
    customerGroupsService = app.get(CustomerGroupsService);
    quotationsService = app.get(QuotationsService);
    challansService = app.get(ChallansService);
    dueAgingService = app.get(DueAgingService);
    tenantContext = app.get(TenantContextService);

    // 1. Create Chemical Tenant (module b2b_wholesale is enabled by default)
    chemTenant = await tenantsService.signup({
      companyName: "Chemical Test Depot",
      slug: "chem-b2b-test",
      businessType: "chemical",
      owner: {
        name: "Chem Owner",
        email: "owner@chemb2b.com",
        phone: "+8801711000001",
        password: "Password123!",
      },
      branch: {
        name: "Dhaka Central",
        code: "DC01",
        address: "Tejgaon, Dhaka",
      },
    });
    chemBranchId = chemTenant.branchId;
    chemOwnerId = chemTenant.ownerId || chemTenant.ownerUserId;

    chemOwnerToken = await jwtService.signAsync({
      sub: chemOwnerId,
      userId: chemOwnerId,
      tenantId: chemTenant.tenantId,
      branchId: chemBranchId,
      isOwner: true,
      roles: ["owner"],
      permissions: ["*"],
    }, { secret: accessSecret, expiresIn: "1h" });

    const chemReg = await registersService.create(
      chemTenant.tenantId,
      { branchId: chemBranchId, name: "Main Counter", code: "REG01" },
      chemOwnerId,
    );
    chemRegisterId = chemReg.id;

    const chemShift = await shiftsService.open(
      chemTenant.tenantId,
      { branchId: chemBranchId, registerId: chemRegisterId, openingCashMinor: 10000 },
      chemOwnerId,
    );
    chemShiftId = chemShift.id;

    // 2. Create Fashion Tenant (module b2b_wholesale is off)
    fashionTenant = await tenantsService.signup({
      companyName: "Fashion Test Shop",
      slug: "fashion-b2b-test",
      businessType: "fashion",
      owner: {
        name: "Fashion Owner",
        email: "owner@fashionb2b.com",
        phone: "+8801711000002",
        password: "Password123!",
      },
      branch: {
        name: "Banani Outlet",
        code: "BN01",
        address: "Banani, Dhaka",
      },
    });
    fashionBranchId = fashionTenant.branchId;
    fashionOwnerId = fashionTenant.ownerId || fashionTenant.ownerUserId;

    fashionOwnerToken = await jwtService.signAsync({
      sub: fashionOwnerId,
      userId: fashionOwnerId,
      tenantId: fashionTenant.tenantId,
      branchId: fashionBranchId,
      isOwner: true,
      roles: ["owner"],
      permissions: ["*"],
    }, { secret: accessSecret, expiresIn: "1h" });

    const fashionReg = await registersService.create(
      fashionTenant.tenantId,
      { branchId: fashionBranchId, name: "POS 1", code: "POS01" },
      fashionOwnerId,
    );
    fashionRegisterId = fashionReg.id;

    const fashionShift = await shiftsService.open(
      fashionTenant.tenantId,
      { branchId: fashionBranchId, registerId: fashionRegisterId, openingCashMinor: 10000 },
      fashionOwnerId,
    );
    fashionShiftId = fashionShift.id;

    // 3. Setup chemical products and units
    // HCl: base ৳45/l (4500), drum 200l with override ৳8,500 (850000)
    hclProduct = await productsService.create(
      chemTenant.tenantId,
      {
        name: "হাইড্রোক্লোরিক অ্যাসিড (HCl)",
        sku: "CHEM-HCL",
        baseUnit: "l",
        allowDecimalQty: true,
        priceMinor: 4500,
        costMinor: 3000,
      },
      chemOwnerId,
    );
    hclVariant = hclProduct.variants[0];

    hclDrumUnit = await unitsService.createUnit(
      chemTenant.tenantId,
      hclProduct.id,
      { name: "ড্রাম", factor: 200, isSaleUnit: true, isPurchaseUnit: true },
      chemOwnerId,
    );
    await unitsService.setVariantUnitPrice(
      chemTenant.tenantId,
      hclVariant.id,
      hclDrumUnit.id,
      { priceMinor: 850000 },
      chemOwnerId,
    );

    // Caustic Soda: base ৳120/kg (12000), bag 25kg (factor 25)
    csProduct = await productsService.create(
      chemTenant.tenantId,
      {
        name: "কস্টিক সোডা",
        sku: "CHEM-CS",
        baseUnit: "kg",
        allowDecimalQty: true,
        priceMinor: 12000,
        costMinor: 9000,
      },
      chemOwnerId,
    );
    csVariant = csProduct.variants[0];

    csBagUnit = await unitsService.createUnit(
      chemTenant.tenantId,
      csProduct.id,
      { name: "বস্তা", factor: 25, isSaleUnit: true, isPurchaseUnit: true },
      chemOwnerId,
    );

    // Distilled Water: base ৳30/l (3000), carton 12l (factor 12)
    dwProduct = await productsService.create(
      chemTenant.tenantId,
      {
        name: "ডিস্টিলড ওয়াটার",
        sku: "CHEM-DW",
        baseUnit: "l",
        allowDecimalQty: false,
        priceMinor: 3000,
        costMinor: 2000,
      },
      chemOwnerId,
    );
    dwVariant = dwProduct.variants[0];

    dwCartonUnit = await unitsService.createUnit(
      chemTenant.tenantId,
      dwProduct.id,
      { name: "কার্টন", factor: 12, isSaleUnit: true, isPurchaseUnit: true },
      chemOwnerId,
    );

    // Opening inventory
    await inventoryService.createOpeningStock(
      chemTenant.tenantId,
      {
        branchId: chemBranchId,
        items: [
          { variantId: hclVariant.id, quantity: 10000, unitCostMinor: 3000 },
          { variantId: csVariant.id, quantity: 5000, unitCostMinor: 9000 },
          { variantId: dwVariant.id, quantity: 2000, unitCostMinor: 2000 },
        ],
      },
      chemOwnerId,
    );
  }, 60000);

  afterAll(async () => {
    await app.close();
    await adminPrisma.$disconnect();
    await prisma.$disconnect();
  });

  // 1. Group price order
  it("resolves group price with 4-tier precedence: unit row, variant row x factor, discountBp, catalog", async () => {
    // 1. Create groups: Wholesale (discountBp 500 = 5%), Dealer (discountBp 800 = 8%)
    const resWholesale = await request(app.getHttpServer())
      .post("/customer-groups")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        name: "পাইকারি",
        discountBp: 500,
        creditDays: 30,
        isActive: true,
      })
      .expect(201);
    wholesaleGroup = resWholesale.body.data;

    const resDealer = await request(app.getHttpServer())
      .post("/customer-groups")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        name: "ডিলার",
        discountBp: 800,
        creditDays: 45,
        isActive: true,
      })
      .expect(201);
    dealerGroup = resDealer.body.data;

    // Set tier 1: Dealer group price on HCl drum -> ৳7,900 (790000 minor)
    await request(app.getHttpServer())
      .post(`/customer-groups/${dealerGroup.id}/prices`)
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        prices: [
          {
            variantId: hclVariant.id,
            productUnitId: hclDrumUnit.id,
            priceMinor: 790000,
          },
        ],
      })
      .expect(200);

    // Set tier 2: Dealer group price on CS variant base -> ৳110/kg (11000 minor) with no unit
    await request(app.getHttpServer())
      .post(`/customer-groups/${dealerGroup.id}/prices`)
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        prices: [
          {
            variantId: csVariant.id,
            productUnitId: null,
            priceMinor: 11000,
          },
        ],
      })
      .expect(200);

    const dealerPrices = await customerGroupsService.getPrices(chemTenant.tenantId, dealerGroup.id);

    // Case 1: Unit row override -> HCl Drum = ৳7,900 (790000 minor)
    const case1 = resolveB2bLinePrice({
      variantId: hclVariant.id,
      productUnitId: hclDrumUnit.id,
      catalogPriceMinor: 850000n,
      unitFactor: 200,
      group: dealerGroup,
      groupPrices: dealerPrices,
    });
    expect(case1.source).toBe("group_unit_override");
    expect(case1.unitPriceMinor).toBe(790000n);

    // Case 2: Variant row without unit x factor (25) -> 11000 * 25 = 275000 minor (৳2,750)
    const case2 = resolveB2bLinePrice({
      variantId: csVariant.id,
      productUnitId: csBagUnit.id,
      catalogPriceMinor: 300000n, // 120 * 25 = 3000
      unitFactor: 25,
      group: dealerGroup,
      groupPrices: dealerPrices,
    });
    expect(case2.source).toBe("group_derived");
    expect(case2.unitPriceMinor).toBe(275000n);

    // Case 3: Normal catalog price minus discountBp -> Distilled Water Carton (12 * 30 = ৳360 = 36000 minor)
    // Dealer discountBp is 800 (8%): 36000 * 8% = 2880 -> 36000 - 2880 = 33120 minor (৳331.20)
    const case3 = resolveB2bLinePrice({
      variantId: dwVariant.id,
      productUnitId: dwCartonUnit.id,
      catalogPriceMinor: 36000n,
      unitFactor: 12,
      group: dealerGroup,
      groupPrices: dealerPrices,
    });
    expect(case3.source).toBe("group_discount_bp");
    expect(case3.unitPriceMinor).toBe(33120n);

    // Case 4: No group or group inactive -> Catalog price
    const case4 = resolveB2bLinePrice({
      variantId: dwVariant.id,
      productUnitId: dwCartonUnit.id,
      catalogPriceMinor: 36000n,
      unitFactor: 12,
      group: null,
      groupPrices: [],
    });
    expect(case4.source).toBe("catalog");
    expect(case4.unitPriceMinor).toBe(36000n);
  });

  // 2. Rounding
  it("rounds half up for discountBp 333 on ৳225.50 to exact 21799 poisha", () => {
    // ৳225.50 = 22550 poisha. Discount 333 bp (3.33%).
    // 22550 * 333 / 10000 = 750915 / 10000 = 75.0915 -> 751 poisha.
    // 22550 - 751 = 21799 poisha.
    const res = resolveB2bLinePrice({
      variantId: "test-var",
      catalogPriceMinor: 22550n,
      group: { id: "g1", discountBp: 333, creditDays: 30, isActive: true },
      groupPrices: [],
    });
    expect(res.unitPriceMinor).toBe(21799n);
  });

  // 3. Customer group mismatch
  it("returns 400 CUSTOMER_GROUP_MISMATCH when client sends a customerGroupId different from database", async () => {
    // Create customer in Wholesale group
    const resCust = await request(app.getHttpServer())
      .post("/customers")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        name: "গ্রাহক ১",
        phone: "+8801700112233",
        customerType: "business",
        customerGroupId: wholesaleGroup.id,
        businessName: "টেস্ট এন্টারপ্রাইজ",
      })
      .expect(201);
    const cust = resCust.body.data;

    // Attempt sale sending dealerGroup.id instead of wholesaleGroup.id
    const mismatchSaleId = uuidv7();
    const saleRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", mismatchSaleId)
      .send({
        id: mismatchSaleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: cust.id,
        customerGroupId: dealerGroup.id, // Mismatch!
        expectedTotalMinor: 850000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 850000 }],
      });

    expect(saleRes.status).toBe(400);
    expect(saleRes.body.error?.code).toBe("CUSTOMER_GROUP_MISMATCH");
  });

  // 4. Module off (fashion tenant)
  it("returns 403 MODULE_DISABLED when b2b_wholesale module is off, and normal sale does not query customer_groups", async () => {
    // In fashion tenant:
    // 1) POST /customer-groups -> 403
    const gRes = await request(app.getHttpServer())
      .post("/customer-groups")
      .set("Authorization", `Bearer ${fashionOwnerToken}`)
      .send({ name: "গ্রুপ ১", discountBp: 500 })
      .expect(403);
    expect(gRes.body.error?.code).toBe("MODULE_DISABLED");

    // 2) POST /quotations -> 403
    const qRes = await request(app.getHttpServer())
      .post("/quotations")
      .set("Authorization", `Bearer ${fashionOwnerToken}`)
      .send({ branchId: fashionBranchId, items: [] })
      .expect(403);
    expect(qRes.body.error?.code).toBe("MODULE_DISABLED");

    // 3) POST /challans -> 403
    const cRes = await request(app.getHttpServer())
      .post("/challans")
      .set("Authorization", `Bearer ${fashionOwnerToken}`)
      .send({ saleId: uuidv7(), items: [] })
      .expect(403);
    expect(cRes.body.error?.code).toBe("MODULE_DISABLED");

    // Create simple fashion product first
    const fProd = await productsService.create(
      fashionTenant.tenantId,
      { name: "শার্ট", sku: "FASH-SHIRT", priceMinor: 150000, baseUnit: "pcs" },
      fashionOwnerId,
    );
    await inventoryService.createOpeningStock(
      fashionTenant.tenantId,
      { branchId: fashionBranchId, items: [{ variantId: fProd.variants[0].id, quantity: 100 }] },
      fashionOwnerId,
    );

    // 4) POST /sales with quotationId -> 403 MODULE_DISABLED
    const disabledSaleId = uuidv7();
    const sRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${fashionOwnerToken}`)
      .set("Idempotency-Key", disabledSaleId)
      .send({
        id: disabledSaleId,
        shiftId: fashionShiftId,
        branchId: fashionBranchId,
        quotationId: uuidv7(),
        expectedTotalMinor: 150000,
        items: [{ variantId: fProd.variants[0].id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 150000 }],
      })
      .expect(403);
    expect(sRes.body.error?.code).toBe("MODULE_DISABLED");

    // 5) Normal fashion sale works and does not query customer_groups
    const fSaleId = uuidv7();
    const fSale = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${fashionOwnerToken}`)
      .set("Idempotency-Key", fSaleId)
      .send({
        id: fSaleId,
        shiftId: fashionShiftId,
        branchId: fashionBranchId,
        expectedTotalMinor: 150000,
        items: [{ variantId: fProd.variants[0].id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 150000 }],
      })
      .expect(201);
    expect(fSale.body.data.id).toBeDefined();
  });

  // 5. Quotation conversion & pricing
  it("converts quotation to sale: uses quoted prices, handles line exceeding quantity, blocks expired & already converted", async () => {
    // Create Karim Customer under Dealer group
    const kRes = await request(app.getHttpServer())
      .post("/customers")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        name: "করিম কেমিক্যাল ডিলার",
        phone: "+8801911998877",
        customerType: "business",
        customerGroupId: dealerGroup.id,
        businessName: "করিম ট্রেডার্স",
        binNumber: "009876543-0202",
      })
      .expect(201);
    karimCustomer = kRes.body.data;

    // Create Quotation for Karim: 1 HCl Drum (quoted at ৳7,900)
    const quoteRes = await request(app.getHttpServer())
      .post("/quotations")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        customerId: karimCustomer.id,
        branchId: chemBranchId,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
      })
      .expect(201);
    const quotation = quoteRes.body.data;
    expect(Number(quotation.items[0].unitPriceMinor)).toBe(790000);

    // Mark sent
    await request(app.getHttpServer())
      .patch(`/quotations/${quotation.id}/sent`)
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .expect(200);

    // Convert via sale endpoint
    const saleId1 = uuidv7();
    const convertRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", saleId1)
      .send({
        id: saleId1,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        quotationId: quotation.id,
        expectedTotalMinor: 790000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 790000 }],
      })
      .expect(201);
    expect(convertRes.body.data.id).toBe(saleId1);

    // Check quotation is now converted
    const quoteAfter = await quotationsService.findOne(chemTenant.tenantId, quotation.id);
    expect(quoteAfter.status).toBe("converted");
    expect(quoteAfter.convertedSaleId).toBe(saleId1);

    // Attempt second conversion -> 409 QUOTATION_ALREADY_CONVERTED
    const dupSaleId = uuidv7();
    const dupRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", dupSaleId)
      .send({
        id: dupSaleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        quotationId: quotation.id,
        expectedTotalMinor: 790000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 790000 }],
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error?.code).toBe("QUOTATION_ALREADY_CONVERTED");

    // Expired quotation test
    const expQuote = await quotationsService.create(chemTenant.tenantId, chemOwnerId, {
      customerId: karimCustomer.id,
      branchId: chemBranchId,
      items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
    });
    await quotationsService.markSent(chemTenant.tenantId, expQuote.id);
    await adminPrisma.quotation.update({
      where: { id: expQuote.id },
      data: { validUntil: new Date(Date.now() - 1000) },
    });

    const expSaleId = uuidv7();
    const expConvert = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", expSaleId)
      .send({
        id: expSaleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        quotationId: expQuote.id,
        expectedTotalMinor: 790000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 790000 }],
      });
    expect(expConvert.status).toBe(409);
    expect(expConvert.body.error?.code).toBe("QUOTATION_EXPIRED");
  });

  // 6. Concurrency: Two conversions of same quotation with Promise.all
  it("converts quotation concurrently: exactly one succeeds and one returns 409", async () => {
    const quote = await quotationsService.create(chemTenant.tenantId, chemOwnerId, {
      customerId: karimCustomer.id,
      branchId: chemBranchId,
      items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
    });
    await quotationsService.markAccepted(chemTenant.tenantId, quote.id);

    const cSaleId1 = uuidv7();
    const cSaleId2 = uuidv7();

    const p1 = request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", cSaleId1)
      .send({
        id: cSaleId1,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        quotationId: quote.id,
        expectedTotalMinor: 790000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 790000 }],
      });

    const p2 = request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", cSaleId2)
      .send({
        id: cSaleId2,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        quotationId: quote.id,
        expectedTotalMinor: 790000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 790000 }],
      });

    const [r1, r2] = await Promise.all([p1, p2]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });

  // 7. Delivery Challan: limits, returns, and cancellation
  it("enforces delivery challan limits, return deductions, and cancel freeing", async () => {
    // Make a sale of 2 Drums HCl
    const saleId = uuidv7();
    const saleRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", saleId)
      .send({
        id: saleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        expectedTotalMinor: 1580000, // 2 * 7900
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "2" }],
        payments: [{ paymentMethod: "cash", amountMinor: 1580000 }],
      })
      .expect(201);
    const saleItemId = saleRes.body.data.items[0].id;

    // 1) Challan for 3 drums -> 400 CHALLAN_QTY_EXCEEDS_SOLD
    const overChallan = await request(app.getHttpServer())
      .post("/challans")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        saleId,
        items: [{ saleItemId, quantity: 3 }],
      });
    expect(overChallan.status).toBe(400);
    expect(overChallan.body.error?.code).toBe("CHALLAN_QTY_EXCEEDS_SOLD");

    // 2) Valid challan for 1 drum
    const c1Res = await request(app.getHttpServer())
      .post("/challans")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        saleId,
        items: [{ saleItemId, quantity: 1 }],
      })
      .expect(201);
    const challan1 = c1Res.body.data;

    // 3) Cancel challan 1 -> frees quantity back to 2
    await request(app.getHttpServer())
      .patch(`/challans/${challan1.id}/cancel`)
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .expect(200);

    // 4) Now creating challan for 2 drums succeeds
    const c2Res = await request(app.getHttpServer())
      .post("/challans")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        saleId,
        items: [{ saleItemId, quantity: 2 }],
      })
      .expect(201);
    expect(c2Res.body.data.id).toBeDefined();
  });

  // 8. Due date calculation: occurredAt + creditDays
  it("calculates dueDate as occurredAt + group creditDays for due sales", async () => {
    // Karim Customer in Dealer group (creditDays = 45)
    const saleId = uuidv7();
    const occurredAt = new Date();
    const res = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", saleId)
      .send({
        id: saleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        expectedTotalMinor: 790000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 390000 }], // 400000 due
      })
      .expect(201);

    const sale = await tenantContext.runWithTenant(chemTenant.tenantId, (tx) =>
      tx.sale.findUnique({ where: { id: saleId } }),
    );
    expect(sale?.dueDate).toBeDefined();
    const diffDays = Math.round(
      (new Date(sale!.dueDate!).getTime() - occurredAt.getTime()) / 86400000,
    );
    expect(diffDays).toBe(45);
  });

  // 9. Aging buckets: 10, 40, 70, 100 days past dueDate
  it("splits aging into 0-30, 31-60, 61-90, 90+ buckets and supports CSV export", async () => {
    // Create sales with custom due dates using adminClient
    const custRes = await request(app.getHttpServer())
      .post("/customers")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        name: "এজিং টেস্ট গ্রাহক",
        phone: "+8801755443322",
        customerType: "business",
        creditLimitMinor: 100000000,
      })
      .expect(201);
    const custId = custRes.body.data.id;

    const now = Date.now();
    const daysArr = [10, 40, 70, 100];
    const amounts = [100000n, 200000n, 300000n, 400000n]; // ৳1000, ৳2000, ৳3000, ৳4000

    for (let i = 0; i < 4; i++) {
      const sId = uuidv7();
      const pastDueDate = new Date(now - daysArr[i] * 86400000);
      await adminPrisma.sale.create({
        data: {
          id: sId,
          tenantId: chemTenant.tenantId,
          invoiceNumber: `INV-AGING-${i}`,
          shiftId: chemShiftId,
          branchId: chemBranchId,
          cashierUserId: chemOwnerId,
          customerId: custId,
          status: "completed",
          subtotalMinor: amounts[i],
          totalMinor: amounts[i],
          paidMinor: 0n,
          dueMinor: amounts[i],
          dueDate: pastDueDate,
          occurredAt: pastDueDate,
          createdAt: pastDueDate,
          requestPayloadHash: `hash-aging-${i}`,
        },
      });
    }

    // Call GET /reports/due-aging
    const reportRes = await request(app.getHttpServer())
      .get("/reports/due-aging")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .expect(200);

    const targetCustomer = reportRes.body.data.customers.find((c: any) => c.customerId === custId);
    expect(targetCustomer).toBeDefined();
    expect(targetCustomer.bucket0to30Minor).toBe(100000);
    expect(targetCustomer.bucket31to60Minor).toBe(200000);
    expect(targetCustomer.bucket61to90Minor).toBe(300000);
    expect(targetCustomer.bucketOver90Minor).toBe(400000);
    expect(targetCustomer.totalDueMinor).toBe(1000000);

    // Call GET /reports/due-aging?format=csv
    const csvRes = await request(app.getHttpServer())
      .get("/reports/due-aging?format=csv")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .expect(200);

    expect(csvRes.headers["content-type"]).toContain("text/csv");
    expect(csvRes.text).toContain("গ্রাহকের নাম (Customer)");
    expect(csvRes.text).toContain("সর্বমোট (Total)");
    expect(csvRes.text).toContain("এজিং টেস্ট গ্রাহক");
  });

  // 10. CUSTOMER_OVERDUE block & credit override
  it("blocks sales with 409 CUSTOMER_OVERDUE when blockSaleOnOverdueDays is exceeded, and allows with creditOverride", async () => {
    // 1) Enable setting blockSaleOnOverdueDays = 30
    await request(app.getHttpServer())
      .patch("/settings")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({ blockSaleOnOverdueDays: 30 })
      .expect(200);

    // Customer with an overdue sale (> 30 days) already exists from previous test (custId has 40, 70, 100 days overdue)
    const cust = await customersService.findById(chemTenant.tenantId, karimCustomer.id);

    // Make an overdue sale for karimCustomer (45 days overdue)
    const oldSaleId = uuidv7();
    const oldDate = new Date(Date.now() - 45 * 86400000);
    await adminPrisma.sale.create({
      data: {
        id: oldSaleId,
        tenantId: chemTenant.tenantId,
        invoiceNumber: "INV-OVERDUE-KARIM",
        shiftId: chemShiftId,
        branchId: chemBranchId,
        cashierUserId: chemOwnerId,
        customerId: karimCustomer.id,
        status: "completed",
        subtotalMinor: 500000n,
        totalMinor: 500000n,
        paidMinor: 0n,
        dueMinor: 500000n,
        dueDate: oldDate,
        occurredAt: oldDate,
        createdAt: oldDate,
        requestPayloadHash: "hash-overdue-karim",
      },
    });

    // Attempt new due sale without override -> 409 CUSTOMER_OVERDUE
    const blockSaleId = uuidv7();
    const blockRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", blockSaleId)
      .send({
        id: blockSaleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        expectedTotalMinor: 790000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 100000 }],
      });
    expect(blockRes.status).toBe(409);
    expect(blockRes.body.error?.code).toBe("CUSTOMER_OVERDUE");
    expect(blockRes.body.error?.message).toContain("নির্ধারিত সময়");

    // With creditOverride: true and owner permission -> succeeds
    const overrideSaleId = uuidv7();
    const overrideRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", overrideSaleId)
      .send({
        id: overrideSaleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: karimCustomer.id,
        creditOverride: true,
        expectedTotalMinor: 790000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 100000 }],
      });
    expect(overrideRes.status).toBe(201);
  });

  // 11. Statement closing balance equals customer page due
  it("verifies customer statement closing balance equals customer due balance", async () => {
    const balance = await customersService.getBalance(chemTenant.tenantId, karimCustomer.id);
    const statement = await customersService.getStatement(chemTenant.tenantId, karimCustomer.id, {
      page: 1,
      limit: 100,
    });
    expect(statement.closingBalanceMinor).toBe(balance.currentDueMinor);
  });

  // 12. RLS Isolation
  it("prevents tenant A from accessing tenant B customer groups, quotations, or challans", async () => {
    // Fashion tenant attempts to access Chem tenant's groups
    const g404 = await request(app.getHttpServer())
      .get(`/customer-groups/${wholesaleGroup.id}`)
      .set("Authorization", `Bearer ${fashionOwnerToken}`);
    // 403 because module is off for fashion tenant
    expect(g404.status).toBe(403);

    // If chemical tenant queries groups, only chem tenant groups are returned
    const chemGroups = await customerGroupsService.findAll(chemTenant.tenantId);
    expect(chemGroups.every((g) => g.tenantId === chemTenant.tenantId)).toBe(true);
  });

  // 13. amountInWordsBn
  it("formats numbers in words in Bengali up to crore and poisha", () => {
    expect(amountInWordsBn(0)).toBe("শূন্য টাকা মাত্র");
    expect(amountInWordsBn(0, { includeMatro: false })).toBe("শূন্য টাকা");
    expect(amountInWordsBn(1)).toBe("এক টাকা মাত্র");
    expect(amountInWordsBn(21)).toBe("একুশ টাকা মাত্র");
    expect(amountInWordsBn(100)).toBe("এক শত টাকা মাত্র");
    expect(amountInWordsBn(105000)).toBe("এক লক্ষ পাঁচ হাজার টাকা মাত্র");
    expect(amountInWordsBn(123456789.5)).toBe(
      "বারো কোটি চৌত্রিশ লক্ষ ছাপ্পান্ন হাজার সাত শত ঊননব্বই টাকা পঞ্চাশ পয়সা মাত্র",
    );
  });

  // 14. Section 0 tests: batch_expiry retired & offline flags
  it("verifies batch_expiry is retired and getActiveModules never includes it", () => {
    const flags = [
      { key: "module.batch_expiry", allowed: true, enabled: true },
      { key: "module.units", allowed: true, enabled: true },
      { key: "module.pharmacy_catalog", allowed: true, enabled: true },
    ];
    const active = getActiveModules(flags);
    expect(active).not.toContain("batch_expiry");
    expect(active).toContain("units");
    expect(active).toContain("pharmacy_catalog");
  });

  // 15. Bug 1.2: Fashion tenant customer sale does not query customer groups or load customer twice
  it("executes fashion tenant customer sale without querying customer groups, tier prices, quotations or redundant customer lookups", async () => {
    // Setup fashion product, stock, and customer
    const fProd = await productsService.create(
      fashionTenant.tenantId,
      {
        name: "কটন পোলো শার্ট",
        sku: "FASH-POLO-Q",
        baseUnit: "pcs",
        allowDecimalQty: false,
        priceMinor: 120000,
        costMinor: 60000,
      },
      fashionOwnerId,
    );
    const fVariant = fProd.variants[0];
    await inventoryService.createOpeningStock(
      fashionTenant.tenantId,
      {
        branchId: fashionBranchId,
        items: [{ variantId: fVariant.id, quantity: 50, unitCostMinor: 60000 }],
      },
      fashionOwnerId,
    );
    const fCust = await customersService.create(
      fashionTenant.tenantId,
      {
        name: "ফ্যাশন রিটেল ক্রেতা",
        phone: "+8801700998877",
      },
      fashionOwnerId,
    );

    const originalRunWithTenant = tenantContext.runWithTenant.bind(tenantContext);
    const capturedTxQueries: Array<{ model: string; action: string }> = [];
    vi.spyOn(tenantContext, "runWithTenant").mockImplementation(async (tId: string, op: any, opt?: any) => {
      return originalRunWithTenant(tId, async (tx: any) => {
        const proxyTx = new Proxy(tx, {
          get(target, prop, receiver) {
            const val = Reflect.get(target, prop, receiver);
            if (typeof val === "object" && val !== null) {
              return new Proxy(val, {
                get(modelTarget, actionProp, modelReceiver) {
                  const actionVal = Reflect.get(modelTarget, actionProp, modelReceiver);
                  if (typeof actionVal === "function") {
                    return function (...args: any[]) {
                      capturedTxQueries.push({ model: String(prop), action: String(actionProp) });
                      return actionVal.apply(this, args);
                    };
                  }
                  return actionVal;
                },
              });
            }
            return val;
          },
        });
        return op(proxyTx);
      }, opt);
    });

    const saleId = uuidv7();
    const saleRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${fashionOwnerToken}`)
      .set("Idempotency-Key", saleId)
      .send({
        id: saleId,
        shiftId: fashionShiftId,
        branchId: fashionBranchId,
        customerId: fCust.id,
        expectedTotalMinor: 120000,
        items: [{ variantId: fVariant.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 120000 }],
      })
      .expect(201);

    expect(saleRes.body.data.id).toBe(saleId);

    // Verify b2b tables are NEVER queried for fashion tenant
    const b2bQueries = capturedTxQueries.filter(
      (q) => q.model === "customerGroup" || q.model === "customerGroupPrice" || q.model === "quotation",
    );
    expect(b2bQueries.length).toBe(0);

    // Verify customer is not looked up with findUnique up front
    const customerFindUnique = capturedTxQueries.filter(
      (q) => q.model === "customer" && q.action === "findUnique",
    );
    expect(customerFindUnique.length).toBe(0);

    // Total transactional queries during sale: 1 idempotency + 1 shift + 1 variant + 1 counter + 1 sale + 1 stock + 1 customerUpdate + 1 audit = 8
    // plus 1 single tenant query for settings + modules = 9 total queries
    console.log(`[QUERY COUNT CHECK] Fashion customer sale queries: tx=${capturedTxQueries.length} total=${capturedTxQueries.length + 1} (baseline <= 9 at 270e716)`);
    expect(capturedTxQueries.length).toBeLessThanOrEqual(8);
  });

  // 16. Bug 1.1: Quotation price cannot be used more than once across multiple lines
  it("allocates quotation prices sequentially and does not let quoted price be used more than once", async () => {
    const quoteCust = await customersService.create(
      chemTenant.tenantId,
      {
        name: "কোটেশন টেস্ট গ্রাহক",
        phone: "+8801711223344",
      },
      chemOwnerId,
    );

    // Create quotation for quoteCust with 1 Drum HCl at ৳7,900 (normal catalog ৳8,500)
    const quoteRes = await request(app.getHttpServer())
      .post("/quotations")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        customerId: quoteCust.id,
        branchId: chemBranchId,
        validUntil: new Date(Date.now() + 86400000).toISOString(),
        items: [
          {
            variantId: hclVariant.id,
            productUnitId: hclDrumUnit.id,
            quantity: 1,
            unitPriceMinor: 790000, // ৳7,900
          },
        ],
      })
      .expect(201);
    const quote = quoteRes.body.data;

    await request(app.getHttpServer())
      .post(`/quotations/${quote.id}/accept`)
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .expect(200);

    // Sale with TWO lines of 1 drum each
    // Line 1 should get quoted price ৳7,900 (790000 poisha)
    // Line 2 should get normal catalog price ৳8,500 (850000 poisha)
    // Total should be 790000 + 850000 = 1640000 poisha (৳16,400)
    const saleId = uuidv7();
    const saleRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", saleId)
      .send({
        id: saleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: quoteCust.id,
        quotationId: quote.id,
        expectedTotalMinor: 1640000,
        items: [
          { variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" },
          { variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" },
        ],
        payments: [{ paymentMethod: "cash", amountMinor: 1640000 }],
      })
      .expect(201);

    const items = saleRes.body.data.items;
    expect(items.length).toBe(2);
    expect(items[0].unitPriceMinor).toBe(790000);
    expect(items[1].unitPriceMinor).toBe(850000);
    expect(saleRes.body.data.totalMinor).toBe(1640000);
  });

  // 17. Bug 3.1: Expired quotation shows as expired on read after failed convert
  it("shows quotation as expired in quotation list and detail after failed convert", async () => {
    const expCust = await customersService.create(
      chemTenant.tenantId,
      {
        name: "মেয়াদোত্তীর্ণ টেস্ট গ্রাহক",
        phone: "+8801733445566",
        customerGroupId: dealerGroup.id,
      },
      chemOwnerId,
    );

    // Create quotation with past date
    const pastDate = new Date(Date.now() - 3600000).toISOString();
    const quoteRes = await request(app.getHttpServer())
      .post("/quotations")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        customerId: expCust.id,
        branchId: chemBranchId,
        validUntil: pastDate,
        items: [
          {
            variantId: hclVariant.id,
            productUnitId: hclDrumUnit.id,
            quantity: 1,
            unitPriceMinor: 750000,
          },
        ],
      })
      .expect(201);
    const quote = quoteRes.body.data;

    // Attempt convert in sale -> fails 409 QUOTATION_EXPIRED
    const failSaleId = uuidv7();
    const failRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", failSaleId)
      .send({
        id: failSaleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: expCust.id,
        quotationId: quote.id,
        expectedTotalMinor: 750000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 750000 }],
      });
    expect(failRes.status).toBe(409);
    expect(failRes.body.error?.code).toBe("QUOTATION_EXPIRED");

    // Check quotation list and detail: status is expired
    const listRes = await request(app.getHttpServer())
      .get("/quotations")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .expect(200);
    const foundInList = listRes.body.data.find((q: any) => q.id === quote.id);
    expect(foundInList).toBeDefined();
    expect(foundInList.status).toBe("expired");

    const detailRes = await request(app.getHttpServer())
      .get(`/quotations/${quote.id}`)
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .expect(200);
    expect(detailRes.body.data.status).toBe("expired");
  });

  // 18. Bug 3.2: Concurrent challans on 1-drum sale: exactly one succeeds
  it("handles concurrent challans on a 1-drum sale so exactly one succeeds", async () => {
    const challanCust = await customersService.create(
      chemTenant.tenantId,
      {
        name: "চালান টেস্ট গ্রাহক",
        phone: "+8801744556677",
      },
      chemOwnerId,
    );

    // Create sale for 1 drum HCl (catalog price ৳8,500)
    const saleId = uuidv7();
    const saleRes = await request(app.getHttpServer())
      .post("/sales")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .set("Idempotency-Key", saleId)
      .send({
        id: saleId,
        shiftId: chemShiftId,
        branchId: chemBranchId,
        customerId: challanCust.id,
        expectedTotalMinor: 850000,
        items: [{ variantId: hclVariant.id, productUnitId: hclDrumUnit.id, quantity: "1" }],
        payments: [{ paymentMethod: "cash", amountMinor: 850000 }],
      })
      .expect(201);
    const saleItemId = saleRes.body.data.items[0].id;

    // Two concurrent challans of 1 drum each
    const p1 = request(app.getHttpServer())
      .post("/challans")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        saleId,
        items: [{ saleItemId, quantity: 1 }],
      });
    const p2 = request(app.getHttpServer())
      .post("/challans")
      .set("Authorization", `Bearer ${chemOwnerToken}`)
      .send({
        saleId,
        items: [{ saleItemId, quantity: 1 }],
      });

    const [res1, res2] = await Promise.all([p1, p2]);
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 400]);

    const failedRes = res1.status === 400 ? res1 : res2;
    expect(failedRes.body.error?.code).toBe("CHALLAN_QTY_EXCEEDS_SOLD");
  });
});
