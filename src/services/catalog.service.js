import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import { tokenizeSearchQuery } from '../shared/search.js';

const warehouseCode = env.defaultWarehouseCode;
const inventoryJoin = `LEFT JOIN inventory_balances ib
  ON ib.product_id = p.id
 AND ib.warehouse_id = (SELECT id FROM warehouses WHERE code = ? LIMIT 1)`;
const productColumns = `p.id, p.name, p.sku, p.model, b.name AS brand_name,
  ib.quantity_on_hand, ib.quantity_reserved, ib.is_initialized,
  CASE WHEN ib.is_initialized = 1
    THEN GREATEST(ib.quantity_on_hand - ib.quantity_reserved, 0)
    ELSE NULL END AS quantity_available`;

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

function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function scoreProduct(product, query) {
  const tokens = tokenizeSearchQuery(query);
  const q = tokens.join(' ');
  if (!tokens.length) return 0;

  const fields = [
    product.name,
    product.sku,
    product.model,
    product.brand_name,
    product.search_text,
    product.identifiers,
    product.searchable_specs
  ].map(normalize).filter(Boolean);
  const searchable = fields.join(' ');
  const fieldTokens = [...new Set(searchable.split(/\s+/).filter(Boolean))];
  let total = 0;
  let exactTokens = 0;

  for (const token of tokens) {
    if (fieldTokens.includes(token)) {
      total += 100;
      exactTokens++;
      continue;
    }
    if (fields.some(field => field.includes(token))) {
      total += 82;
      continue;
    }

    let best = 0;
    for (const candidate of fieldTokens) {
      if (Math.min(token.length, candidate.length) < 4) continue;
      const distance = levenshtein(token, candidate);
      const maxDistance = token.length >= 8 ? 2 : 1;
      if (distance <= maxDistance) {
        const score = distance === 1 ? 62 : 48;
        if (score > best) best = score;
      }
    }
    if (!best) return 0;
    total += best;
  }

  let score = total / tokens.length;
  if (searchable.includes(q)) score += 35;
  if (exactTokens === tokens.length) score += 25;
  if (product.sku && normalize(product.sku) === q) score += 100;
  return score;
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
     SELECT ${productColumns}, p.model, p.search_text,
       (SELECT GROUP_CONCAT(pi.identifier_value SEPARATOR ' ')
        FROM product_identifiers pi WHERE pi.product_id = p.id) AS identifiers,
       (SELECT GROUP_CONCAT(COALESCE(pav.value_text, CAST(pav.value_number AS CHAR)) SEPARATOR ' ')
        FROM product_attribute_values pav WHERE pav.product_id = p.id) AS searchable_specs
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     ${inventoryJoin}
     WHERE p.is_active = 1 ${categoryFilter}
     ORDER BY p.id DESC`,
    params
  );

  return rows
    .map(product => ({ ...product, relevance: scoreProduct(product, query) }))
    .filter(product => product.relevance >= 45)
    .sort((a, b) => b.relevance - a.relevance || a.name.localeCompare(b.name, 'vi'));
}

export async function searchProducts(query, limit = 5, offset = 0) {
  const rows = await searchRows(query);
  return { rows: rows.slice(offset, offset + limit), total: rows.length };
}

export async function searchProductsInCategory(categoryId, query, limit = 5, offset = 0) {
  const rows = await searchRows(query, categoryId);
  return { rows: rows.slice(offset, offset + limit), total: rows.length };
}

async function searchAnyRows(queries, categoryId = null) {
  const unique = new Map();
  for (const query of queries) {
    const matches = await searchRows(query, categoryId);
    for (const product of matches) {
      const current = unique.get(product.id);
      if (!current || product.relevance > current.relevance) unique.set(product.id, product);
    }
  }
  return [...unique.values()]
    .sort((a, b) => b.relevance - a.relevance || a.name.localeCompare(b.name, 'vi'));
}

export async function searchProductsAny(queries, limit = 5, offset = 0) {
  const rows = await searchAnyRows(queries);
  return { rows: rows.slice(offset, offset + limit), total: rows.length };
}

export async function searchProductsAnyInCategory(categoryId, queries, limit = 5, offset = 0) {
  const rows = await searchAnyRows(queries, categoryId);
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
