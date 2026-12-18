USE tech_device_bot;
SELECT 'categories' AS entity, COUNT(*) AS total FROM categories
UNION ALL SELECT 'brands', COUNT(*) FROM brands
UNION ALL SELECT 'products', COUNT(*) FROM products
UNION ALL SELECT 'attributes', COUNT(*) FROM attributes
UNION ALL SELECT 'product_attribute_values', COUNT(*) FROM product_attribute_values
UNION ALL SELECT 'product_identifiers', COUNT(*) FROM product_identifiers
UNION ALL SELECT 'inventory_balances', COUNT(*) FROM inventory_balances;

SELECT
 SUM(is_initialized = 1) AS initialized_stock_rows,
 SUM(is_initialized = 0) AS uninitialized_stock_rows,
 SUM(quantity_on_hand) AS total_on_hand
FROM inventory_balances;

SELECT c.name AS category, COUNT(p.id) AS products
FROM categories c LEFT JOIN products p ON p.category_id = c.id
WHERE c.parent_id IS NOT NULL
GROUP BY c.id,c.name ORDER BY c.name;
