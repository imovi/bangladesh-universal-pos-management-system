-- AlterTable customers
ALTER TABLE "customers" ADD COLUMN "billing_address" TEXT,
ADD COLUMN "bin_number" TEXT,
ADD COLUMN "business_name" TEXT,
ADD COLUMN "contact_person" TEXT,
ADD COLUMN "customer_group_id" UUID,
ADD COLUMN "customer_type" TEXT NOT NULL DEFAULT 'retail',
ADD COLUMN "delivery_address" TEXT,
ADD COLUMN "trade_license_no" TEXT;

CREATE INDEX "customers_customer_group_id_idx" ON "customers"("customer_group_id");

-- AlterTable sales
ALTER TABLE "sales" ADD COLUMN "customer_group_id" UUID,
ADD COLUMN "due_date" TIMESTAMP(3),
ADD COLUMN "quotation_id" UUID;

CREATE INDEX "sales_customer_group_id_idx" ON "sales"("customer_group_id");
CREATE INDEX "sales_quotation_id_idx" ON "sales"("quotation_id");
CREATE INDEX "sales_due_date_idx" ON "sales"("due_date");

-- CreateTable customer_groups
CREATE TABLE "customer_groups" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "discount_bp" INTEGER NOT NULL DEFAULT 0,
    "credit_days" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable customer_group_prices
CREATE TABLE "customer_group_prices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_group_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "product_unit_id" UUID,
    "price_minor" BIGINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_group_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable quotations
CREATE TABLE "quotations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "quotation_number" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "valid_until" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "subtotal_minor" BIGINT NOT NULL,
    "discount_minor" BIGINT NOT NULL DEFAULT 0,
    "tax_minor" BIGINT NOT NULL DEFAULT 0,
    "total_minor" BIGINT NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "converted_sale_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable quotation_items
CREATE TABLE "quotation_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "quotation_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "product_unit_id" UUID,
    "unit_name" TEXT,
    "unit_factor" DECIMAL(14,3),
    "quantity" DECIMAL(14,3) NOT NULL,
    "base_quantity" DECIMAL(14,3) NOT NULL,
    "unit_price_minor" BIGINT NOT NULL,
    "discount_minor" BIGINT NOT NULL DEFAULT 0,
    "tax_rate_bp" INTEGER NOT NULL DEFAULT 0,
    "tax_minor" BIGINT NOT NULL DEFAULT 0,
    "total_minor" BIGINT NOT NULL,

    CONSTRAINT "quotation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable delivery_challans
CREATE TABLE "delivery_challans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "challan_number" TEXT NOT NULL,
    "sale_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "delivery_address" TEXT,
    "vehicle_no" TEXT,
    "driver_name" TEXT,
    "driver_phone" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'issued',
    "delivered_at" TIMESTAMP(3),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_challans_pkey" PRIMARY KEY ("id")
);

-- CreateTable delivery_challan_items
CREATE TABLE "delivery_challan_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "challan_id" UUID NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "delivery_challan_items_pkey" PRIMARY KEY ("id")
);

-- Indexes for customer_groups
CREATE UNIQUE INDEX "customer_groups_tenant_id_name_key" ON "customer_groups"("tenant_id", "name");
CREATE INDEX "customer_groups_tenant_id_idx" ON "customer_groups"("tenant_id");

-- Indexes for customer_group_prices (NULLS NOT DISTINCT ensures uniqueness even when product_unit_id IS NULL)
CREATE UNIQUE INDEX "customer_group_prices_group_var_unit_key" ON "customer_group_prices"("customer_group_id", "variant_id", "product_unit_id") NULLS NOT DISTINCT;
CREATE INDEX "customer_group_prices_tenant_id_idx" ON "customer_group_prices"("tenant_id");
CREATE INDEX "customer_group_prices_customer_group_id_idx" ON "customer_group_prices"("customer_group_id");
CREATE INDEX "customer_group_prices_variant_id_idx" ON "customer_group_prices"("variant_id");
CREATE INDEX "customer_group_prices_product_unit_id_idx" ON "customer_group_prices"("product_unit_id");

-- Indexes for quotations
CREATE UNIQUE INDEX "quotations_tenant_id_quotation_number_key" ON "quotations"("tenant_id", "quotation_number");
CREATE UNIQUE INDEX "quotations_converted_sale_id_key" ON "quotations"("converted_sale_id");
CREATE INDEX "quotations_tenant_id_idx" ON "quotations"("tenant_id");
CREATE INDEX "quotations_customer_id_idx" ON "quotations"("customer_id");
CREATE INDEX "quotations_branch_id_idx" ON "quotations"("branch_id");
CREATE INDEX "quotations_status_idx" ON "quotations"("status");
CREATE INDEX "quotations_valid_until_idx" ON "quotations"("valid_until");
CREATE INDEX "quotations_created_at_idx" ON "quotations"("created_at");

-- Indexes for quotation_items
CREATE INDEX "quotation_items_tenant_id_idx" ON "quotation_items"("tenant_id");
CREATE INDEX "quotation_items_quotation_id_idx" ON "quotation_items"("quotation_id");
CREATE INDEX "quotation_items_variant_id_idx" ON "quotation_items"("variant_id");
CREATE INDEX "quotation_items_product_unit_id_idx" ON "quotation_items"("product_unit_id");

-- Indexes for delivery_challans
CREATE UNIQUE INDEX "delivery_challans_tenant_id_challan_number_key" ON "delivery_challans"("tenant_id", "challan_number");
CREATE INDEX "delivery_challans_tenant_id_idx" ON "delivery_challans"("tenant_id");
CREATE INDEX "delivery_challans_sale_id_idx" ON "delivery_challans"("sale_id");
CREATE INDEX "delivery_challans_branch_id_idx" ON "delivery_challans"("branch_id");
CREATE INDEX "delivery_challans_status_idx" ON "delivery_challans"("status");
CREATE INDEX "delivery_challans_created_at_idx" ON "delivery_challans"("created_at");

-- Indexes for delivery_challan_items
CREATE INDEX "delivery_challan_items_tenant_id_idx" ON "delivery_challan_items"("tenant_id");
CREATE INDEX "delivery_challan_items_challan_id_idx" ON "delivery_challan_items"("challan_id");
CREATE INDEX "delivery_challan_items_sale_item_id_idx" ON "delivery_challan_items"("sale_item_id");

-- Foreign Keys
ALTER TABLE "customers" ADD CONSTRAINT "customers_customer_group_id_fkey" FOREIGN KEY ("customer_group_id") REFERENCES "customer_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_group_id_fkey" FOREIGN KEY ("customer_group_id") REFERENCES "customer_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sales" ADD CONSTRAINT "sales_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_groups" ADD CONSTRAINT "customer_groups_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "customer_group_prices" ADD CONSTRAINT "customer_group_prices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_group_prices" ADD CONSTRAINT "customer_group_prices_customer_group_id_fkey" FOREIGN KEY ("customer_group_id") REFERENCES "customer_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_group_prices" ADD CONSTRAINT "customer_group_prices_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_group_prices" ADD CONSTRAINT "customer_group_prices_product_unit_id_fkey" FOREIGN KEY ("product_unit_id") REFERENCES "product_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "quotations" ADD CONSTRAINT "quotations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_converted_sale_id_fkey" FOREIGN KEY ("converted_sale_id") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_product_unit_id_fkey" FOREIGN KEY ("product_unit_id") REFERENCES "product_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "delivery_challans" ADD CONSTRAINT "delivery_challans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_challans" ADD CONSTRAINT "delivery_challans_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_challans" ADD CONSTRAINT "delivery_challans_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_challans" ADD CONSTRAINT "delivery_challans_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "delivery_challan_items" ADD CONSTRAINT "delivery_challan_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_challan_items" ADD CONSTRAINT "delivery_challan_items_challan_id_fkey" FOREIGN KEY ("challan_id") REFERENCES "delivery_challans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_challan_items" ADD CONSTRAINT "delivery_challan_items_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "sale_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security and Grants for customer_groups
ALTER TABLE "customer_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_groups" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_policy" ON "customer_groups"
    AS PERMISSIVE FOR ALL
    TO pos_app
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_groups TO pos_app;

-- Row Level Security and Grants for customer_group_prices
ALTER TABLE "customer_group_prices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_group_prices" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_policy" ON "customer_group_prices"
    AS PERMISSIVE FOR ALL
    TO pos_app
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_group_prices TO pos_app;

-- Row Level Security and Grants for quotations
ALTER TABLE "quotations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quotations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_policy" ON "quotations"
    AS PERMISSIVE FOR ALL
    TO pos_app
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quotations TO pos_app;

-- Row Level Security and Grants for quotation_items
ALTER TABLE "quotation_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quotation_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_policy" ON "quotation_items"
    AS PERMISSIVE FOR ALL
    TO pos_app
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quotation_items TO pos_app;

-- Row Level Security and Grants for delivery_challans
ALTER TABLE "delivery_challans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "delivery_challans" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_policy" ON "delivery_challans"
    AS PERMISSIVE FOR ALL
    TO pos_app
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.delivery_challans TO pos_app;

-- Row Level Security and Grants for delivery_challan_items
ALTER TABLE "delivery_challan_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "delivery_challan_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_policy" ON "delivery_challan_items"
    AS PERMISSIVE FOR ALL
    TO pos_app
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.delivery_challan_items TO pos_app;
