import {productSearchFields} from '../src/services/product-search-fields.js';
import {pool} from '../src/db/pool.js';
import {env} from '../src/config/env.js';
import {preview} from './bridge.js';
import {randomUUID} from 'node:crypto';
export const admin=Number(process.env.WEB_ADMIN_ID);

export const warehouse=env.defaultWarehouseCode;
export async function products({connection=pool,lock=false,search=false}={}){
  const details=search?`p.model,p.short_description,
    (SELECT name FROM brands WHERE id=p.brand_id) AS brand_name,
    (SELECT name FROM categories WHERE id=p.category_id) AS category_name,
    ${productSearchFields},`:'';
  const [rows]=await connection.execute(`SELECT p.id,p.name,p.sku,p.is_active AS active,${details}
    IF(i.is_initialized,i.quantity_on_hand,NULL) AS stock,COALESCE(i.quantity_reserved,0) AS reserved,
    w.id AS wid,b.misa_id,b.vat_name,b.source_type AS source,
    COALESCE(TIMESTAMPDIFF(MICROSECOND,'1970-01-01',b.observed_at) DIV 1000,0) AS stamp
    FROM products p JOIN warehouses w ON w.code=? AND w.is_active=1
    LEFT JOIN inventory_balances i ON i.product_id=p.id AND i.warehouse_id=w.id
    LEFT JOIN catalog_bridge b ON b.product_id=p.id AND b.warehouse_id=w.id
    ORDER BY p.id`+(lock?' FOR UPDATE':''),[warehouse]);
  return rows;
}
export async function apply(rows,token,source='SHEET',at=null,actor=admin){
  if(!Number.isSafeInteger(actor)||actor<1)throw Error('Thiếu ID quản trị.');
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const all=await products({connection:c,lock:true});
    const plan=preview(all,rows,source,at);
    if(token!==plan.token) throw Error('Dữ liệu đã thay đổi, hãy xem trước lại.');
    const ref=randomUUID();
    for(const x of plan.changes){
      const p=all.find(p=>p.id===x.id);
      if(x.stock!==x.before){
        await c.execute(`INSERT INTO inventory_balances(product_id,warehouse_id,quantity_on_hand,is_initialized)
          VALUES(?,?,?,1) ON DUPLICATE KEY UPDATE quantity_on_hand=?,is_initialized=1`,[x.id,p.wid,x.stock,x.stock]);
        await c.execute(`INSERT INTO inventory_movements(product_id,warehouse_id,admin_telegram_id,
          movement_type,quantity_delta,quantity_before,quantity_after,note,reference_code)
          VALUES(?,?,?,'IMPORT',?,?,?,?,?)`,[x.id,p.wid,actor,x.stock-(x.before??0),x.before,x.stock,source,ref]);
      }
      const time=(at?new Date(at):new Date()).toISOString().slice(0,23).replace('T',' ');
      const values=[x.misa_id||null,x.vat_name||null,source,time,x.id,p.wid];
      await c.execute(p.source
        ? 'UPDATE catalog_bridge SET misa_id=?,vat_name=?,source_type=?,observed_at=? WHERE product_id=? AND warehouse_id=?'
        : 'INSERT INTO catalog_bridge(misa_id,vat_name,source_type,observed_at,product_id,warehouse_id) VALUES(?,?,?,?,?,?)',values);
      await c.execute(`INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,old_data,new_data)
        VALUES(?,?,'product',?,?,?)`,[actor,'SYNC_'+source,x.id,JSON.stringify(p),JSON.stringify({...x,ref,time})]);
    }
    await c.commit();
    return {count:plan.changes.length,ref};
  }catch(e){await c.rollback();throw e}finally{c.release()}
}
