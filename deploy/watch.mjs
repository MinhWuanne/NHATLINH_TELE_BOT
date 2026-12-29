import {spawn} from 'node:child_process';
import {appendFileSync,statSync,renameSync} from 'node:fs';
let stop=false,child;
function write(code){
  try{
    if((statSync('office.log',{throwIfNoEntry:false})?.size||0)>1024*1024)renameSync('office.log','office-old.log');
    appendFileSync('office.log',new Date().toISOString()+' web '+code+'\n');
  }catch{}
}
function run(){
  if(stop)return;
  write('starting');
  child=spawn(process.execPath,['web/server.js'],{env:{...process.env,NL_SCHEDULED:'1'},windowsHide:true,stdio:'ignore'});
  child.on('error',error=>write(error.code));
  child.once('close',code=>{
    write('exit '+code);
    if(!stop)setTimeout(run,30000);
  });
}
for(const event of ['SIGTERM','SIGINT'])process.once(event,()=>{stop=true;child?.kill()});
run();
