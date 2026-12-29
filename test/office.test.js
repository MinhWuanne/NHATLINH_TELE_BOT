import {test} from 'node:test';
import assert from 'node:assert/strict';
import {officePolicy,officeEndpoint} from '../web/office.js';
import {dayVN} from '../web/backup.js';
const ip='192.168.1.10',cidr='192.168.1.0/24',nic={wifi:[{address:ip,cidr:ip+'/24'}]};
test('office access uses direct peer on the bound private subnet',()=>{
  const allow=officePolicy(ip,cidr,'BOTH',nic);
  assert.ok(allow('192.168.1.25'));
  for(const peer of ['192.168.2.20','10.0.0.3','8.8.8.8','::1','::ffff:192.168.1.25'])assert.ok(!allow(peer));
  for(const net of ['0.0.0.0/0','192.168.0.0/16','192.168.1.0/24,192.168.2.0/24','192.168.2.0/24'])
    assert.throws(()=>officePolicy(ip,net,'BOTH',nic));
  for(const mode of ['DEVICE','NETWORK'])assert.throws(()=>officePolicy(ip,cidr,mode,nic));
  assert.throws(()=>officePolicy(ip,cidr,'BOTH',{}));
  const local=officePolicy('127.0.0.1','127.0.0.1/32','BOTH',{});
  assert.ok(local('127.0.0.1'));assert.ok(!local(ip));
});
test('backup uses Vietnam date on UTC hosts',()=>{
  assert.equal(dayVN(Date.parse('2026-12-31T18:00:00Z')),'2027-01-01');
});

test('one exact origin for HTTPS with optional DNS name',()=>{
  assert.equal(officeEndpoint(ip,4179).host,ip+':4179');
  assert.equal(officeEndpoint(ip,4179,'NL.Example.com').origin,'https://nl.example.com:4179');
  assert.equal(officeEndpoint(ip,443,'nl.example.com').host,'nl.example.com');
  assert.equal(officeEndpoint('127.0.0.1',4179).origin,'http://127.0.0.1:4179');
  assert.throws(()=>officeEndpoint('127.0.0.1',4179,'nl.example.com'));
  for(const name of ['https://nl.test','*.example.com','nl.test/path','nl.test:80','nl..test','x@y.test',ip])
    assert.throws(()=>officeEndpoint(ip,4179,name));
});
