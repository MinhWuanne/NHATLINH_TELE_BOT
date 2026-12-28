// Input contract for a future authenticated AMIS reader. No credentials in the web client.
import {readFile} from 'node:fs/promises';
import {products,warehouse,apply} from './store.js';
import {pool} from '../src/db/pool.js';
import {preview} from './bridge.js';
try{
  const {warehouse:code,observedAt,items}=JSON.parse(await readFile(process.argv[2],'utf8'));
  if(code!==warehouse || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(observedAt))
    throw Error('Sai kho hoặc thời gian UTC.');
  const plan=preview(await products(),items,'MISA',observedAt);
  if(process.argv[3]) console.log(await apply(items,process.argv[3],'MISA',observedAt));
  else {console.table(plan.changes);console.log('Mã xác nhận',plan.token)}
}finally{await pool.end()}
