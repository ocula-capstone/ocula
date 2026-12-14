-- Order lines without a product (typed lines, e.g. a repair): no stock, own description.
ALTER TABLE "order_items" ALTER COLUMN "product_id" DROP NOT NULL;
ALTER TABLE "order_items" ADD COLUMN "description" TEXT;

-- Sunglasses that were saved as frames move to the shades category.
UPDATE "products"
SET "category" = 'shades', "updated_at" = CURRENT_TIMESTAMP
WHERE "category" = 'frame'
  AND ("name" ILIKE '%shade%' OR "name" ILIKE '%sunglass%');
