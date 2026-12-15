-- Billing: salary deduction, discount type (senior / PWD for BIR), lens options, refunds, cancel time.
ALTER TYPE "PaymentMethod" ADD VALUE 'salary_deduction';

CREATE TYPE "DiscountType" AS ENUM ('senior', 'pwd', 'promo', 'other');

ALTER TABLE "orders" ADD COLUMN "discount_type" "DiscountType",
ADD COLUMN "discount_reference" TEXT,
ADD COLUMN "cancelled_at" TIMESTAMP(3);
-- Older cancelled orders: best guess is their last update.
UPDATE "orders" SET "cancelled_at" = "updated_at" WHERE "status" = 'cancelled';

ALTER TABLE "order_items" ADD COLUMN "lens_options" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" TEXT,
    "reason" TEXT NOT NULL,
    "refunded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "refunded_by_id" UUID,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "refunds_order_id_idx" ON "refunds"("order_id");
CREATE INDEX "refunds_refunded_at_idx" ON "refunds"("refunded_at");
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_refunded_by_id_fkey" FOREIGN KEY ("refunded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
