import {test} from 'node:test';
import assert from 'node:assert/strict';
import {permitted,network} from '../web/access.js';
import {sourceName,assertLease} from '../web/routing.js';

test('Staff can edit products and draft messages but cannot publish, import, or control bots',()=>{
  for(const url of ['/edit','/draft','/visible','/select'])assert.ok(permitted('STAFF',url));
  for(const url of ['/activate','/control','/apply','/member','/operators','/switch'])assert.ok(!permitted('STAFF',url));
});
test('Manager operates bots and members but cannot switch sources or issue credentials',()=>{
  for(const url of ['/control','/member','/activate','/apply'])assert.ok(permitted('MANAGER',url));
  for(const url of ['/switch','/device','/account','/operators','/events']){
    assert.ok(!permitted('MANAGER',url));assert.ok(permitted('OWNER',url));
  }
  assert.ok(!permitted('OWNER','/unknown'));
  assert.ok(!permitted('invalid','/data'));
});
test('Check exact IPv4 and subnets, fail closed on invalid configuration',()=>{
  const allows=network('127.0.0.1,192.168.10.0/24');
  assert.ok(allows('127.0.0.1')&&allows('192.168.10.45'));
  assert.ok(!allows('127.0.0.2')&&!allows('192.168.11.45'));
  for(const spec of ['','0.0.0.0/0','10.0.0.1/33','*'])assert.throws(()=>network(spec));
});
test('Reject invalid source and missing, stale or unverifiable lease',async()=>{
  assert.throws(()=>sourceName('../admin'));
  await assert.rejects(assertLease({},''));
  await assert.rejects(assertLease({execute:async()=>[[]]},'old'));
  await assert.rejects(assertLease({execute:async()=>{throw Error('offline')}},'test'));
});
test('Only managers and owners can inspect, claim or release support chats',()=>{
  for(const route of ['/inbox','/reply','/release','/chat-photo','/approve-guest']){
    assert.ok(!permitted('STAFF',route));
    assert.ok(permitted('MANAGER',route));
    assert.ok(permitted('OWNER',route));
  }
});
