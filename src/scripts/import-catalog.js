import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.resolve(here, '../../database/catalog-import.json');
const dryRun = process.argv.includes('--dry-run');

function dbConfig() {
  const raw = process.env.MYSQL_URL || process.env.DATABASE_URL;
  let url;
  if (raw) {
    try { url = new URL(raw); } catch { throw new Error('MYSQL_URL/DATABASE_URL không hợp lệ.'); }
  }
  const host = process.env.DB_HOST || url?.hostname;
  const database = process.env.DB_NAME || url?.pathname?.replace(/^\//, '');
  const user = process.env.DB_USER || (url?.username ? decodeURIComponent(url.username) : undefined);
  if (!host || !database || !user) throw new Error('Thiếu DB_HOST/DB_NAME/DB_USER hoặc MYSQL_URL trong .env.');
  return {
    host, database, user,
    port: Number(process.env.DB_PORT || url?.port || 3306),
    password: process.env.DB_PASSWORD ?? (url?.password ? decodeURIComponent(url.password) : ''),
    charset: 'utf8mb4', dateStrings: true, decimalNumbers: true, connectTimeout: 15000
  };
}

function normalize(value) {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd').toLocaleLowerCase('vi-VN').replace(/\s+/g, ' ').trim();
}
function splitCodes(raw) {
  return [...new Set(String(raw ?? '').split(/[;,\n]+/).map(x => x.trim()).filter(Boolean))];
}
function searchText(p) {
  return [p.name,p.sku,p.model,p.alternate_codes,p.brand,p.category,p.subcategory,
    p.short_description,p.description,p.warranty,p.condition_status,p.origin,
    ...(p.attributes ?? []).flatMap(a => [a.name,a.value])].filter(Boolean).join(' ');
}
async function main() {
  let data;
  try { data = JSON.parse(await fs.readFile(dataPath, 'utf8')); }
  catch {
    throw new Error('Không tìm thấy database/catalog-import.json. Hãy chép file dữ liệu đã chuẩn hóa vào thư mục database trước khi import.');
  }
  if (data.product_count !== 448 || data.products?.length !== 448) {
    throw new Error(`Dữ liệu nguồn không hợp lệ: mong đợi 448 sản phẩm, nhận ${data.products?.length ?? 0}.`);
  }
  if (dryRun) {
    console.log('DRY RUN - chưa kết nối hoặc ghi dữ liệu vào MySQL.');
    console.log(JSON.stringify({
      products: data.products.length,
      rootCategories: data.categories.filter(c => !c.parent).length,
      subcategories: data.categories.filter(c => c.parent).length,
      brands: data.brands.length,
      attributeDefinitions: data.attributes.length,
      attributeValues: data.products.reduce((n,p) => n + (p.attributes?.length ?? 0),0),
      stockInitializedFromFile: data.products.filter(p => p.stock !== null).length,
      stockNotProvided: data.products.filter(p => p.stock === null).length
    }, null, 2));
    return;
  }

  const conn = await mysql.createConnection(dbConfig());
  try {
    await conn.beginTransaction();
    const warehouseCode = process.env.DEFAULT_WAREHOUSE_CODE || 'MAIN';
    const warehouseName = process.env.DEFAULT_WAREHOUSE_NAME || 'Kho chính';
    const [wr] = await conn.execute(
      `INSERT INTO warehouses(code,name) VALUES(?,?)
       ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), name=VALUES(name)`,
      [warehouseCode,warehouseName]
    );
    let warehouseId = wr.insertId;
    if (!warehouseId) {
      const [rows] = await conn.execute('SELECT id FROM warehouses WHERE code=?', [warehouseCode]);
      warehouseId = rows[0]?.id;
    }
    if (!warehouseId) throw new Error('Không khởi tạo được kho mặc định.');

    const categoryIds = new Map();
    for (const c of data.categories.filter(x => !x.parent)) {
      const [r] = await conn.execute(
        `INSERT INTO categories(parent_id,code,name,sort_order,is_active) VALUES(NULL,?,?,?,1)
         ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),name=VALUES(name),sort_order=VALUES(sort_order),is_active=1`,
        [c.code,c.name,c.sort_order]
      );
      let id = r.insertId;
      if (!id) { const [q] = await conn.execute('SELECT id FROM categories WHERE code=?',[c.code]); id=q[0]?.id; }
      categoryIds.set(c.name,id);
    }
    for (const c of data.categories.filter(x => x.parent)) {
      const parentId = categoryIds.get(c.parent);
      if (!parentId) throw new Error(`Thiếu danh mục cha: ${c.parent}`);
      const [r] = await conn.execute(
        `INSERT INTO categories(parent_id,code,name,sort_order,is_active) VALUES(?,?,?,?,1)
         ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),parent_id=VALUES(parent_id),name=VALUES(name),sort_order=VALUES(sort_order),is_active=1`,
        [parentId,c.code,c.name,c.sort_order]
      );
      let id = r.insertId;
      if (!id) { const [q] = await conn.execute('SELECT id FROM categories WHERE code=?',[c.code]); id=q[0]?.id; }
      categoryIds.set(`${c.parent}::${c.name}`,id);
    }

    const brandIds = new Map();
    for (const brand of data.brands) {
      const key = normalize(brand);
      const [r] = await conn.execute(
        `INSERT INTO brands(name,normalized_name,is_active) VALUES(?,?,1)
         ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),name=VALUES(name),is_active=1`,
        [brand,key]
      );
      let id = r.insertId;
      if (!id) { const [q] = await conn.execute('SELECT id FROM brands WHERE normalized_name=?',[key]); id=q[0]?.id; }
      brandIds.set(brand,id);
    }

    const attributeIds = new Map();
    for (const a of data.attributes) {
      const [r] = await conn.execute(
        `INSERT INTO attributes(code,name,data_type,unit,is_filterable,sort_order) VALUES(?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),name=VALUES(name),data_type=VALUES(data_type),
          unit=VALUES(unit),is_filterable=VALUES(is_filterable),sort_order=VALUES(sort_order)`,
        [a.code,a.name,a.data_type,a.unit,a.is_filterable ? 1 : 0,a.sort_order]
      );
      let id = r.insertId;
      if (!id) { const [q] = await conn.execute('SELECT id FROM attributes WHERE code=?',[a.code]); id=q[0]?.id; }
      attributeIds.set(a.code,id);
    }

    const categoryAttributePairs = new Set();
    for (const p of data.products) {
      const cid = categoryIds.get(`${p.category}::${p.subcategory}`);
      for (const a of p.attributes ?? []) {
        const aid = attributeIds.get(a.code);
        if (cid && aid) categoryAttributePairs.add(`${cid}:${aid}:${a.sort_order}`);
      }
    }
    for (const pair of categoryAttributePairs) {
      const [cid,aid,sort] = pair.split(':').map(Number);
      await conn.execute(
        `INSERT INTO category_attributes(category_id,attribute_id,is_required,sort_order) VALUES(?,?,0,?)
         ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order)`, [cid,aid,sort]
      );
    }

    let imported = 0;
    for (const p of data.products) {
      const categoryId = categoryIds.get(`${p.category}::${p.subcategory}`);
      if (!categoryId) throw new Error(`Không tìm thấy danh mục của sản phẩm: ${p.name}`);
      const brandId = p.brand ? (brandIds.get(p.brand) ?? null) : null;
      const [r] = await conn.execute(
        `INSERT INTO products(category_id,brand_id,sku,name,model,short_description,description,warranty,
          condition_status,origin,source_note,search_text,is_active,source_key)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1,?)
         ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),category_id=VALUES(category_id),brand_id=VALUES(brand_id),
          sku=VALUES(sku),name=VALUES(name),model=VALUES(model),short_description=VALUES(short_description),
          description=VALUES(description),warranty=VALUES(warranty),condition_status=VALUES(condition_status),
          origin=VALUES(origin),source_note=VALUES(source_note),search_text=VALUES(search_text),is_active=1`,
        [categoryId,brandId,p.sku,p.name,p.model,p.short_description,p.description,p.warranty,
          p.condition_status,p.origin,p.source_note,searchText(p),p.source_key]
      );
      let productId = r.insertId;
      if (!productId) { const [q] = await conn.execute('SELECT id FROM products WHERE source_key=?',[p.source_key]); productId=q[0]?.id; }
      if (!productId) throw new Error(`Không lấy được ID sản phẩm: ${p.name}`);

      await conn.execute('DELETE FROM product_identifiers WHERE product_id=?',[productId]);
      const identifiers = [];
      if (p.sku) identifiers.push(['SKU',p.sku,1]);
      if (p.model && normalize(p.model)!==normalize(p.sku)) identifiers.push(['MODEL',p.model,0]);
      for (const code of splitCodes(p.alternate_codes)) identifiers.push(['ALTERNATE',code,0]);
      const seen = new Set();
      for (const [type,value,primary] of identifiers) {
        const norm = normalize(value).slice(0,220);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        await conn.execute(
          `INSERT INTO product_identifiers(product_id,identifier_type,identifier_value,normalized_value,is_primary)
           VALUES(?,?,?,?,?)`,[productId,type,String(value).slice(0,220),norm,primary]
        );
      }

      await conn.execute('DELETE FROM product_attribute_values WHERE product_id=?',[productId]);
      for (const a of p.attributes ?? []) {
        const aid = attributeIds.get(a.code);
        if (!aid) throw new Error(`Thiếu định nghĩa thuộc tính ${a.name}`);
        await conn.execute(
          'INSERT INTO product_attribute_values(product_id,attribute_id,value_text) VALUES(?,?,?)',
          [productId,aid,a.value]
        );
      }

      if (p.stock === null) {
        await conn.execute(
          `INSERT INTO inventory_balances(product_id,warehouse_id,quantity_on_hand,quantity_reserved,is_initialized)
           VALUES(?,?,0,0,0) ON DUPLICATE KEY UPDATE product_id=VALUES(product_id)`,
          [productId,warehouseId]
        );
      } else {
        const [balances] = await conn.execute(
          'SELECT quantity_on_hand,quantity_reserved,is_initialized FROM inventory_balances WHERE product_id=? AND warehouse_id=? FOR UPDATE',
          [productId,warehouseId]
        );
        const old = balances[0];
        if (!old) {
          await conn.execute(
            'INSERT INTO inventory_balances(product_id,warehouse_id,quantity_on_hand,quantity_reserved,is_initialized) VALUES(?,?,?,0,1)',
            [productId,warehouseId,p.stock]
          );
          await conn.execute(
            `INSERT INTO inventory_movements(product_id,warehouse_id,movement_type,quantity_delta,quantity_before,quantity_after,note,reference_code)
             VALUES(?,?,'IMPORT',?,NULL,?,'Tồn kho nhập từ Excel',?)`,
            [productId,warehouseId,p.stock,p.stock,data.source_sha256.slice(0,120)]
          );
        } else if (!old.is_initialized || Number(old.quantity_on_hand)!==p.stock) {
          if (Number(old.quantity_reserved)>p.stock) throw new Error(`Tồn kho Excel thấp hơn số lượng đang giữ: ${p.name}`);
          const before = old.is_initialized ? Number(old.quantity_on_hand) : null;
          const delta = before === null ? p.stock : p.stock-before;
          await conn.execute(
            'UPDATE inventory_balances SET quantity_on_hand=?,is_initialized=1 WHERE product_id=? AND warehouse_id=?',
            [p.stock,productId,warehouseId]
          );
          await conn.execute(
            `INSERT INTO inventory_movements(product_id,warehouse_id,movement_type,quantity_delta,quantity_before,quantity_after,note,reference_code)
             VALUES(?,?,'IMPORT',?,?,?,'Tồn kho nhập từ Excel',?)`,
            [productId,warehouseId,delta,before,p.stock,data.source_sha256.slice(0,120)]
          );
        }
      }
      imported++;
    }
    await conn.commit();
    console.log(`Import thành công: ${imported}/${data.products.length} sản phẩm.`);
    console.log('Tồn kho trống vẫn là chưa cập nhật; không bị hiểu thành 0.');
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    await conn.end();
  }
}

main().catch(error => {
  console.error('Import thất bại:', error.message);
  process.exitCode = 1;
});
