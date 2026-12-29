import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profile,filterFamily,publicCategory} from '../src/shared/catalog-profile.js';
import {browse} from '../src/client/browse.js';

const vi={state:{lang:'vi'}},en={state:{lang:'en'}};
const list=[
  {id:10,name:'SSD 1.92TB SAS',sku:'X1',brand_name:'ABC',is_initialized:1,quantity_available:2},
  {id:11,name:'SSD 1.92TB SATA',sku:'X2',brand_name:'BCD',is_initialized:1,quantity_available:0},
  {id:12,name:'SSD 960GB SAS',sku:'X3',brand_name:'BCD',is_initialized:0,quantity_available:9},
  {id:13,name:'Máy chủ 16GB RAM 2x SSD 1.92TB SAS',sku:'X4'},
  {id:14,name:'SSD 1.92TB SAS',sku:'X5',brand_name:'DEF',is_initialized:1,quantity_available:0}
];
const keys=view=>view.keyboard.reply_markup.inline_keyboard.flat();
function tap(view,pattern,products=list){
  const key=keys(view).find(b=>pattern.test(b.text));
  assert.ok(key,String(pattern));
  return browse(vi,products,key.callback_data);
}

test('The main equipment takes priority over display, CPU threads, RAM and compatibility descriptions',()=>{
  assert.equal(publicCategory({name:'Bộ lưu điện UPS màn hình LCD',category_name:'Màn hình'}),'Nguồn & UPS');
  const cpu=profile({name:'Bộ vi xử lý Xeon 12C/24T DDR4',category_name:'RAM (Bộ nhớ trong)'});
  assert.equal(cpu.kind,'cpu');
  assert.equal(cpu.size,undefined);
  assert.equal(profile({name:'Card mạng Fibre Channel HBA'}).kind,'hba');
  assert.equal(profile({name:'Khay gắn ổ cứng SSD'}).kind,'parts');
  assert.equal(profile({name:'Ổ cứng 1.92TB SSD SAS HDD'}).kind,'drive');
  assert.equal(profile({name:'RAM DDR5 2G-64 UDIMM (16GB)'}).size,'16 GB');
  assert.equal(profile({name:'Ổ cứng SSD 12G SAS 960GB'}).size,'960 GB');
  assert.equal(profile({name:'Windows Server 2025'}).kind,'soft');
  assert.equal(profile({name:'SSD',show_specs:0,short_description:'1 TB'}).size,undefined);
});

test('An explicit component search excludes complete systems, without filtering exact codes or alternatives',()=>{
  assert.deepEqual(filterFamily(list,['SSD SAS']).map(p=>p.id),[10,11,12,14]);
  assert.equal(filterFamily(list,['SSD','máy chủ']).length,list.length);
  assert.equal(filterFamily([{...list[3],relevance:4000}],['SSD']).length,1);
});

test('Two-column drilldown, intersecting filters, stock, old keyboards and return path',()=>{
  const root=browse(vi,list);
  const ssd=tap(root,/^SSD · 4/);
  const sas=tap(tap(ssd,/Giao tiếp/),/^SAS · 3/);
  const large=tap(tap(sas,/Dung lượng/),/^1.92 TB · 2/);
  const stock=tap(large,/Còn hàng · 1/);
  const result=tap(stock,/Xem sản phẩm/);
  assert.match(result.text,/1. 🟢 SSD 1.92TB SAS/);
  assert.doesNotMatch(result.text,/X[2345]/);
  assert.ok(keys(result)[0].callback_data.startsWith('ni:10:'));
  assert.equal(tap(result,/Quay lại/).text,stock.text);
  assert.equal(tap(stock,/Quay lại/).text,large.text);
  assert.equal(tap(stock,/Xóa bộ lọc/).text,ssd.text);
  assert.match(tap(large,/Còn hàng/,list.slice(1)).text,/chọn lại/);
  for(const view of [root,ssd,sas,large,stock,result]){
    assert.ok(view.keyboard.reply_markup.inline_keyboard.every(row=>row.length<=2));
    assert.ok(keys(view).every(b=>Buffer.byteLength(b.callback_data)<=64));
  }
});

test('Long names, repeated products, brand pages, and changing inventory stay navigable',()=>{
  const rows=Array.from({length:15},(_,i)=>({...list[0],id:i+1,name:'SSD '+'a'.repeat(496),
    sku:'v'.repeat(120),brand_name:'Hãng '+i}));
  const first=browse(vi,rows,'nl:ssd:l:0');
  assert.ok(first.text.length<4096);
  assert.equal(keys(first).filter(k=>k.callback_data.startsWith('ni:')).length,5);
  assert.ok(keys(tap(first,/Sau/,rows))[0].callback_data.startsWith('ni:6:'));
  assert.ok(keys(tap(browse(vi,rows,'nl:ssd:brand:0'),/Sau/,rows)).some(b=>b.text.startsWith('Hãng 14')));
  assert.match(browse(en,[]).text,/Categories · 0/);
  assert.match(browse(vi,rows,'nl:ssd.bad:m:0').text,/chọn lại/);
});
