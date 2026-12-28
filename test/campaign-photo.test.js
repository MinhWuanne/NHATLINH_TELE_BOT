import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import {MAX_BYTES,parsePhoto,sendCampaign} from '../src/services/campaign-photo.js';

const bytes=jpeg.encode({width:8,height:8,data:Buffer.alloc(8*8*4,120)}).data;
const encoded=bytes.toString('base64');
test('JPEG caption allows 1024 characters and rejects excess without truncation',()=>{
  assert.deepEqual(parsePhoto(encoded,'🌿'.repeat(1024)),bytes);
  assert.throws(()=>parsePhoto(encoded,'a'.repeat(1025)));
  assert.throws(()=>parsePhoto(encoded,' '));
  assert.equal(parsePhoto(null,'a'.repeat(4096)),null);
});
test('Reject malformed, oversized or excessively wide images',()=>{
  for(const bad of ['bad',encoded.slice(0,-8),Buffer.alloc(MAX_BYTES+1).toString('base64'),
    jpeg.encode({width:64,height:2,data:Buffer.alloc(64*2*4)}).data.toString('base64')]){
    assert.throws(()=>parsePhoto(bad,'test'));
  }
});
test('Photo and caption travel together, reuse the Telegram identifier and preserve text-only messages',async()=>{
  const calls=[];
  const bot={sendPhoto:(...args)=>calls.push(args),sendMessage:(...args)=>calls.push(args)};
  const message_text='Ưu tiên hỗ trợ';
  await sendCampaign(bot,'12',{message_text,jpeg:bytes});
  await sendCampaign(bot,'34',{message_text,jpeg:bytes,telegram_file_id:'saved'});
  await sendCampaign(bot,'56',{message_text});
  assert.equal(calls.length,3);
  assert.equal(calls[0][1].source,bytes);
  assert.equal(calls[0][2].caption,message_text);
  assert.equal(calls[1][1],'saved');
  assert.equal(calls[2][1],message_text);
});
test('Upload again for invalid cached ID only, never after ambiguous timeout',async()=>{
  const campaign={message_text:'Mẫu',jpeg:bytes,telegram_file_id:'old'};
  let tries=0;
  const bot={async sendPhoto(chat,file){
    tries++;
    if(file==='old')throw {response:{error_code:400,description:'Bad Request: wrong file identifier'}};
    return file.source;
  }};
  assert.equal(await sendCampaign(bot,'1',campaign),bytes);
  assert.equal(tries,2);
  const timeout={async sendPhoto(){tries++;throw Error('timeout')}};
  await assert.rejects(sendCampaign(timeout,'2',{...campaign,telegram_file_id:'new'}));
  assert.equal(tries,3);
});
