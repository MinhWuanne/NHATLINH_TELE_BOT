import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';

export const headers=['product_id','sku','name','stock','vat_name','misa_id'];
export async function workbook(products){
  const book=new ExcelJS.Workbook();
  const sheet=book.addWorksheet('Tồn kho',{views:[{state:'frozen',ySplit:1}]});
  sheet.columns=headers.map((h,i)=>({header:h,key:h,width:[16,22,46,15,50,30][i]}));
  sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
  sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF145B51'}};
  for(const p of products) sheet.addRow([String(p.id),p.sku,p.name,p.stock,p.vat_name,p.misa_id]);
  for(const i of [1,2,6]) sheet.getColumn(i).numFmt='@';
  return book.xlsx.writeBuffer();
}
export async function parse(data,listOnly=false){
  let rows=[];
  if(data.xlsx){
    const book=new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(data.xlsx,'base64'));
    const sh=book.worksheets[0];
    if(!sh || sh.rowCount>5001 || sh.columnCount>20) throw Error('Kiểm tra lại sheet đầu tiên, tối đa 5.000 dòng và 20 cột.');
    sh.eachRow(row=>{
      const values=[];
      row.eachCell((cell,i)=>{
        if(typeof cell.value==='object') throw Error('Hãy dán dưới dạng giá trị, bỏ công thức và định dạng đặc biệt.');
        values[i-1]=cell.value;
      });
      rows.push(values);
    });
  } else rows=String(data.text||'').trimStart().split(/\r?\n/).map(r=>r.split('\t'));
  const keys=Array.from(rows.shift()||[],v=>String(v??'').trim().toLowerCase());
  if((!listOnly&&!keys.includes('stock')) || !keys.some(k=>['product_id','sku'].includes(k)) ||
    new Set(keys).size!==keys.length || keys.some(k=>!headers.includes(k))) throw Error('Dùng tiêu đề theo mẫu với product_id hoặc sku. Cập nhật kho cần thêm stock.');
  return rows.filter(r=>r.some(v=>String(v??'').trim())).map(r=>Object.fromEntries(keys.map((k,i)=>[k,String(r[i]??'').trim()])));
}

export function preview(products,rows,source='SHEET',at=null){
  if(!Array.isArray(rows)||!rows.length||rows.length>5000) throw Error('Cần từ 1 đến 5.000 dòng.');
  const seen=new Set(), mappings=new Map(), ids=new Map(), skus=new Map();
  for(const p of products){
    ids.set(String(p.id),p);
    if(p.sku) skus.set(p.sku,skus.has(p.sku)?null:p);
    if(p.misa_id) mappings.set(p.misa_id,p);
  }
  const changes=[];
  for(const [i,r] of rows.entries()){
    const fail=msg=>{throw Error('Dòng dữ liệu '+(i+1)+' · '+msg)};
    const misa=String(r.misa_id??'').trim();
    const p=source==='MISA'?mappings.get(misa):r.product_id?ids.get(r.product_id):skus.get(r.sku);
    if(!p || (r.sku&&p.sku!==r.sku) || (r.name&&r.name!==p.name)) fail('Không khớp sản phẩm hoặc trùng SKU. Kiểm tra lại ID.');
    if(seen.has(p.id)) fail('Lặp sản phẩm '+p.name);
    seen.add(p.id);
    if(source==='MISA' && (!Number.isSafeInteger(r.stock)||!r.vat_name?.trim()||!Number.isFinite(Date.parse(at))||Date.parse(at)>Date.now()||Date.parse(at)<=Number(p.stamp||0))) fail('Thiếu dữ liệu AMIS hoặc thời điểm không mới hơn.');
    if(misa && (misa.length>160 || (p.misa_id && misa!==p.misa_id) || (mappings.has(misa)&&mappings.get(misa)!==p))) fail('Mã AMIS đã liên kết hoặc không khớp.');
    if(misa) mappings.set(misa,p);
    const raw=String(r.stock??'').trim();
    if(raw!=='' && (!/^\d+$/.test(raw)||Number(raw)>2147483647||Number(raw)<p.reserved)) fail('Tồn thực tế phải là số nguyên không âm và đủ phần đã giữ.');
    const stock=raw===''?p.stock:Number(raw);
    const vat_name=String(r.vat_name||p.vat_name||'').trim();
    if(vat_name.length>500) fail('Tên VAT quá dài.');
    const misa_id=misa||p.misa_id||'';
    if(source==='SHEET' && stock===p.stock && vat_name===(p.vat_name||'') && misa_id===(p.misa_id||'')) continue;
    if(source==='SHEET' && p.source==='MISA') fail('Sản phẩm đã nhận tồn từ AMIS. Không ghi đè bằng bảng tính.');
    changes.push({id:p.id,name:p.name,before:p.stock,stock,vat_name,misa_id,source,stamp:p.stamp,reserved:p.reserved});
  }
  const token=createHash('sha256').update(JSON.stringify([changes,at])).digest('hex');
  return {changes,token,ids:[...seen]};
}
