import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monitorIdentity,readIdentity} from '../web/identity.js';
test('TLS rotation skips partial updates, retries and swaps just once',()=>{
  const pair=n=>({cert:Buffer.from([n]),key:Buffer.from([n])});
  const updates=[];
  let err=0,next=pair(1);
  const check=monitorIdentity({setSecureContext:p=>updates.push(p)},pair(1),
    ()=>{if(!next)throw Error('pending');return next},()=>err++);
  check();next=null;check();check();
  assert.equal(err,1);assert.equal(updates.length,0);
  next=pair(2);check();check();
  assert.deepEqual(updates,[pair(2)]);
  assert.throws(()=>readIdentity({WEB_CERT:'package.json',WEB_KEY:'package.json',WEB_BIND:'127.0.0.1'}));
});
