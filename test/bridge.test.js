import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,workbook,preview} from '../web/bridge.js';
const p={id:1,name:'Tên mới',sku:'001',stock:5,reserved:0};
test('Excel roundtrip preserves Vietnamese and SKU',async()=>{
  const rows=await parse({xlsx:Buffer.from(await workbook([p])).toString('base64')});
  assert.equal(rows[0].sku,'001');assert.equal(rows[0].name,p.name);
  assert.equal(preview([p],rows).changes.length,0);
});
test('Blank preserves stock and 0 clears it',async()=>{
  for(const v of ['','0']){
    const rows=await parse({text:'sku\tstock\n001\t'+v});
    assert.equal(preview([p],rows).changes.length,v?1:0);
  }
});
test('Reject ambiguous SKU and repeated product',()=>{
  const r={sku:'001',stock:'8'};
  assert.throws(()=>preview([p,{...p,id:2}],[r]));
  assert.throws(()=>preview([p],[r,r]));
});
test('Do not lower below reserved or accept fractions',()=>{
  for(const stock of ['1','-1','3.2'])assert.throws(()=>preview([{...p,reserved:2}],[{sku:p.sku,stock}]));
});
test('AMIS requires existing link, fresh data, integer stock, VAT name',()=>{
  const row={misa_id:'X',stock:0,vat_name:'VAT'};
  const at='2025-01-01T01:00:00Z';
  const linked={...p,misa_id:'X',source:'MISA'};
  assert.throws(()=>preview([p],[row],'MISA',at));
  assert.throws(()=>preview([{...linked,stamp:Date.parse(at)}],[row],'MISA',at));
  assert.throws(()=>preview([linked],[{...row,stock:null}],'MISA',at));
  assert.throws(()=>preview([linked],[{...row,vat_name:''}],'MISA',at));
  assert.throws(()=>preview([linked],[{sku:p.sku,stock:'2'}]));
  assert.equal(preview([linked],[row],'MISA',at).changes[0].stock,0);
});
