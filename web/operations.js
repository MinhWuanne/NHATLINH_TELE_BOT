import {officeAddresses} from './office.js';
import os from 'node:os';
import {statfs,readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const release=readFile('RELEASE','utf8').catch(async()=> (await exec('git',['rev-parse','--short','HEAD'],{windowsHide:true})).stdout)
  .then(v=>/^[0-9a-f]{7,40}$/i.test(v.trim())?v.trim().slice(0,8):null).catch(()=>null);
export async function checkVersion(){
  try{
    const run=async args=>(await exec('git',args,{windowsHide:true,timeout:15000,
      env:{...process.env,GIT_TERMINAL_PROMPT:'0'}})).stdout.trim();
    const branch=await run(['branch','--show-current']);
    if(!/^[a-zA-Z0-9._/-]+$/.test(branch))throw Error();
    const ref='refs/heads/'+branch;
    const remote=(await run(['ls-remote','--exit-code','origin',ref])).split(/\s/)[0];
    if(!/^[a-f0-9]{40}$/.test(remote))throw Error();
    return {current:remote===await run(['rev-parse','HEAD']),revision:remote.slice(0,8)};
  }catch{throw Error('Không đọc được GitHub. Kiểm tra kết nối hoặc so sánh phiên bản gói ZIP thủ công.')}
}
function cpu(){
  const times=os.cpus().map(c=>c.times);
  return {total:times.reduce((n,t)=>n+Object.values(t).reduce((a,b)=>a+b,0),0),idle:times.reduce((n,t)=>n+t.idle,0)};
}
let prev=cpu(),usage=null;
setInterval(()=>{
  const next=cpu();
  if(next.total>prev.total)usage=Math.round(100*(1-(next.idle-prev.idle)/(next.total-prev.total)));
  prev=next;
},3000).unref();

export async function metrics({demo,pool,backup,origin,net,bots,owner=false}){
  const fs=await statfs('.').catch(()=>null);
  const start=performance.now();
  if(!demo)await pool.query('SELECT 1');
  return {db:demo?null:Math.ceil(performance.now()-start),time:Date.now(),app:process.uptime(),uptime:os.uptime(),
    release:await release,cpu:usage,ram:[os.totalmem()-os.freemem(),os.totalmem()],
    disk:fs?[(fs.blocks-fs.bavail)*fs.bsize,fs.blocks*fs.bsize]:null,
    origin,net,backup:backup.status(owner),interfaces:owner?officeAddresses(os.networkInterfaces()):[],poll:bots.activity?.()||{},scheduled:process.env.NL_SCHEDULED==='1'};
}
