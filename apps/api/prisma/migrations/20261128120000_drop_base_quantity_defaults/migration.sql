-- Drop default values on baseQuantity and baseQtyReceived columns
ALTER TABLE "sale_items" ALTER COLUMN "base_quantity" DROP DEFAULT;
ALTER TABLE "goods_receipt_items" ALTER COLUMN "base_qty_received" DROP DEFAULT;
ALTER TABLE "purchase_order_items" ALTER COLUMN "base_quantity" DROP DEFAULT;
ALTER TABLE "sale_return_items" ALTER COLUMN "base_quantity" DROP DEFAULT;
