// Read-only reconciliation. Only inspect the description column in the main list.
// Never read prices or infer stock from unlabelled columns or configuration sheets.
import ExcelJS from 'exceljs';
import {readFile} from 'node:fs/promises';
import {profile,families} from '../src/shared/catalog-profile.js';

const [, , source, reference='database/catalog-import.json']=process.argv;
if(!source)throw Error('Dùng node scripts/review-catalog.js <file.xlsx> [catalog-import.json]');
const workbook=await new ExcelJS.Workbook().xlsx.readFile(source);
const sheet=workbook.getWorksheet('Microsoftgenuine');
const key=s=>String(s??'').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
if(!sheet||key(sheet.getCell('B10').text)!==key('Mô tả chi tiết hàng hóa'))throw Error('Không đúng mẫu danh mục, cần kiểm tra sheet và cột mô tả.');
const sourceRows=[],duplicates=new Map();
sheet.eachRow((row,index)=>{
  if(index<=10||!/^\d+$/.test(row.getCell(1).text.trim()))return;
  const name=row.getCell(2).text.replace(/\s+/g,' ').trim();
  if(!name)return;
  sourceRows.push({index,name});
  const group=duplicates.get(name)||[];
  group.push(index);
  duplicates.set(name,group);
});
const catalog=await readFile(reference,'utf8').then(JSON.parse).catch(e=>{
  if(e.code!=='ENOENT'||process.argv[3])throw e;
  return null;
});
const groups=new Map(),pending=[],used=new Set();
const products=catalog?.products||[];
const buckets=new Map();
for(const p of products){
  const id=key(p.description||p.name);
  if(!buckets.has(id))buckets.set(id,[]);
  buckets.get(id).push(p);
}
for(const row of sourceRows){
  const match=buckets.get(key(row.name))?.shift();
  if(match)used.add(match);
  else pending.push(row.index);
  const kind=profile(match||row).kind;
  groups.set(kind,(groups.get(kind)||0)+1);
}
console.log('Số dòng có mô tả:',sourceRows.length);
console.table([...groups].map(([k,n])=>({nhom:families[k][0],soDong:n})));
console.log('Trùng mô tả (giữ nguyên từng dòng):',[...duplicates.values()].filter(a=>a.length>1));
if(catalog){
  console.log('Khớp mô tả chuẩn hóa:',used.size,'/ Tổng bên danh mục:',products.length);
  console.log('Dòng cần đối chiếu thủ công:',pending);
}else console.log('Không có bản nhập để so sánh. Chỉ phân nhóm theo tên từ Excel.');
console.log('Chỉ rà soát tại máy, không kết nối hay ghi dữ liệu vào MySQL.');
