import { publicCategory,filterFamily } from '../shared/catalog-profile.js';
import { productSearchFields } from './product-search-fields.js';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import { buildProductSearch } from '../shared/search.js';

const warehouseCode = env.defaultWarehouseCode;
const inventoryJoin = `LEFT JOIN inventory_balances ib
  ON ib.product_id = p.id
 AND ib.warehouse_id = (SELECT id FROM warehouses WHERE code = ? LIMIT 1)`;
const productColumns = `p.id, p.name, p.sku, p.model, b.name AS brand_name,
  ib.quantity_on_hand, ib.quantity_reserved, ib.is_initialized,
  CASE WHEN ib.is_initialized = 1
    THEN GREATEST(ib.quantity_on_hand - ib.quantity_reserved, 0)
    ELSE NULL END AS quantity_available`;

// Query fresh on each tap so stock updates and hidden products take effect immediately.
export async function browseProducts() {
  const [rows] = await pool.execute(
    `SELECT ${productColumns},p.short_description,p.show_specs,c.name AS category_name
     FROM products p JOIN categories c ON c.id=p.category_id
     LEFT JOIN brands b ON b.id=p.brand_id
     ${inventoryJoin}
     WHERE p.is_active=1 AND c.is_active=1 ORDER BY p.name,p.id`,
    [warehouseCode]
  );
  return rows;
}

export async function getTopCategories() {
  const [rows] = await pool.execute(
    'SELECT id, name FROM categories WHERE parent_id IS NULL AND is_active = 1 ORDER BY sort_order, name'
  );
  return rows;
}

export async function getChildCategories(id) {
  const [rows] = await pool.execute(
    'SELECT id, name FROM categories WHERE parent_id = ? AND is_active = 1 ORDER BY sort_order, name',
    [id]
  );
  return rows;
}

export async function getCategoryProductCount(id) {
  const [rows] = await pool.execute(
    'SELECT COUNT(*) AS total FROM products WHERE category_id = ? AND is_active = 1',
    [id]
  );
  return Number(rows[0]?.total || 0);
}

export async function getProductsByCategory(id, limit, offset) {
  const [rows] = await pool.execute(
    `SELECT ${productColumns}
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     ${inventoryJoin}
     WHERE p.category_id = ? AND p.is_active = 1
     ORDER BY p.name
     LIMIT ? OFFSET ?`,
    [warehouseCode, id, limit, offset]
  );
  return rows;
}

async function searchRows(query, categoryId = null) {
  const categoryCte = categoryId
    ? `WITH RECURSIVE category_tree AS (
         SELECT id FROM categories WHERE id = ? AND is_active = 1
         UNION ALL
         SELECT c.id FROM categories c
         JOIN category_tree t ON c.parent_id = t.id
         WHERE c.is_active = 1
       )`
    : '';
  const categoryFilter = categoryId ? 'AND p.category_id IN (SELECT id FROM category_tree)' : '';
  const params = categoryId ? [categoryId, warehouseCode] : [warehouseCode];

  const [rows] = await pool.execute(
    `${categoryCte}
     SELECT ${productColumns}, p.search_text,p.short_description,p.show_specs,c.name AS category_name,
       ${productSearchFields}
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     ${inventoryJoin}
     JOIN categories c ON c.id=p.category_id
     WHERE p.is_active = 1 ${categoryFilter}
     ORDER BY p.id DESC`,
    params
  );

  if(categoryId)return buildProductSearch(rows)(query);
  const enriched=rows.map(row=>({...row,category_name:row.category_name+' '+publicCategory(row)}));
  return filterFamily(buildProductSearch(enriched)(query),query);
}

export async function searchProducts(query, limit = 5, offset = 0) {
  const rows = await searchRows(query);
  return { rows: rows.slice(offset, offset + limit), total: rows.length };
}

export async function searchProductsInCategory(categoryId, query, limit = 5, offset = 0) {
  const rows = await searchRows(query, categoryId);
  return { rows: rows.slice(offset, offset + limit), total: rows.length };
}

export async function searchProductsAny(queries, limit = 5, offset = 0) {
  const rows = await searchRows(queries);
  return { rows: rows.slice(offset, offset + limit), total: rows.length };
}

export async function searchProductsAnyInCategory(categoryId, queries, limit = 5, offset = 0) {
  const rows = await searchRows(queries, categoryId);
  return { rows: rows.slice(offset, offset + limit), total: rows.length };
}

export async function getProductDetails(id) {
  const [rows] = await pool.execute(
    `SELECT p.*, c.name AS category_name, b.name AS brand_name,
       ib.quantity_on_hand, ib.quantity_reserved, ib.is_initialized,
       CASE WHEN ib.is_initialized = 1
         THEN GREATEST(ib.quantity_on_hand - ib.quantity_reserved, 0)
         ELSE NULL END AS quantity_available
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN brands b ON b.id = p.brand_id
     ${inventoryJoin}
     WHERE p.id = ? AND p.is_active = 1
     LIMIT 1`,
    [warehouseCode, id]
  );
  if (!rows[0]) return null;

  const [attributes] = await pool.execute(
    `SELECT a.name, a.unit,
       COALESCE(
         pav.value_text,
         CAST(pav.value_number AS CHAR),
         IF(pav.value_boolean IS NULL, NULL, IF(pav.value_boolean = 1, 'Có', 'Không')),
         CAST(pav.value_date AS CHAR)
       ) AS value
     FROM product_attribute_values pav
     JOIN attributes a ON a.id = pav.attribute_id
     WHERE pav.product_id = ?
     ORDER BY a.sort_order, a.name`,
    [id]
  );
  return { ...rows[0], attributes };
}
