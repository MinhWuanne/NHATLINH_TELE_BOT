import { pool } from '../db/pool.js';
import { env } from '../config/env.js';

const MAX_STOCK = 4_294_967_295;
const MAX_DELTA = 2_147_483_647;
const warehouseCode = env.defaultWarehouseCode;

export async function findInventoryProducts(query, limit = 10) {
  const q = String(query ?? '').trim();
  if (!q) return [];
  const numericId = /^#?\d+$/.test(q) ? Number(q.replace('#', '')) : null;
  const term = `%${q}%`;
  const [rows] = await pool.execute(
    `SELECT p.id, p.name, p.sku, b.name AS brand_name
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     LEFT JOIN product_identifiers pi ON pi.product_id = p.id
     WHERE p.is_active = 1
       AND ( (? IS NOT NULL AND p.id = ?) OR p.sku LIKE ? OR p.name LIKE ?
             OR p.model LIKE ? OR pi.identifier_value LIKE ? )
     GROUP BY p.id, p.name, p.sku, b.name
     ORDER BY CASE WHEN (? IS NOT NULL AND p.id = ?) OR p.sku = ? THEN 0 ELSE 1 END,
              p.name
     LIMIT ?`,
    [numericId, numericId, term, term, term, term, numericId, numericId, q, limit]
  );
  return rows;
}

async function getWarehouse(connection) {
  const [rows] = await connection.execute(
    'SELECT id, code, name FROM warehouses WHERE code = ? AND is_active = 1 LIMIT 1',
    [warehouseCode]
  );
  if (!rows[0]) throw new Error(`Không tìm thấy kho đang hoạt động: ${warehouseCode}`);
  return rows[0];
}

export async function getInventoryProduct(productId) {
  const [rows] = await pool.execute(
    `SELECT p.id, p.name, p.sku, b.name AS brand_name,
       ib.quantity_on_hand, ib.quantity_reserved, ib.is_initialized,
       CASE WHEN ib.is_initialized = 1
         THEN ib.quantity_on_hand - ib.quantity_reserved ELSE NULL END AS quantity_available,
       w.name AS warehouse_name
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     LEFT JOIN warehouses w ON w.code = ?
     LEFT JOIN inventory_balances ib ON ib.product_id = p.id AND ib.warehouse_id = w.id
     WHERE p.id = ? AND p.is_active = 1 LIMIT 1`,
    [warehouseCode, productId]
  );
  return rows[0] ?? null;
}

export async function listInventory(page = 1, pageSize = 10) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.max(1, Math.min(20, Number(pageSize) || 10));
  const offset = (safePage - 1) * safeSize;
  const [rows] = await pool.execute(
    `SELECT p.id, p.name, p.sku, ib.quantity_on_hand, ib.quantity_reserved,
       ib.is_initialized,
       CASE WHEN ib.is_initialized = 1
         THEN ib.quantity_on_hand - ib.quantity_reserved ELSE NULL END AS quantity_available
     FROM products p
     JOIN warehouses w ON w.code = ?
     LEFT JOIN inventory_balances ib ON ib.product_id = p.id AND ib.warehouse_id = w.id
     WHERE p.is_active = 1
     ORDER BY p.name LIMIT ? OFFSET ?`,
    [warehouseCode, safeSize, offset]
  );
  const [[{ total }]] = await pool.execute(
    'SELECT COUNT(*) AS total FROM products WHERE is_active = 1'
  );
  return { rows, page: safePage, pageSize: safeSize, total: Number(total) };
}

export async function changeInventory({ productId, type, quantity, note, adminTelegramId }) {
  const allowed = new Set(['INITIALIZE', 'IN', 'OUT', 'ADJUST']);
  if (!allowed.has(type)) throw new Error('Loại thao tác tồn kho không hợp lệ.');
  if (!Number.isSafeInteger(productId) || productId <= 0) throw new Error('product_id không hợp lệ.');
  if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > MAX_STOCK) {
    throw new Error('Số lượng phải là số nguyên từ 0 đến 4.294.967.295.');
  }
  if (type !== 'ADJUST' && quantity <= 0) throw new Error('Số lượng phải lớn hơn 0.');
  if (type === 'ADJUST' && quantity > MAX_STOCK) throw new Error('Số lượng vượt giới hạn.');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const warehouse = await getWarehouse(connection);
    const [products] = await connection.execute(
      'SELECT id, name, sku FROM products WHERE id = ? AND is_active = 1 FOR UPDATE',
      [productId]
    );
    const [[linked]]=await connection.execute(
      "SELECT product_id FROM catalog_bridge WHERE product_id=? AND warehouse_id=? AND source_type='MISA' FOR UPDATE",
      [productId,warehouse.id]);
    if(linked) throw Error('Tồn mặt hàng này do AMIS quản lý.');
    const product = products[0];
    if (!product) throw new Error('Không tìm thấy sản phẩm đang hoạt động.');

    await connection.execute(
      `INSERT IGNORE INTO inventory_balances
       (product_id, warehouse_id, quantity_on_hand, quantity_reserved, is_initialized)
       VALUES (?, ?, 0, 0, 0)`,
      [productId, warehouse.id]
    );
    const [balances] = await connection.execute(
      `SELECT id, quantity_on_hand, quantity_reserved, is_initialized
       FROM inventory_balances
       WHERE product_id = ? AND warehouse_id = ? FOR UPDATE`,
      [productId, warehouse.id]
    );
    const balance = balances[0];
    const before = Number(balance.quantity_on_hand);
    const reserved = Number(balance.quantity_reserved);
    const initialized = Number(balance.is_initialized) === 1;

    if (type === 'INITIALIZE' && initialized) {
      throw new Error('Sản phẩm đã được khởi tạo tồn kho. Dùng /stockadjust nếu cần điều chỉnh.');
    }
    if (type !== 'INITIALIZE' && !initialized) {
      throw new Error('Sản phẩm chưa khởi tạo tồn kho. Hãy dùng /stockinit trước.');
    }

    let after;
    let delta;
    if (type === 'INITIALIZE') {
      if (reserved !== 0) throw new Error('Không thể khởi tạo khi đã có số lượng giữ chỗ.');
      after = quantity;
      delta = quantity;
    } else if (type === 'IN') {
      after = before + quantity;
      delta = quantity;
    } else if (type === 'OUT') {
      const available = before - reserved;
      if (quantity > available) {
        throw new Error(`Không đủ tồn khả dụng. Hiện có thể xuất tối đa ${available}.`);
      }
      after = before - quantity;
      delta = -quantity;
    } else {
      if (quantity < reserved) {
        throw new Error(`Tồn thực tế không thể thấp hơn số lượng đang giữ chỗ (${reserved}).`);
      }
      after = quantity;
      delta = after - before;
    }

    if (after > MAX_STOCK || Math.abs(delta) > MAX_DELTA) {
      throw new Error('Số lượng thay đổi vượt giới hạn lưu trữ của cơ sở dữ liệu.');
    }

    await connection.execute(
      `UPDATE inventory_balances
       SET quantity_on_hand = ?, is_initialized = 1
       WHERE id = ?`,
      [after, balance.id]
    );
    await connection.execute(
      `INSERT INTO inventory_movements
       (product_id, warehouse_id, admin_telegram_id, movement_type,
        quantity_delta, quantity_before, quantity_after, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [productId, warehouse.id, adminTelegramId, type, delta, initialized ? before : null, after, note || null]
    );
    await connection.execute(
      `INSERT INTO admin_audit_logs
       (admin_telegram_id, action, entity_type, entity_id, old_data, new_data)
       VALUES (?, ?, 'inventory', ?, ?, ?)`,
      [
        adminTelegramId,
        `INVENTORY_${type}`,
        productId,
        JSON.stringify({ quantity_on_hand: initialized ? before : null, quantity_reserved: reserved, is_initialized: initialized }),
        JSON.stringify({ quantity_on_hand: after, quantity_reserved: reserved, is_initialized: true, delta, note: note || null, warehouse_code: warehouse.code })
      ]
    );

    await connection.commit();
    return { product, warehouse, type, before: initialized ? before : null, after, delta, reserved, available: after - reserved };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getInventoryHistory(productId, limit = 10) {
  const safeLimit = Math.max(1, Math.min(30, Number(limit) || 10));
  const [rows] = await pool.execute(
    `SELECT im.id, im.movement_type, im.quantity_delta, im.quantity_before,
       im.quantity_after, im.note, im.reference_code, im.admin_telegram_id, im.created_at,
       p.name AS product_name, p.sku
     FROM inventory_movements im
     JOIN products p ON p.id = im.product_id
     JOIN warehouses w ON w.id = im.warehouse_id
     WHERE im.product_id = ? AND w.code = ?
     ORDER BY im.id DESC LIMIT ?`,
    [productId, warehouseCode, safeLimit]
  );
  return rows;
}
