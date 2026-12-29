import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productList,homeOptions,welcome} from '../src/client/screens.js';
import {lookupText} from '../src/services/support.js';
import {stockLabel} from '../src/shared/format.js';

const en={state:{lang:'en'}},vi={state:{lang:'vi'}};
test('Five complete names and SKU lines fit a Telegram message and map to the right IDs',()=>{
  const products=Array.from({length:5},(_,i)=>({id:100+i,name:'á'.repeat(496)+' <'+i+'>',sku:'x'.repeat(120)}));
  const {text,keyboard}=productList(en,{products,page:2,pages:4,prefix:'client:searchpage:',title:'z'.repeat(200)});
  assert.ok(Array.from(text).length<=4096);
  const rows=keyboard.reply_markup.inline_keyboard;
  for(const [i,p] of products.entries()){
    assert.ok(text.includes(p.name));
    assert.equal(rows[0][i].text,String(i+1));
    assert.equal(rows[0][i].callback_data,'client:product:'+p.id+':searchpage:2');
  }
  assert.equal(rows[1][0].callback_data,'client:searchpage:1');
  assert.equal(rows[1].at(-1).callback_data,'client:searchpage:3');
});
test('Language choice changes the private keyboard, welcome and availability labels',()=>{
  assert.equal(homeOptions(vi).reply_markup.inline_keyboard.at(-2).at(-1).callback_data,'client:lang:en');
  assert.equal(homeOptions(en).reply_markup.inline_keyboard.at(-2).at(-1).callback_data,'client:lang:vi');
  assert.ok(welcome(en,'<A>').includes('Hello, &lt;A&gt;'));
  assert.match(stockLabel({},'en'),/not updated/);
  assert.match(stockLabel({is_initialized:1,quantity_available:0},'en'),/Out of stock/);
  assert.match(stockLabel({is_initialized:1,quantity_available:10},'en'),/In stock/);
});
test('Support lookup previews are bounded and hide typical credential patterns',()=>{
  for(const term of ['OTP 123456','mật khẩu abc','member_a1b2c3','123456','Password abc'])
    assert.match(lookupText(term),/Đã ẩn/);
  assert.equal(lookupText('win svr'),'win svr');
  assert.equal(Array.from(lookupText('Ổ'.repeat(521))).length,500);
});
