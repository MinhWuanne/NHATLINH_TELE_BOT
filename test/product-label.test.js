import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogText,partNumber,productName,productRow,specLabel} from '../src/client/product-label.js';
import {productList,help} from '../src/client/screens.js';
import {browse} from '../src/client/browse.js';

const en={state:{lang:'en'}},vi={state:{lang:'vi'}};
const ram=Object.freeze({id:42,sku:'EX-123',name:'Thanh RAM Example 16GB DDR5 2Rx8ECC REG chưa ghi'});

test('Telegram translates memory titles and preserves the source and part number',()=>{
  assert.equal(productRow(en,ram),'Example 16GB DDR5 2Rx8 ECC REG Memory\n    P/N · EX-123');
  assert.equal(productRow(vi,ram),ram.name+'\n    P/N · EX-123');
  const embedded={name:'Bộ nhớ trong Example 16GB ECC DIMM (A.B/6+)',sku:'A.B/6+'};
  assert.equal(productRow(en,embedded),'Example 16GB ECC DIMM (A.B/6+)');
  assert.equal(productRow(vi,embedded),embedded.name);
  assert.equal(productName(en,{name:'Thanh Ram Sample 16GB'}),'Sample 16GB Memory');
  assert.equal(productName(en,{name:'Máy chủ Sample CPU'}),'Server Sample CPU');
  assert.equal(productRow(en,{name:'Ổ cứng SSD 1TB'}),'SSD 1TB');
  assert.equal(productRow(en,{name:'Sample  SSD 1TB  BH-1'}),'Sample  SSD 1TB  BH-1');
  assert.equal(productRow(en,{name:'Example (SKU-ABC)',sku:'ABC'}),'Example (P/N ABC)');
});

test('Keep numeric values and translate customer-facing fields only in English',()=>{
  assert.equal(specLabel(en,'Dung lượng'),'Capacity');
  assert.equal(specLabel(vi,'Dung lượng'),'Dung lượng');
  assert.equal(catalogText(en,'8 nhân / 16 luồng'),'8 cores / 16 threads');
  assert.equal(catalogText(en,'1 năm'),'1 year');
  assert.equal(catalogText(en,'11 năm'),'11 years');
  assert.equal(catalogText(en,32),32);
  assert.equal(catalogText(en,'Phụ kiện máy chủ'),'Server accessories');
  assert.equal(catalogText(vi,'Máy chủ'),'Máy chủ');
  const scanner={name:'Máy quét mã vạch có dây_TEST-42',sku:'y_TEST-42'};
  assert.equal(partNumber(scanner),'TEST-42');
  assert.equal(partNumber({...scanner,name:'Device y_TEST-42'}),'y_TEST-42');
  assert.equal(productRow(en,scanner),'Barcode scanner wired_TEST-42');
});

test('Search, saved items, help and filtered browsing share P/N and retain callbacks',()=>{
  for(const ctx of [en,vi]){
    for(const prefix of ['client:searchpage:','client:favorites:page:']){
      const view=productList(ctx,{products:[{...ram,approximate:true}],title:'RAM',page:0,pages:1,prefix});
      assert.ok(view.text.includes(productRow(ctx,ram)));
      assert.doesNotMatch(view.text+help(ctx),/SKU/);
      assert.equal(view.keyboard.reply_markup.inline_keyboard[0][0].callback_data,
        'client:product:42:'+prefix.slice(7)+'0');
    }
    const view=browse(ctx,[ram],'nl:ram:l:0');
    assert.ok(view.text.includes(productRow(ctx,ram)));
    assert.equal(view.keyboard.reply_markup.inline_keyboard[0][0].callback_data,'ni:42:ram:0');
  }
});
