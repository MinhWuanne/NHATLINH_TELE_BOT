import {test} from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import {prepareReply,choosePhoto,readChatPhoto} from '../src/services/support-photo.js';
import {sendCampaign,parseAlbum} from '../src/services/campaign-photo.js';

const photo=jpeg.encode({width:32,height:32,data:Buffer.alloc(4096,80)}).data.toString('base64');
test('Photo chat preserves the original caption, even on first contact',()=>{
  assert.equal(prepareReply({photo}).caption,'');
  assert.equal(prepareReply({photo,body:'Ảnh đây ạ'}).caption,'Ảnh đây ạ');
  assert.ok(Array.from(prepareReply({photo,body:'a'.repeat(900)}).caption).length<=1024);
  assert.throws(()=>prepareReply({photo,body:'a'.repeat(1025)}));
  assert.equal(prepareReply({photo,body:'a'.repeat(1024),liveId:2}).caption.length,1024);
  assert.throws(()=>prepareReply({photo,body:'a'.repeat(1025),liveId:2}));
  assert.throws(()=>prepareReply({photo:'fake'}));
  assert.throws(()=>prepareReply({body:''}));
});
test('Select only one Telegram size within the download budget',()=>{
  const sizes=[{file_id:'large',width:2000,height:2000,file_size:6000000},
    {file_id:'medium',width:800,height:600},{file_id:'small',width:60,height:80}];
  assert.equal(choosePhoto(sizes),'medium');
  assert.equal(choosePhoto([]),null);
});
test('Do not disclose Telegram download errors or credentials to the browser',async()=>{
  const pool={execute:async()=>[[{telegram_file_id:'abc'}]]};
  const telegram={getFileLink:async()=>{throw Error('private-link')}};
  await assert.rejects(readChatPhoto(pool,telegram,{id:1,messageId:2},30),e=>!e.message.includes('private-link'));
});
test('Albums accept 1 to 10 images and never retry an ambiguous upload',async()=>{
  const message='Album';
  assert.equal(parseAlbum({photo,message}).length,1);
  assert.equal(parseAlbum({photos:Array(10).fill(photo),message}).length,10);
  assert.throws(()=>parseAlbum({photos:Array(11).fill(photo),message}));
  let attempts=0;
  const photos=[{jpeg:Buffer.from(photo,'base64'),telegram_file_id:'a'},{jpeg:Buffer.from(photo,'base64'),telegram_file_id:'b'}];
  await assert.rejects(sendCampaign({sendMediaGroup:async()=>{attempts++;throw Error('timeout')}},'1',{photos,message_text:message}));
  assert.equal(attempts,1);
});
