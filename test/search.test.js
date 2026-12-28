import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProductSearch, tokenizeSearchQuery } from '../src/shared/search.js';

test('removes Vietnamese instruction words from natural-language searches', () => {
  assert.deepEqual(tokenizeSearchQuery('Tìm ổ SSD 960G'), ['ssd', '960g']);
});

test('keeps meaningful product terms and numeric model tokens', () => {
  assert.deepEqual(tokenizeSearchQuery('Tìm RAM DDR4 3200MHz'), ['ram', 'ddr4', '3200mhz']);
});

test('normalizes Vietnamese accents and punctuation', () => {
  assert.deepEqual(tokenizeSearchQuery('Tìm kiếm ổ cứng, 1.92T!'), ['cung', '1', '92t']);
});

test('returns no tokens for instruction-only input', () => {
  assert.deepEqual(tokenizeSearchQuery('Tìm sản phẩm cho tôi'), []);
});

const catalog = [
  {id:1, name:'Phần mềm Win Svr Dat 2025 64Bit Eng 1pk', sku:'WS-25-DAT'},
  {id:2, name:'Microsoft Windows Server 2022 Standard', sku:'WS-22-STD'},
  {id:3, name:'Máy chủ Dell PowerEdge R740', model:'R740', identifiers:'ABC-72'},
  {id:4, name:'Windows 11 Pro', brand_name:'Microsoft'},
  {id:5, name:'Ổ cứng SSD 1.92TB SATA', sku:'SSD-1.92TB'},
  {id:6, name:'SSD 3.84T SAS', sku:'SSD-3.84TB'},
  {id:7, name:'Bộ nhớ DDR4 32GB 3200MHz', misa_id:'NL-782', vat_name:'Linh kiện Kingston'},
  {id:8, name:'RAM DDR5 4 GB'},
];
const find = buildProductSearch(catalog);
const admin = buildProductSearch(catalog,{admin:true});
const ids = rows=>rows.map(p=>p.id).sort((a,b)=>a-b);

test('short and full names work both ways in customer and admin catalogues',()=>{
  for(const search of [find,admin]){
    for(const q of ['winsvr','WIN SVR','win srv','win-svr','winserver','Windows Server',
      'windowsserver','winsrv','win sever','windwos server','Tìm giúp mình win svr']){
      assert.deepEqual(ids(search(q)),[1,2],q);
    }
    for(const q of ['winsvr2025','windows server data center','phan mem win srv dat','win svr 2025 dat']){
      assert.deepEqual(ids(search(q)),[1],q);
    }
    assert.deepEqual(ids(search('ms win svr std')),[2]);
    assert.deepEqual(ids(search('winsvr 2024')),[]);
  }
});

test('typos and transpositions rank below exact names and IDs',()=>{
  assert.deepEqual(ids(find('powereDge dell')),[3]);
  assert.equal(find('powerdege')[0].approximate,true);
  assert.deepEqual(ids(find('microsfot server')),[2]);
  const rows=buildProductSearch([{id:1,name:'Microsfot'},{id:2,name:'Microsoft'},{id:3,sku:'MICROSOFT',name:'Software'}])('microsoft');
  assert.deepEqual(rows.map(p=>[p.id,p.approximate]),[[3,false],[2,false],[1,true]]);
});

test('storage, years, model numbers and technical terms do not get fuzzy corrections',()=>{
  for(const q of ['1.92','1.92T','ssd 1.92 tb','Tìm ổ cứng SSD 1.92T']){
    assert.deepEqual(ids(find(q)),[5],q);
  }
  assert.deepEqual(ids(find('3.84TB')),[6]);
  assert.deepEqual(ids(find('RAM ddr 4 32g')),[7]);
  assert.deepEqual(ids(find('bo nho ddr5')),[8]);
  for(const q of ['R750','SSD 19.2TB','1.93TB','SSD 1.92T SAS','DDR3','ram 33gb','SSD data']){
    assert.deepEqual(ids(find(q)),[],q);
  }
});

test('admin fields are searchable only for admins, comma alternatives deduplicate before pagination',()=>{
  for(const q of ['NL782','linh kien kingston','#7']){
    assert.deepEqual(ids(admin(q)),[7]);
    assert.deepEqual(ids(find(q)),[]);
  }
  assert.deepEqual(ids(find('abc72')),[3]);
  assert.deepEqual(ids(find('WS25DAT')),[1]);
  assert.deepEqual(ids(find(['winsvr','win srv','1.92T'])),[1,2,5]);
  assert.deepEqual(ids(admin('winsvr, win srv, SSD 3.84T')),[1,2,6]);
  assert.equal(admin('').length,catalog.length);
  assert.deepEqual(find(''),[]);
  assert.deepEqual(find('Tìm sản phẩm cho tôi'),[]);
});

test('Windows and server in unrelated fields do not turn a Windows PC into Windows Server',()=>{
  const search=buildProductSearch([
    {id:1,name:'Laptop Windows 11',search_text:'Laptop Windows 11 Máy tính & Máy chủ'},
    {id:2,name:'Server Dell',short_description:'Compatible with Windows 10'},
    {id:3,name:'Win Svr 2022'},
    {id:4,name:'Bộ lưu điện APC BVX700LUI-MS'},
  ]);
  assert.deepEqual(ids(search('winsvr')),[3]);
  assert.deepEqual(ids(search('win svr')),[3]);
  assert.deepEqual(ids(search('widnows server')),[3]);
  assert.deepEqual(ids(search('Microsoft')),[]);
});
