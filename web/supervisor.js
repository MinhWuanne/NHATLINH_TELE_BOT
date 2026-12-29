import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export function supervisor({demo=false,entry=new URL('../src/index.js',import.meta.url),retryMs=15000}={}){
  let child,desired=false,status='STOPPED',timer,killTimer;
  let activity={};
  function start(lease){
    desired=true;
    if(child||timer)return;
    if(demo){status='RUNNING';return}
    status='STARTING';
    const proc=fork(fileURLToPath(entry),[],{env:{...process.env,BOT_LEASE:lease||''},stdio:['ignore','inherit','inherit','ipc']});
    activity={};child=proc;
    proc.on('message',msg=>{
      if(child===proc&&['client','admin'].includes(msg?.poll))activity[msg.poll]=Date.now();
      if(msg==='ready'&&desired&&child===proc)status='RUNNING';
    });
    proc.on('error',e=>console.error('Bot process error',e.code));
    proc.once('close',()=>{
      clearTimeout(killTimer);
      child=null;activity={};
      status=desired?'RETRY':'STOPPED';
      if(desired)timer=setTimeout(()=>{timer=null;start(lease)},retryMs);
    });
  }
  function stop(){
    desired=false;clearTimeout(timer);timer=null;
    if(!child){status='STOPPED';return}
    if(status==='STOPPING')return;
    status='STOPPING';
    if(child.connected)child.send('stop',()=>{});
    killTimer=setTimeout(()=>child?.kill('SIGKILL'),20000);
  }
  return {start,stop,activity:()=>({...activity}),state:()=>({desired,status})};
}
