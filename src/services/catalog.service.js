import { pool } from '../db/pool.js';
import { env } from '../config/env.js';

const warehouseCode = env.defaultWarehouseCode;

export async function getTopCategories() {
  const [rows] = await pool.execute(
    `SELECT id, name FROM categories
     WHERE parent_id IS NULL AND is_active = 1
     ORDER BY sort_order, name`
  );
  return rows;
}

export async function getChildCategories(parentId) {
  const [rows] = await pool.execute(
    `SELECT id, name FROM categories
     WHERE parent_id = ? AND is_active = 1
     ORDER BY sort_order, name`, [parentId]
  );
  return rows;
}

const inventoryJoin = `LEFT JOIN inventory_balances ib ON ib.product_id = p.id
  AND ib.warehouse_id = (SELECT id FROM warehouses WHERE code = ? LIMIT 1)`;

const productColumns = `p.id, p.name, p.sku, b.name AS brand_name,
  ib.quantity_on_hand, ib.quantity_reserved, ib.is_initialized,
  CASE WHEN ib.is_initialized = 1
    THEN GREATEST(ib.quantity_on_hand - ib.quantity_reserved, 0)
    ELSE NULL END AS quantity_available`;

export async function getProductsByCategory(categoryId, limit, offset) {
  const [rows] = await pool.execute(
    `SELECT ${productColumns} FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     ${inventoryJoin}
     WHERE p.category_id = ? AND p.is_active = 1
     ORDER BY p.name LIMIT ? OFFSET ?`,
    [warehouseCode, categoryId, limit, offset]
  );
  return rows;
}

export async function searchProducts(query, limit = 20) {
  const q = query.trim();
  const term = `%${q}%`;
  const [rows] = await pool.execute(
    `SELECT DISTINCT ${productColumns} FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     ${inventoryJoin}
     LEFT JOIN product_identifiers pi ON pi.product_id = p.id
     WHERE p.is_active = 1
       AND (p.name LIKE ? OR p.sku LIKE ? OR p.model LIKE ?
            OR p.search_text LIKE ? OR pi.identifier_value LIKE ?)
     ORDER BY CASE WHEN p.sku = ? OR pi.identifier_value = ? THEN 0 ELSE 1 END,
              p.name LIMIT ?`,
    [warehouseCode, term, term, term, term, term, q, q, limit]
  );
  return rows;
}

export async function getProductDetails(productId) {
  const [rows] = await pool.execute(
    `SELECT p.*, c.name AS category_name, b.name AS brand_name,
      ib.quantity_on_hand, ib.quantity_reserved, ib.is_initialized,
      CASE WHEN ib.is_initialized = 1
        THEN GREATEST(ib.quantity_on_hand - ib.quantity_reserved, 0)
        ELSE NULL END AS quantity_available
     FROM products p JOIN categories c ON c.id = p.category_id
     LEFT JOIN brands b ON b.id = p.brand_id
     ${inventoryJoin}
     WHERE p.id = ? AND p.is_active = 1 LIMIT 1`,
    [warehouseCode, productId]
  );
  if (!rows[0]) return null;
  const [attributes] = await pool.execute(
    `SELECT a.name, a.unit,
      COALESCE(pav.value_text, CAST(pav.value_number AS CHAR),
        IF(pav.value_boolean IS NULL, NULL, IF(pav.value_boolean = 1, 'Có', 'Không')),
        CAST(pav.value_date AS CHAR)) AS value
     FROM product_attribute_values pav
     JOIN attributes a ON a.id = pav.attribute_id
     WHERE pav.product_id = ? ORDER BY a.sort_order, a.name`, [productId]
  );
  return { ...rows[0], attributes };
}
