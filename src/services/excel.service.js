import ExcelJS from 'exceljs';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import { normalizeBrandName } from '../shared/normalize.js';
export async function importWorkbook(buffer,adminId){
 if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw Error('Tệp Excel rỗng hoặc không hợp lệ.');
 if (buffer.length > 10 * 1024 * 1024) throw Error('File vượt giới hạn 10 MB.');
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(buffer);const sh=wb.worksheets[0];if(!sh)throw Error('File không có worksheet.');
 if (sh.rowCount > 5001) throw Error('File vượt giới hạn 5.000 dòng dữ liệu. Hãy chia nhỏ tệp trước khi nhập.');
 const headers={};sh.getRow(1).eachCell((c,i)=>headers[String(c.value??'').trim().toLowerCase()]=i);
 for(const h of ['category_id','name'])if(!headers[h])throw Error('Thiếu cột bắt buộc '+h);
 const conn=await pool.getConnection();let imported=0,skipped=0,errorCount=0;const errors=[];const addError=message=>{errorCount++;if(errors.length<30)errors.push(message);};
 try{
  await conn.beginTransaction();const [[wh]]=await conn.execute('SELECT id FROM warehouses WHERE code=? AND is_active=1',[env.defaultWarehouseCode]);if(!wh)throw Error('Không tìm thấy kho mặc định.');
  for(let n=2;n<=sh.rowCount;n++){
   const row=sh.getRow(n),v=h=>headers[h]?row.getCell(headers[h]).value:null;
   const name=String(v('name')??'').trim();if(!name&&!v('category_id'))continue;
   const cat=Number(v('category_id'));let stock=null;const sv=v('stock');
   if(sv!==null&&sv!==undefined&&String(sv).trim()!==''){stock=Number(sv);if(!Number.isSafeInteger(stock)||stock<0||stock>4294967295){skipped++;addError('Dòng '+n+': stock phải là số nguyên không âm.');continue;}}
   if(!name||!Number.isSafeInteger(cat)||cat<=0){skipped++;addError('Dòng '+n+': thiếu name hoặc category_id không hợp lệ.');continue;}
   const [[category]]=await conn.execute('SELECT id FROM categories WHERE id=? AND is_active=1',[cat]);if(!category){skipped++;addError('Dòng '+n+': danh mục không tồn tại.');continue;}
   const brand=String(v('brand')??'').trim();let brandId=null;
   if(brand){const norm=normalizeBrandName(brand);const [b]=await conn.execute('INSERT INTO brands(name,normalized_name,is_active) VALUES(?,?,1) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),name=VALUES(name)',[brand,norm]);brandId=b.insertId||null;if(!brandId){const [[x]]=await conn.execute('SELECT id FROM brands WHERE normalized_name=?',[norm]);brandId=x.id;}}
   const sku=String(v('sku')??'').trim()||null,model=String(v('model')??'').trim()||null,desc=String(v('short_description')??'').trim()||null;
   const [p]=await conn.execute('INSERT INTO products(category_id,brand_id,sku,name,model,short_description,is_active,show_specs) VALUES(?,?,?,?,?,?,1,1)',[cat,brandId,sku,name,model,desc]);const pid=p.insertId;
   await conn.execute('INSERT INTO inventory_balances(product_id,warehouse_id,quantity_on_hand,quantity_reserved,is_initialized) VALUES(?,?,?,0,?)',[pid,wh.id,stock??0,stock===null?0:1]);
   if(stock!==null)await conn.execute("INSERT INTO inventory_movements(product_id,warehouse_id,admin_telegram_id,movement_type,quantity_delta,quantity_before,quantity_after,note) VALUES(?,?,?,'IMPORT',?,NULL,?,'Nhập từ Excel')",[pid,wh.id,adminId,stock,stock]);
   await conn.execute('INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,new_data) VALUES(?,?,?,?,?)',[adminId,'EXCEL_IMPORT_CREATE','product',pid,JSON.stringify({name,category_id:cat,sku,stock,row:n})]);imported++;
  }
  await conn.execute('INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,new_data) VALUES(?,?,?,?)',[adminId,'EXCEL_IMPORT','import',JSON.stringify({imported,skipped})]);
  await conn.commit();return {imported,skipped,errors,errorCount,errorsTruncated:Math.max(0,errorCount-errors.length)};
 }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}
