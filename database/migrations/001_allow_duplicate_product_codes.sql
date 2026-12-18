-- Product codes/models may repeat in the source workbook; product identity is source_key.
-- Run only when upgrading the earlier schema that had a unique product code constraint.
USE tech_device_bot;
ALTER TABLE products DROP INDEX uq_products_sku;
ALTER TABLE products ADD INDEX idx_products_sku (sku);
