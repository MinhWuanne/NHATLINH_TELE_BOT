import { pool } from '../db/pool.js';
import { normalizeBrandName } from '../shared/normalize.js';
async function tx(fn){const c=await pool.getConnection();try{await c.beginTransaction();const r=await fn(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}}
async function log(c,admin,action,type,id,oldData,newData){await c.execute('INSERT INTO admin_audit_logs(admin_telegram_id,action,entity_type,entity_id,old_data,new_data) VALUES(?,?,?,?,?,?)',[admin,action,type,id??null,oldData?JSON.stringify(oldData):null,newData?JSON.stringify(newData):null]);}
export async function categories(){const [r]=await pool.execute(`SELECT c.id,c.parent_id,c.name,c.is_active,c.sort_order,COUNT(p.id) product_count FROM categories c LEFT JOIN products p ON p.category_id=c.id GROUP BY c.id,c.parent_id,c.name,c.is_active,c.sort_order ORDER BY c.sort_order,c.name,c.id`);return r;}
function validateCategoryName(name){const value=String(name??'').trim();if(!value)throw Error('Tên danh mục không được để trống.');if(value.length>180)throw Error('Tên danh mục tối đa 180 ký tự.');return value;}
async function ensureUniqueSibling(c,name,parent,excludeId=null){const [rows]=await c.execute('SELECT id FROM categories WHERE parent_id <=> ? AND name=? AND is_active=1 AND (? IS NULL OR id<>?) LIMIT 1',[parent,name,excludeId,excludeId]);if(rows.length)throw Error('Danh mục cùng cấp đã có tên này.');}
export async function categoryAdd(name,parent,admin){return tx(async c=>{const value=validateCategoryName(name);const parentId=parent?Number(parent):null;if(parentId!==null){if(!Number.isSafeInteger(parentId)||parentId<=0)throw Error('ID danh mục cha không hợp lệ.');const [[p]]=await c.execute('SELECT id FROM categories WHERE id=? AND is_active=1 FOR UPDATE',[parentId]);if(!p)throw Error('Danh mục cha không tồn tại hoặc đã bị ẩn.');}await ensureUniqueSibling(c,value,parentId);const [r]=await c.execute('INSERT INTO categories(parent_id,name) VALUES(?,?)',[parentId,value]);await log(c,admin,'CATEGORY_CREATE','category',r.insertId,null,{name:value,parent_id:parentId});return r.insertId;});}
export async function categoryEdit(id,name,admin){return tx(async c=>{const categoryId=Number(id);if(!Number.isSafeInteger(categoryId)||categoryId<=0)throw Error('ID danh mục không hợp lệ.');const value=validateCategoryName(name);const [[o]]=await c.execute('SELECT * FROM categories WHERE id=? FOR UPDATE',[categoryId]);if(!o)throw Error('Không tìm thấy danh mục.');if(!Number(o.is_active))throw Error('Danh mục đang bị ẩn. Hãy khôi phục trước khi sửa.');await ensureUniqueSibling(c,value,o.parent_id,categoryId);if(o.name===value)return;await c.execute('UPDATE categories SET name=? WHERE id=?',[value,categoryId]);await log(c,admin,'CATEGORY_UPDATE','category',categoryId,o,{...o,name:value});});}
export async function categoryDelete(id,admin){return tx(async c=>{const categoryId=Number(id);if(!Number.isSafeInteger(categoryId)||categoryId<=0)throw Error('ID danh mục không hợp lệ.');const [[o]]=await c.execute('SELECT * FROM categories WHERE id=? FOR UPDATE',[categoryId]);if(!o)throw Error('Không tìm thấy danh mục.');if(!Number(o.is_active))throw Error('Danh mục đã được ẩn trước đó.');const [[n]]=await c.execute('SELECT (SELECT COUNT(*) FROM categories WHERE parent_id=?) child_count,(SELECT COUNT(*) FROM products WHERE category_id=?) product_count',[categoryId,categoryId]);if(Number(n.child_count)||Number(n.product_count))throw Error('Không thể ẩn danh mục này vì vẫn còn '+n.child_count+' danh mục con và '+n.product_count+' sản phẩm (kể cả dữ liệu đã ẩn). Hãy xử lý các mục bên trong trước.');await c.execute('UPDATE categories SET is_active=0 WHERE id=?',[categoryId]);await log(c,admin,'CATEGORY_DELETE','category',categoryId,o,{...o,is_active:0});});}
export async function categoryRestore(id,admin){return tx(async c=>{const categoryId=Number(id);if(!Number.isSafeInteger(categoryId)||categoryId<=0)throw Error('ID danh mục không hợp lệ.');const [[o]]=await c.execute('SELECT * FROM categories WHERE id=? FOR UPDATE',[categoryId]);if(!o)throw Error('Không tìm thấy danh mục.');if(Number(o.is_active))throw Error('Danh mục đang hoạt động.');if(o.parent_id){const [[p]]=await c.execute('SELECT id FROM categories WHERE id=? AND is_active=1',[o.parent_id]);if(!p)throw Error('Không thể khôi phục: danh mục cha đang bị ẩn. Hãy khôi phục danh mục cha trước.');}await ensureUniqueSibling(c,o.name,o.parent_id,categoryId);await c.execute('UPDATE categories SET is_active=1 WHERE id=?',[categoryId]);await log(c,admin,'CATEGORY_RESTORE','category',categoryId,o,{...o,is_active:1});});}
export async function searchProductsPage(q,page=1,pageSize=8){const query=String(q??'').trim();const t='%'+query+'%';const numeric=/^#?\d+$/.test(query)?Number(query.replace('#','')):null;const current=Math.max(1,Number(page)||1);const offset=(current-1)*pageSize;const where='(p.name LIKE ? OR p.sku LIKE ? OR p.model LIKE ? OR CAST(p.id AS CHAR)=?)';const params=[t,t,t,numeric??query];const [[count]]=await pool.execute('SELECT COUNT(DISTINCT p.id) total FROM products p WHERE '+where,params);const [rows]=await pool.execute('SELECT p.id,p.name,p.sku,p.model,p.short_description,p.is_active,c.name category_name,b.name brand_name FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE '+where+' ORDER BY CASE WHEN p.id=? THEN 0 WHEN p.sku=? THEN 1 ELSE 2 END,p.name LIMIT ? OFFSET ?',[...params,numeric??-1,query,pageSize,offset]);return {rows,total:Number(count.total),page:current,pageSize};}
export async function adminProductFilterOptions(){
 const [categoryRows]=await pool.execute('SELECT id,name FROM categories WHERE is_active=1 ORDER BY name,id');
 const [brandRows]=await pool.execute('SELECT id,name FROM brands WHERE is_active=1 ORDER BY name,id');
 return {categories:categoryRows,brands:brandRows};
}
export async function searchAdminProductsPage(filters={},page=1,pageSize=5){
 const query=String(filters.query??'').trim();
 const categoryId=filters.categoryId?Number(filters.categoryId):null;
 const brandId=filters.brandId?Number(filters.brandId):null;
 const visibility=['active','hidden'].includes(filters.visibility)?filters.visibility:'all';
 if(categoryId!==null&&(!Number.isSafeInteger(categoryId)||categoryId<=0))throw Error('ID danh mục lọc không hợp lệ.');
 if(brandId!==null&&(!Number.isSafeInteger(brandId)||brandId<=0))throw Error('ID thương hiệu lọc không hợp lệ.');
 const clauses=[],params=[];
 if(query){
  const term='%'+query+'%';
  const numeric=/^#?\d+$/.test(query)?Number(query.replace('#','')):null;
  clauses.push('(p.name LIKE ? OR p.sku LIKE ? OR p.model LIKE ? OR CAST(p.id AS CHAR)=?)');
  params.push(term,term,term,numeric??query);
 }
 if(categoryId!==null){clauses.push('p.category_id=?');params.push(categoryId);}
 if(brandId!==null){clauses.push('p.brand_id=?');params.push(brandId);}
 if(visibility==='active')clauses.push('p.is_active=1');
 if(visibility==='hidden')clauses.push('p.is_active=0');
 const where=clauses.length?' WHERE '+clauses.join(' AND '):'';
 const size=Math.min(20,Math.max(1,Number(pageSize)||5));
 const current=Math.max(1,Number(page)||1);
 const [[count]]=await pool.execute('SELECT COUNT(*) total FROM products p'+where,params);
 const total=Number(count.total),pages=Math.max(1,Math.ceil(total/size)),safePage=Math.min(current,pages);
 const orderQuery=query&&/^#?\d+$/.test(query)?Number(query.replace('#','')):-1;
 const [rows]=await pool.execute(
  'SELECT p.id,p.name,p.sku,p.model,p.short_description,p.is_active,c.name category_name,b.name brand_name FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id'+where+
  ' ORDER BY CASE WHEN p.id=? THEN 0 WHEN p.sku=? THEN 1 ELSE 2 END,p.name,p.id LIMIT ? OFFSET ?',
  [...params,orderQuery,query,size,(safePage-1)*size]
 );
 return {rows,total,page:safePage,pageSize:size,pages,filters:{query,categoryId,brandId,visibility}};
}
export async function products(q){const t='%'+q+'%';const [r]=await pool.execute('SELECT p.id,p.name,p.sku,p.model,p.short_description,p.is_active,c.name category_name,b.name brand_name FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE p.name LIKE ? OR p.sku LIKE ? OR p.model LIKE ? OR CAST(p.id AS CHAR)=? ORDER BY p.name LIMIT 20',[t,t,t,q]);return r;}
export async function productAdd(cat,name,sku,model,brand,admin){return tx(async c=>{const [[x]]=await c.execute('SELECT id FROM categories WHERE id=? AND is_active=1',[cat]);if(!x)throw Error('Danh mục không hợp lệ.');let bid=null;if(brand){const norm=normalizeBrandName(brand);const [b]=await c.execute('INSERT INTO brands(name,normalized_name) VALUES(?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),name=VALUES(name)',[brand,norm]);bid=b.insertId||null;if(!bid){const [[z]]=await c.execute('SELECT id FROM brands WHERE normalized_name=?',[norm]);bid=z.id;}}const [r]=await c.execute('INSERT INTO products(category_id,brand_id,sku,name,model,is_active,show_specs) VALUES(?,?,?,?,?,1,1)',[cat,bid,sku||null,name,model||null]);await log(c,admin,'PRODUCT_CREATE','product',r.insertId,null,{cat,name,sku,model,brand});return r.insertId;});}
export async function productEdit(id,field,value,admin){
 const productId=Number(id);
 if(!Number.isSafeInteger(productId)||productId<=0)throw Error('ID sản phẩm không hợp lệ.');
 const cols={name:'name',sku:'sku',model:'model',description:'short_description',category:'category_id',brand:'brand_id'};
 const col=cols[field];
 if(!col)throw Error('Trường hợp lệ: name, sku, model, description, category, brand.');
 return tx(async c=>{
  const [[o]]=await c.execute('SELECT * FROM products WHERE id=? FOR UPDATE',[productId]);
  if(!o)throw Error('Không tìm thấy sản phẩm.');
  let v=String(value??'').trim();
  if(field==='name'){
   if(!v)throw Error('Tên sản phẩm không được để trống.');
   if(v.length>500)throw Error('Tên sản phẩm tối đa 500 ký tự.');
  }else if(field==='sku'){
   if(v.length>120)throw Error('SKU tối đa 120 ký tự.');
   v=v||null;
  }else if(field==='model'){
   if(v.length>220)throw Error('Model tối đa 220 ký tự.');
   v=v||null;
  }else if(field==='description'){
   if(v.length>1000)throw Error('Mô tả ngắn tối đa 1.000 ký tự.');
   v=v||null;
  }else if(field==='category'){
   const categoryId=Number(v);
   if(!Number.isSafeInteger(categoryId)||categoryId<=0)throw Error('ID danh mục không hợp lệ.');
   const [[z]]=await c.execute('SELECT id FROM categories WHERE id=? AND is_active=1',[categoryId]);
   if(!z)throw Error('Danh mục không hợp lệ.');
   v=categoryId;
  }else if(field==='brand'){
   if(v.length>120)throw Error('Tên thương hiệu tối đa 120 ký tự.');
   if(!v)v=null;
   else{
    const norm=normalizeBrandName(v);
    const [b]=await c.execute('INSERT INTO brands(name,normalized_name,is_active) VALUES(?,?,1) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),name=VALUES(name)',[v,norm]);
    v=b.insertId||null;
    if(!v){const [[z]]=await c.execute('SELECT id FROM brands WHERE normalized_name=?',[norm]);v=z.id;}
   }
  }
  await c.execute('UPDATE products SET '+col+'=? WHERE id=?',[v,productId]);
  await log(c,admin,'PRODUCT_UPDATE','product',productId,{[col]:o[col]},{[col]:v});
 });
}
export async function productVisibility(id,active,admin){return tx(async c=>{const [[o]]=await c.execute('SELECT id,name,is_active FROM products WHERE id=?',[id]);if(!o)throw Error('Không tìm thấy sản phẩm.');await c.execute('UPDATE products SET is_active=? WHERE id=?',[active?1:0,id]);await log(c,admin,active?'PRODUCT_SHOW':'PRODUCT_HIDE','product',id,o,{is_active:active?1:0});});}
export async function specsVisibility(id,visible,admin){return tx(async c=>{const [[o]]=await c.execute('SELECT id,show_specs FROM products WHERE id=?',[id]);if(!o)throw Error('Không tìm thấy sản phẩm.');await c.execute('UPDATE products SET show_specs=? WHERE id=?',[visible?1:0,id]);await log(c,admin,'SPECS_VISIBILITY','product',id,o,{show_specs:visible?1:0});});}
export async function specSet(id,name,value,unit,admin){return tx(async c=>{const [[p]]=await c.execute('SELECT id FROM products WHERE id=?',[id]);if(!p)throw Error('Không tìm thấy sản phẩm.');const code=name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,'_').slice(0,100);const [a]=await c.execute("INSERT INTO attributes(code,name,data_type,unit,is_filterable) VALUES(?,?,'TEXT',?,0) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),name=VALUES(name),unit=VALUES(unit)",[code,name,unit||null]);let aid=a.insertId;if(!aid){const [[z]]=await c.execute('SELECT id FROM attributes WHERE code=?',[code]);aid=z.id;}const [[o]]=await c.execute('SELECT value_text FROM product_attribute_values WHERE product_id=? AND attribute_id=?',[id,aid]);await c.execute('INSERT INTO product_attribute_values(product_id,attribute_id,value_text) VALUES(?,?,?) ON DUPLICATE KEY UPDATE value_text=VALUES(value_text)',[id,aid,value]);await log(c,admin,'SPEC_UPDATE','product',id,{[name]:o?.value_text??null},{[name]:value});});}
export async function contactGet(){const [[r]]=await pool.execute('SELECT * FROM contact_settings WHERE id=1');return r||null;}
export async function contactSet(name,phone,email,note,admin){return tx(async c=>{const [[o]]=await c.execute('SELECT * FROM contact_settings WHERE id=1');await c.execute('INSERT INTO contact_settings(id,contact_name,phone,email,note) VALUES(1,?,?,?,?) ON DUPLICATE KEY UPDATE contact_name=VALUES(contact_name),phone=VALUES(phone),email=VALUES(email),note=VALUES(note)',[name,phone,email||null,note||null]);const [[n]]=await c.execute('SELECT * FROM contact_settings WHERE id=1');await log(c,admin,'CONTACT_UPDATE','contact',1,o,n);return n;});}
export async function auditPage(page=1,pageSize=10){
 const size=Math.min(50,Math.max(1,Number(pageSize)||10));
 const current=Math.max(1,Number(page)||1);
 const [[count]]=await pool.execute('SELECT COUNT(*) total FROM admin_audit_logs');
 const total=Number(count.total);
 const pages=Math.max(1,Math.ceil(total/size));
 const safePage=Math.min(current,pages);
 const [rows]=await pool.execute('SELECT id,admin_telegram_id,action,entity_type,entity_id,created_at FROM admin_audit_logs ORDER BY id DESC LIMIT ? OFFSET ?',[size,(safePage-1)*size]);
 return {rows,total,page:safePage,pageSize:size,pages};
}
export async function auditList(limit=15){const [r]=await pool.execute('SELECT id,admin_telegram_id,action,entity_type,entity_id,created_at FROM admin_audit_logs ORDER BY id DESC LIMIT ?',[Math.min(50,Math.max(1,Number(limit)||15))]);return r;}
