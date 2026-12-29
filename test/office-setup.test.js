import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {officeAddresses} from '../web/office.js';
import {backups} from '../web/backup.js';

test('show actual private networks, never loopback or public addresses',()=>{
  const nic=address=>({address,netmask:'255.255.255.0',cidr:address+'/24'});
  assert.deepEqual(officeAddresses({'Wi-Fi':[nic('192.168.1.10'),nic('127.0.0.1'),nic('8.8.8.8')]}),
    [{name:'Wi-Fi',address:'192.168.1.10',subnet:'192.168.1.0/24'}]);
});

test('only owner sees backup folder, manual disable survives restart without deleting copies',async t=>{
  const root=await mkdtemp(join(tmpdir(),'nl-job-'));
  const env={...process.env};
  t.after(async()=>{for(const k of ['NL_BACKUP_DIR','MYSQL_DUMP']){
    if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];
  }await rm(root,{recursive:true,force:true})});
  delete process.env.NL_BACKUP_DIR;
  const db={host:'127.0.0.1',database:'sample',port:3306},pool={execute:async()=>{}};
  const dir=join(root,'NhatLinh-Backups','sample');
  await mkdir(dir,{recursive:true});
  const file=join(dir,'old.sql.gz');
  await writeFile(file,'sample');
  await writeFile(join(dir,'.daily-3306'),'02:00 VN');
  const first=backups(db,pool,root);
  await first.init();
  assert.equal(first.status().enabled,true);
  assert.equal(first.status().folder,undefined);
  assert.equal(first.status(true).folder,dir);
  await first.setDaily(false,1);
  await access(file);
  const next=backups(db,pool,root);
  await next.init();
  assert.equal(next.status().enabled,false);
  process.env.MYSQL_DUMP=join(root,'missing-dump');
  await assert.rejects(next.setDaily(true,1));
  assert.equal(next.status().enabled,false);
  assert.equal(backups({...db,host:'db.example.org'},pool,root).status(true).canToggle,false);
});
