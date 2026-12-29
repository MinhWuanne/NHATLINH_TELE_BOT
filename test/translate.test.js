import test from 'node:test';
import assert from 'node:assert/strict';
import {intro} from '../web/intro.js';
import {translateBody,wireTranslation} from '../web/translate.js';

test('intro, catalogue names and blank lines survive without a model',async()=>{
  const vi=intro(['Ổ cứng SSD A'],'vi');
  assert.equal(await translateBody(vi,[['Ổ cứng SSD A','SSD A']],()=>assert.fail()),intro(['SSD A'],'en'));
});

test('custom prose is translated while part numbers and emoji stay intact',async()=>{
  const input='💕 Hàng mới NL-42/A 128 GB\n\n✈️ Giao hàng @sales';
  const output=await translateBody(input,[],async text=>({'Hàng mới':'New arrivals','Giao hàng':'Delivery'})[text]);
  assert.equal(output,'💕 New arrivals NL-42/A 128 GB\n\n✈️ Delivery @sales');
});

test('manual edit wins even when translation resolves late',async t=>{
  const original=globalThis.Translator;
  t.after(()=>{if(original)globalThis.Translator=original;else delete globalThis.Translator});
  let done;
  globalThis.Translator={create:async()=>({translate:()=>new Promise(resolve=>{done=resolve})})};
  const msg={value:'Chào bạn',isConnected:true},en={value:'old'},again={},auto={checked:true};
  let busy;
  wireTranslation({msg,en,again,auto,status:{},preview:{},products:[],display:v=>{busy=v}});
  again.onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(busy,true);
  en.value='manual';
  en.oninput();
  done('Hello');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(en.value,'manual');
  assert.equal(auto.checked,false);
  assert.equal(busy,false);
});
