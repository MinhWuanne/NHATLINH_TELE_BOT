import test from 'node:test';
import assert from 'node:assert/strict';
import {broadcast,createBudget} from '../src/jobs/broadcast.js';

test('100 recipients overlap without duplicates, with bounded concurrency',async()=>{
  const ids=Array.from({length:100},(_,i)=>i);
  const seen=[];
  let active=0,peak=0;
  await broadcast(ids,async id=>{
    peak=Math.max(peak,++active);
    await Promise.resolve();
    seen.push(id);
    active--;
  },()=>false);
  assert.equal(peak,10);
  assert.deepEqual(seen,ids);
});

test('rolling message quota counts albums and honors Telegram cooldown',async()=>{
  let time=0;
  const budget=createBudget(()=>time,async ms=>{time+=ms});
  const reserve=n=>budget.reserve(n,()=>false);
  for(let i=0;i<100;i++)await reserve(1);
  assert.equal(time,3000);
  await reserve(10);
  await reserve(10);
  assert.equal(time,4000);
  await reserve(6);
  assert.equal(time,5000);
  budget.pause(3);
  assert.equal(await reserve(1),false);
  time+=3000;
  assert.equal(await reserve(1),true);
});

test('stop prevents new work',async()=>{
  let count=0;
  await broadcast([1,2,3],async()=>{count++},()=>count>0);
  assert.equal(count,1);
});
