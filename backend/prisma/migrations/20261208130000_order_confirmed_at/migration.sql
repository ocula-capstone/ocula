-- When an order was confirmed (became a sale), so the EOD report counts it on the right day.
ALTER TABLE "orders" ADD COLUMN "confirmed_at" TIMESTAMP(3);
-- Older orders: best guess is their last update.
UPDATE "orders" SET "confirmed_at" = "updated_at" WHERE "status" IN ('confirmed', 'completed');
