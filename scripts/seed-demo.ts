import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
import { AppModule } from "../apps/api/dist/app.module.js";
import { TenantsService } from "../apps/api/dist/modules/tenants/tenants.service.js";
import { CatalogMetadataService } from "../apps/api/dist/modules/catalog/metadata.service.js";
import { ProductsService } from "../apps/api/dist/modules/catalog/products.service.js";
import { InventoryService } from "../apps/api/dist/modules/inventory/inventory.service.js";
import { SuppliersService } from "../apps/api/dist/modules/purchasing/suppliers.service.js";
import { PurchaseOrdersService } from "../apps/api/dist/modules/purchasing/purchase-orders.service.js";
import { GoodsReceiptsService } from "../apps/api/dist/modules/purchasing/goods-receipts.service.js";
import { CustomersService } from "../apps/api/dist/modules/shifts/customers.service.js";
import { RegistersService } from "../apps/api/dist/modules/shifts/registers.service.js";
import { ShiftsService } from "../apps/api/dist/modules/shifts/shifts.service.js";
import { SalesService } from "../apps/api/dist/modules/sales/sales.service.js";
import { UsersService } from "../apps/api/dist/modules/users/users.service.js";
import { RolesService } from "../apps/api/dist/modules/roles/roles.service.js";
import { UnitsService } from "../apps/api/dist/modules/catalog/units.service.js";
import { VariantsService } from "../apps/api/dist/modules/catalog/variants.service.js";
import { CustomerGroupsService } from "../apps/api/dist/modules/b2b/customer-groups.service.js";
import { QuotationsService } from "../apps/api/dist/modules/b2b/quotations.service.js";
import { TenantContextService } from "../apps/api/dist/common/database/tenant-context.service.js";
import { v7 as uuidv7 } from "uuid";
import argon2 from "argon2";
import {
  DEMO_CATEGORIES,
  DEMO_BRANDS,
  DEMO_COLLECTIONS,
  DEMO_PRODUCTS,
  DEMO_SUPPLIERS,
  DEMO_CUSTOMERS,
} from "./demo-data.js";

function getTargetDbInfo() {
  const adminUrl =
    process.env.MIGRATION_DATABASE_URL ||
    process.env.DATABASE_URL ||
    "postgresql://pos_admin:pos_secret@localhost:5432/universal_pos?schema=public";
  const parsed = new URL(adminUrl);
  const dbName = parsed.pathname.replace(/^\//, "");
  return { adminUrl, dbName };
}

async function seedTenantAndUsers(app: any, slug: string = "artisan-apparel") {
  const tenantsService = app.get(TenantsService);
  const usersService = app.get(UsersService);
  const rolesService = app.get(RolesService);

  const signup = await tenantsService.signup({
    companyName: "Artisan Apparel Ltd",
    slug,
    businessType: "fashion",
    owner: { name: "Tariqul Islam", email: "owner@artisan.com", phone: "+8801700000010", password: "Password123!" },
    branch: { name: "Gulshan Flagship Store", code: "GFS-01", address: "Road 11, Block D, Banani / Gulshan, Dhaka" },
  });

  const roles = await rolesService.findMany(signup.tenantId);
  const cashierRole = roles.find((r: any) => r.name === "Cashier")!;
  const keeperRole = roles.find((r: any) => r.name === "Store Keeper")!;

  const cashier = await usersService.create(signup.tenantId, {
    name: "Sultana Razia", email: "cashier@artisan.com", phone: "+8801711223344", password: "Password123!",
    roleIds: [cashierRole.id], branchIds: [signup.branchId],
  });
  const keeper = await usersService.create(signup.tenantId, {
    name: "Babul Mia", email: "keeper@artisan.com", phone: "+8801722334455", password: "Password123!",
    roleIds: [keeperRole.id], branchIds: [signup.branchId],
  });

  return { tenantId: signup.tenantId, branchId: signup.branchId, ownerId: signup.ownerUserId, cashierId: cashier.id, keeperId: keeper.id };
}

async function seedChemicalDemoTenant(app: any) {
  const tenantsService = app.get(TenantsService);
  const prods = app.get(ProductsService);
  const unitsService = app.get(UnitsService);
  const variantsService = app.get(VariantsService);
  const inv = app.get(InventoryService);
  const regs = app.get(RegistersService);
  const usersService = app.get(UsersService);
  const rolesService = app.get(RolesService);

  const signup = await tenantsService.signup({
    companyName: "Chemical Demo Co",
    slug: "chemical-demo",
    businessType: "chemical",
    owner: {
      name: "Tariqul Islam",
      email: "owner@chemical.com",
      phone: "+8801700000020",
      password: "Password123!",
    },
    branch: {
      name: "Tejgaon Depot",
      code: "TD-01",
      address: "Tejgaon Industrial Area, Dhaka",
    },
  });

  const tId = signup.tenantId;
  const bId = signup.branchId;
  const oId = signup.ownerId || signup.ownerUserId;

  const roles = await rolesService.findMany(tId);
  const cashierRole = roles.find((r: any) => r.name === "Cashier");
  if (cashierRole) {
    await usersService.create(tId, {
      name: "Chemical Cashier",
      email: "cashier@chemical.com",
      phone: "+8801700000021",
      password: "Password123!",
      roleIds: [cashierRole.id],
      branchIds: [bId],
    });
  }

  // Register for POS
  const mainReg = await regs.create(tId, { branchId: bId, name: "Main Counter", code: "REG01" }, oId);

  // 1. HCl: Base l, Decimal yes, ৳45/l, Units: 5L can (5), Drum (200, override ৳8,500)
  const hcl = await prods.create(
    tId,
    {
      name: "হাইড্রোক্লোরিক অ্যাসিড (HCl)",
      sku: "CHEM-HCL",
      baseUnit: "l",
      allowDecimalQty: true,
      priceMinor: 4500,
      costMinor: 3000,
    },
    oId,
  );
  const hclVariant = hcl.variants[0];

  const hclCan = await unitsService.createUnit(
    tId,
    hcl.id,
    {
      name: "5 লিটার ক্যান",
      factor: 5,
      isSaleUnit: true,
      isPurchaseUnit: true,
    },
    oId,
  );

  const hclDrum = await unitsService.createUnit(
    tId,
    hcl.id,
    {
      name: "ড্রাম",
      factor: 200,
      isSaleUnit: true,
      isPurchaseUnit: true,
    },
    oId,
  );

  await unitsService.setVariantUnitPrice(
    tId,
    hclVariant.id,
    hclDrum.id,
    {
      priceMinor: 850000,
    },
    oId,
  );

  await variantsService.addBarcode(tId, hclVariant.id, { barcode: "CHEM-HCL-BASE" }, oId);
  await variantsService.addBarcode(tId, hclVariant.id, { barcode: "CHEM-HCL-CAN5", productUnitId: hclCan.id }, oId);
  await variantsService.addBarcode(tId, hclVariant.id, { barcode: "CHEM-HCL-DRUM200", productUnitId: hclDrum.id }, oId);

  // 2. Caustic Soda: Base kg, Decimal yes, ৳120/kg, Unit: বস্তা (25)
  const cs = await prods.create(
    tId,
    {
      name: "কস্টিক সোডা",
      sku: "CHEM-CS",
      baseUnit: "kg",
      allowDecimalQty: true,
      priceMinor: 12000,
      costMinor: 9000,
    },
    oId,
  );
  const csVariant = cs.variants[0];

  const csBag = await unitsService.createUnit(
    tId,
    cs.id,
    {
      name: "বস্তা",
      factor: 25,
      isSaleUnit: true,
      isPurchaseUnit: true,
    },
    oId,
  );

  await variantsService.addBarcode(tId, csVariant.id, { barcode: "CHEM-CS-BASE" }, oId);
  await variantsService.addBarcode(tId, csVariant.id, { barcode: "CHEM-CS-BAG25", productUnitId: csBag.id }, oId);

  // 3. Distilled Water: Base l, Decimal no, ৳30/l, Unit: কার্টন (12)
  const dw = await prods.create(
    tId,
    {
      name: "ডিস্টিলড ওয়াটার",
      sku: "CHEM-DW",
      baseUnit: "l",
      allowDecimalQty: false,
      priceMinor: 3000,
      costMinor: 2000,
    },
    oId,
  );
  const dwVariant = dw.variants[0];

  const dwCarton = await unitsService.createUnit(
    tId,
    dw.id,
    {
      name: "কার্টন",
      factor: 12,
      isSaleUnit: true,
      isPurchaseUnit: true,
    },
    oId,
  );

  await variantsService.addBarcode(tId, dwVariant.id, { barcode: "CHEM-DW-BASE" }, oId);
  await variantsService.addBarcode(tId, dwVariant.id, { barcode: "CHEM-DW-CTN12", productUnitId: dwCarton.id }, oId);

  // Opening stock: 1000 l, 500 kg and 240 l
  await inv.createOpeningStock(
    tId,
    {
      branchId: bId,
      items: [
        { variantId: hclVariant.id, quantity: 1000, unitCostMinor: 3000 },
        { variantId: csVariant.id, quantity: 500, unitCostMinor: 9000 },
        { variantId: dwVariant.id, quantity: 240, unitCostMinor: 2000 },
      ],
    },
    oId,
  );

  // --- B2B Seed ---
  const customerGroupsService = app.get(CustomerGroupsService);
  const customersService = app.get(CustomersService);
  const quotationsService = app.get(QuotationsService);
  const tenantContext = app.get(TenantContextService);

  // 1. Customer Groups
  const wholesaleGroup = await customerGroupsService.create(
    tId,
    {
      name: "পাইকারি",
      discountBp: 500,
      creditDays: 30,
      isActive: true,
    },
    oId,
  );

  const dealerGroup = await customerGroupsService.create(
    tId,
    {
      name: "ডিলার",
      discountBp: 800,
      creditDays: 45,
      isActive: true,
    },
    oId,
  );

  // 2. Group price for "ডিলার": HCl drum ৳7,900
  await customerGroupsService.setPrices(
    tId,
    dealerGroup.id,
    {
      prices: [
        {
          variantId: hclVariant.id,
          productUnitId: hclDrum.id,
          priceMinor: 790000,
        },
      ],
    },
    oId,
  );

  // 3. Business customers
  const rahmanCustomer = await customersService.create(
    tId,
    {
      name: "রহমান টেক্সটাইল লিমিটেড",
      phone: "+8801811223344",
      customerType: "business",
      customerGroupId: wholesaleGroup.id,
      creditLimitMinor: 20000000, // ৳2,00,000
      businessName: "রহমান টেক্সটাইল লিমিটেড",
      binNumber: "001234567-0101",
      tradeLicenseNo: "TRAD/DSCC/012345/2024",
      contactPerson: "মোঃ মিজানুর রহমান",
      billingAddress: "প্লট ১২, ব্লক বি, তেজগাঁও শিল্প এলাকা, ঢাকা",
      deliveryAddress: "ফ্যাক্টরি ইউনিট ২, শ্রীপুর, গাজীপুর",
    },
    oId,
  );

  const karimCustomer = await customersService.create(
    tId,
    {
      name: "করিম কেমিক্যাল ডিলার",
      phone: "+8801911223344",
      customerType: "business",
      customerGroupId: dealerGroup.id,
      creditLimitMinor: 50000000, // ৳5,00,000
      businessName: "করিম কেমিক্যাল ট্রেডার্স",
      binNumber: "009876543-0202",
      tradeLicenseNo: "TRAD/DNCC/054321/2023",
      contactPerson: "আব্দুল করিম",
      billingAddress: "দোকান ৪, কেমিক্যাল মার্কেট, মিটফোর্ড, ঢাকা",
      deliveryAddress: "গোডাউন ৩, কদমতলী, ঢাকা",
    },
    oId,
  );

  // 4. One sent quotation for "করিম কেমিক্যাল ডিলার": 1 HCl drum and 2 bags caustic soda
  const quotation = await quotationsService.create(
    tId,
    oId,
    {
      customerId: karimCustomer.id,
      branchId: bId,
      notes: "বার্ষিক পাইকারি সরবরাহের জন্য বিশেষ মূল্য প্রস্তাবনা।",
      items: [
        {
          variantId: hclVariant.id,
          productUnitId: hclDrum.id,
          quantity: "1",
        },
        {
          variantId: csVariant.id,
          productUnitId: csBag.id,
          quantity: "2",
        },
      ],
    },
  );

  await quotationsService.markSent(tId, quotation.id);

  // 5. One old due sale 45 days ago for "রহমান টেক্সটাইল লিমিটেড", so aging report shows data
  const shiftsService = app.get(ShiftsService);
  const salesService = app.get(SalesService);

  const oldDate = new Date(Date.now() - 45 * 86_400_000);
  const oldDueDate = new Date(oldDate.getTime() + 30 * 86_400_000); // 15 days ago

  const sOld = await shiftsService.open(
    tId,
    { registerId: mainReg.id, branchId: bId, openingCashMinor: 0, notes: "Old shift" },
    oId,
  );

  const oldSale = await salesService.create(
    tId,
    {
      id: uuidv7(),
      shiftId: sOld.id,
      branchId: bId,
      customerId: rahmanCustomer.id,
      customerGroupId: wholesaleGroup.id,
      expectedTotalMinor: 342000, // 10 cartons DW: 10 * 12 * ৳30 - 5% (500 bp) = 360000 - 18000 = ৳3,420 = 342000 minor
      items: [
        {
          variantId: dwVariant.id,
          productUnitId: dwCarton.id,
          quantity: "10",
        },
      ],
      payments: [
        {
          paymentMethod: "bank_transfer",
          amountMinor: 100000, // ৳1,000 paid, ৳2,420 due
          reference: "TRF-987654",
        },
      ],
      notes: "পূর্ববর্তী বাকিতে বিক্রয় (৪৫ দিন আগের চালান)",
    },
    oId,
    undefined,
    { isOwner: true, permissions: ["*"] },
  );

  await shiftsService.close(tId, sOld.id, { closingCashMinor: 0, notes: "Closed" }, oId);

  const { adminUrl } = getTargetDbInfo();
  const adminClient = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  await adminClient.sale.update({
    where: { id: oldSale.id },
    data: {
      occurredAt: oldDate,
      createdAt: oldDate,
      dueDate: oldDueDate,
    },
  });
  await adminClient.shift.update({
    where: { id: sOld.id },
    data: {
      openedAt: oldDate,
      closedAt: oldDate,
    },
  });
  await adminClient.$disconnect();

  return signup;
}

async function seedPlatformAdmin(adminClient: PrismaClient) {
  if (process.env.NODE_ENV === "production") return;
  const adminEmail = "platform@test.local";
  const passwordHash = await argon2.hash("Password123!");

  await adminClient.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL ROLE pos_system;`;
    const existing = await tx.platformAdmin.findUnique({
      where: { email: adminEmail },
    });
    if (existing) {
      await tx.platformAdmin.update({
        where: { email: adminEmail },
        data: {
          passwordHash,
          name: "Platform Test Admin",
          isActive: true,
        },
      });
    } else {
      await tx.platformAdmin.create({
        data: {
          id: uuidv7(),
          email: adminEmail,
          passwordHash,
          name: "Platform Test Admin",
          isActive: true,
        },
      });
    }
  });
}

async function seedCatalog(app: any, tId: string, bId: string, oId: string, kId: string) {
  const meta = app.get(CatalogMetadataService);
  const prods = app.get(ProductsService);
  const inv = app.get(InventoryService);

  const catMap = new Map<string, string>();
  for (const c of DEMO_CATEGORIES) {
    const parent = await meta.createCategory(tId, { name: c.name }, oId);
    catMap.set(c.name, parent.id);
    for (const sub of c.subcategories) {
      const subCat = await meta.createCategory(tId, { name: sub, parentId: parent.id }, oId);
      catMap.set(sub, subCat.id);
    }
  }

  const brandMap = new Map<string, string>();
  for (const b of DEMO_BRANDS) brandMap.set(b, (await meta.createBrand(tId, { name: b }, oId)).id);
  const colMap = new Map<string, string>();
  for (const c of DEMO_COLLECTIONS) colMap.set(c, (await meta.createCollection(tId, { name: c }, oId)).id);

  const variants: Array<{ id: string; priceMinor: number; costMinor: number }> = [];
  for (const p of DEMO_PRODUCTS) {
    const prod = await prods.create(tId, {
      name: p.name, sku: p.sku, categoryId: catMap.get(p.category),
      brandId: brandMap.get(p.brand), collectionId: colMap.get(p.collection),
      priceMinor: p.priceMinor, costMinor: p.costMinor, options: p.options,
    }, oId);
    for (const v of prod.variants) variants.push({ id: v.id, priceMinor: p.priceMinor, costMinor: p.costMinor });
  }

  await inv.createOpeningStock(tId, {
    branchId: bId,
    items: variants.map((v) => ({ variantId: v.id, quantity: 30, unitCostMinor: v.costMinor })),
  }, kId);
  return variants;
}

async function seedPurchasing(app: any, tId: string, bId: string, kId: string, vars: any[]) {
  const sups = app.get(SuppliersService);
  const pos = app.get(PurchaseOrdersService);
  const grs = app.get(GoodsReceiptsService);

  const supIds: string[] = [];
  for (const s of DEMO_SUPPLIERS) supIds.push((await sups.create(tId, s, kId)).id);

  const po = await pos.create(tId, {
    supplierId: supIds[0], branchId: bId,
    items: [
      { variantId: vars[0].id, qtyOrdered: 20, unitCostMinor: vars[0].costMinor },
      { variantId: vars[1].id, qtyOrdered: 20, unitCostMinor: vars[1].costMinor },
    ],
  }, kId);
  await pos.updateStatus(tId, po.id, "ordered", kId);

  await grs.create(tId, {
    poId: po.id, supplierId: supIds[0], branchId: bId, supplierInvoiceNo: "INV-TEX-2026-091",
    items: [
      { poItemId: po.items[0].id, variantId: vars[0].id, qtyReceived: 20, unitCostMinor: vars[0].costMinor },
      { poItemId: po.items[1].id, variantId: vars[1].id, qtyReceived: 20, unitCostMinor: vars[1].costMinor },
    ],
  }, kId);
}

async function seedCustomersAndRegisters(app: any, tId: string, bId: string, oId: string) {
  const custs = app.get(CustomersService);
  const regs = app.get(RegistersService);
  const customerIds: string[] = [];
  for (const c of DEMO_CUSTOMERS) customerIds.push((await custs.create(tId, c, oId)).id);
  const reg1 = await regs.create(tId, { branchId: bId, name: "Main Counter", code: "REG01" }, oId);
  await regs.create(tId, { branchId: bId, name: "Express Counter", code: "REG02" }, oId);
  return { customerIds, reg1Id: reg1.id };
}

async function seedShiftsAndSales(app: any, tId: string, bId: string, oId: string, cId: string, vars: any[], custIds: string[], regId: string) {
  const shifts = app.get(ShiftsService);
  const sales = app.get(SalesService);

  // Shift 1 (Closed)
  const s1 = await shifts.open(tId, { registerId: regId, branchId: bId, openingCashMinor: 50000, notes: "Morning" }, cId);
  await shifts.addCashMovement(tId, s1.id, { type: "cash_in", amountMinor: 10000, reason: "Float addition" }, cId);
  for (let i = 0; i < 3; i++) {
    await sales.create(tId, {
      id: uuidv7(),
      shiftId: s1.id, branchId: bId, customerId: custIds[i], pricesIncludeTax: true,
      expectedTotalMinor: vars[i].priceMinor,
      items: [{ variantId: vars[i].id, quantity: 1, unitPriceMinor: vars[i].priceMinor, taxRateBp: 500 }],
      payments: [{ paymentMethod: i % 2 === 0 ? "cash" : "bkash", amountMinor: vars[i].priceMinor }],
    }, cId);
  }
  await shifts.close(tId, s1.id, { closingCashMinor: 60000, notes: "Morning closed" }, cId);

  // Shift 2 (Open)
  const s2 = await shifts.open(tId, { registerId: regId, branchId: bId, openingCashMinor: 50000, notes: "Afternoon" }, cId);
  await shifts.addCashMovement(tId, s2.id, { type: "cash_out", amountMinor: 2000, reason: "Store refreshments" }, cId);
  for (let i = 3; i < 10; i++) {
    const sale = await sales.create(tId, {
      id: uuidv7(),
      shiftId: s2.id, branchId: bId, customerId: custIds[i % custIds.length], pricesIncludeTax: true,
      expectedTotalMinor: vars[i].priceMinor * 2,
      items: [{ variantId: vars[i].id, quantity: 2, unitPriceMinor: vars[i].priceMinor, taxRateBp: 500 }],
      payments: [{ paymentMethod: i % 3 === 0 ? "cash" : i % 3 === 1 ? "bkash" : "card", amountMinor: vars[i].priceMinor * 2 }],
    }, cId);
    if (i === 9) await sales.voidSale(tId, sale.id, { reason: "Customer card declined after processing" }, oId);
  }
}

async function runSeeder() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed demo data in production environment (NODE_ENV=production)");
  }

  const { adminUrl, dbName } = getTargetDbInfo();
  // Ensure AppModule / PrismaService connects to the target database
  process.env.DATABASE_URL = adminUrl;
  if (process.env.TEST_DATABASE_URL) {
    process.env.TEST_DATABASE_URL = adminUrl;
  }
  const isAllowedTestDb = dbName.endsWith("_e2e") || dbName.endsWith("_test");
  const hasYesFlag = process.argv.includes("--yes");

  if (!isAllowedTestDb && !hasYesFlag) {
    throw new Error(
      `[seed:demo] Refusing destructive tenant clear without explicit --yes flag on non-test database '${dbName}'. Pass --yes to confirm.`,
    );
  }

  // Check if simulated boot failure is requested by tests
  if (process.env.FAIL_SEED_BOOT === "true") {
    throw new Error("[seed:demo] Simulated application boot failure before tenant clearing");
  }

  // 1. Boot Nest app context and verify it works BEFORE modifying any database data
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });

  // 2. Seed under a temporary tenant slug so the existing tenant remains 100% untouched during seeding
  const tempSlug = `artisan-apparel-tmp-${Date.now()}`;
  let newTenantId: string | null = null;

  try {
    const { tenantId, branchId, ownerId, cashierId, keeperId } = await seedTenantAndUsers(app, tempSlug);
    newTenantId = tenantId;

    // Check if simulated mid-seed failure is requested by tests (after app boot and initial tenant creation)
    if (process.env.FAIL_SEED_HALFWAY === "true") {
      throw new Error("[seed:demo] Simulated failure halfway through seed after app boot");
    }

    const variants = await seedCatalog(app, tenantId, branchId, ownerId, keeperId);
    await seedPurchasing(app, tenantId, branchId, keeperId, variants);
    const { customerIds, reg1Id } = await seedCustomersAndRegisters(app, tenantId, branchId, ownerId);
    await seedShiftsAndSales(app, tenantId, branchId, ownerId, cashierId, variants, customerIds, reg1Id);

    // 3. Atomically swap: delete old tenant and rename temporary slug ONLY after whole seed succeeded!
    const adminClient = new PrismaClient({ datasources: { db: { url: adminUrl } } });
    await adminClient.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM tenants WHERE slug = 'artisan-apparel';`;
      await tx.$executeRaw`UPDATE tenants SET slug = 'artisan-apparel' WHERE id = ${tenantId}::uuid;`;
      await tx.$executeRaw`DELETE FROM tenants WHERE slug = 'chemical-demo';`;
    });

    // Seed chemical demo tenant
    await seedChemicalDemoTenant(app);

    // Seed platform admin
    await seedPlatformAdmin(adminClient);

    await adminClient.$disconnect();

    return { tenantId, branchId, ownerEmail: "owner@artisan.com" };
  } catch (err) {
    // If seeding failed before completion, discard the temporary tenant so no partial tenant remains
    if (newTenantId) {
      try {
        const adminClient = new PrismaClient({ datasources: { db: { url: adminUrl } } });
        await adminClient.$executeRaw`DELETE FROM tenants WHERE id = ${newTenantId}::uuid;`;
        await adminClient.$disconnect();
      } catch {}
    }
    throw err;
  } finally {
    await app.close();
  }
}

runSeeder()
  .then((res) => {
    console.log(`Demo data successfully seeded for tenant ${res.tenantId} (${res.ownerEmail})`);
    process.exit(0);
  })
  .catch((err) => {
    console.error("SEEDING_FAILED:", err);
    process.exit(1);
  });
