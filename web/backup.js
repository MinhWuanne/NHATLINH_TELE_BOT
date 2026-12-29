import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createWriteStream,createReadStream} from 'node:fs';
import {mkdir,rename,rm,readdir,stat} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {createGzip,createGunzip} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import {log} from './access.js';

export function mysqlTool(db,dump,target=db.database){
  if(!['localhost','127.0.0.1','::1'].includes(db.host)||!/^\w+$/.test(target))throw Error('Chỉ hỗ trợ MySQL cục bộ và tên CSDL đơn giản.');
  const exe=dump?process.env.MYSQL_DUMP||'mysqldump':process.env.MYSQL_CLIENT||'mysql';
  const maria=dump&&/mariadb/i.test(execFileSync(exe,['--version'],{encoding:'utf8',windowsHide:true,timeout:5000}));
  const args=['--no-defaults','--protocol=TCP','--host='+db.host,'--port='+db.port,'--user='+db.user,'--default-character-set=utf8mb4',
    ...(dump?['--single-transaction','--quick','--no-tablespaces','--hex-blob',...(maria?[]:['--set-gtid-purged=OFF']),'--skip-add-locks']:['--binary-mode']),target];
  return spawn(exe,args,{windowsHide:true,stdio:[dump?'ignore':'pipe',dump?'pipe':'ignore','ignore'],
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot||'',MYSQL_PWD:db.password||''}});
}
export async function transfer(child,streams){
  try{
    const [[code]]=await Promise.all([once(child,'close'),pipeline(...streams)]);
    if(code!==0)throw Error('Công cụ MySQL không hoàn tất.');
  }catch(e){child.kill();throw e}
}
export async function restoreStream(db,target,file){
  const child=mysqlTool(db,false,target);
  await transfer(child,[createReadStream(file),createGunzip(),child.stdin]);
}

export function dayVN(time=Date.now()){
  return new Date(time+7*3600000).toISOString().slice(0,10);
}
export function backups(db,pool){
  const root=process.env.NL_BACKUP_DIR;
  const dir=root&&isAbsolute(root)&&db&&/^\w+$/.test(db.database)?join(root,db.database):null;
  let busy=false,last=null,error='',retry=0;
  const list=async()=> (await readdir(dir)).filter(n=>/^nl-\d{13}-[\da-f-]{36}\.sql\.gz$/.test(n)).sort().reverse();
  async function inspect(){
    const files=await list();
    if(files.length){
      const file=files[0];
      last={time:Number(file.slice(3,16)),size:(await stat(join(dir,file))).size};
    }else last=null;
    return files;
  }
  async function run(actor=null){
    if(!dir||busy)throw Error('Chưa cấu hình thư mục hoặc đang sao lưu.');
    busy=true;error='';
    const final=join(dir,'nl-'+Date.now()+'-'+randomUUID()+'.sql.gz');
    const temp=final+'.part';
    try{
      await mkdir(dir,{recursive:true,mode:0o700});
      const child=mysqlTool(db,true);
      await transfer(child,[child.stdout,createGzip(),createWriteStream(temp,{flags:'wx',mode:0o600})]);
      if((await stat(temp)).size<80)throw Error('Bản sao trống.');
      await rename(temp,final);
      const files=await inspect();
      await log(pool,actor,'backup.ok',last.size);
      for(const file of files.slice(14))await rm(join(dir,file));
      return last;
    }catch(e){
      await rm(temp,{force:true}).catch(()=>{});
      error='Kiểm tra ổ lưu, quyền ghi và mysqldump'+(e.code?' ('+e.code+')':'')+'.';
      await log(pool,actor,'backup.error',error).catch(()=>{});
      throw Error(error);
    }finally{busy=false}
  }
  async function tick(){
    if(!dir||busy||Date.now()<retry)return;
    try{
      await mkdir(dir,{recursive:true,mode:0o700});
      await inspect();
      const now=Date.now(),due=Date.parse(dayVN(now)+'T02:00:00+07:00');
      if(busy)return;
      if(!last||last.time<(now>=due?due:due-86400000))await run();
    }catch{error||='Không đọc được thư mục sao lưu.';retry=Date.now()+1800000}
  }
  return {run,status:()=>({enabled:!!dir,busy,last,error}),start(){
    if(!dir)return;
    tick();setInterval(tick,60000).unref();
  }};
}
