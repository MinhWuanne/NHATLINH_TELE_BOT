import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {lookup} from 'node:dns/promises';
import {networkInterfaces} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes,scryptSync} from 'node:crypto';
import {parse} from 'dotenv';
import {officeEndpoint,officePolicy} from '../web/office.js';
import {readIdentity} from '../web/identity.js';

function update(source,values){
  let out=source;
  for(const [name,value] of Object.entries(values)){
    if(/[\r\n"]/.test(value))throw Error('Invalid path');
    const re=new RegExp('^[ \\t]*(?:export[ \\t]+)?'+name+'[ \\t]*=.*$','gm');
    const fields=out.match(re)||[];
    if(fields.length>1)throw Error('Duplicate field '+name);
    const line=name+'="'+value.replaceAll('\\','/')+'"';
    out=fields.length?out.replace(re,()=>line):out.trimEnd()+'\n'+line+'\n';
  }
  const temp='.env.office-'+randomBytes(6).toString('hex');
  writeFileSync(temp,out,{flag:'wx',mode:0o600});
  renameSync(temp,'.env');
}
async function main(){
  const [action,chain,key]=process.argv.slice(2);
  const raw=readFileSync('.env','utf8');
  const env=parse(raw);
  if(action==='pin'){
    const pin=process.env.NL_SETUP_PIN;
    if(!/^\d{6,12}$/.test(pin||''))throw Error('Use 6 to 12 digits');
    const salt=randomBytes(16).toString('hex');
    update(raw,{ADMIN_PIN_SALT:salt,ADMIN_PIN_HASH:scryptSync(pin,salt,64).toString('hex')});
    return;
  }
  const {WEB_BIND:ip,WEB_NETWORKS:net,WEB_ACCESS:mode,WEB_HOSTNAME:domain}=env;
  if(!ip||ip==='127.0.0.1'||!net||!domain||!officePolicy(ip,net,mode,networkInterfaces())(ip))
    throw Error('Check WEB_BIND, WEB_NETWORKS and WEB_ACCESS');
  const {name}=officeEndpoint(ip,Number(env.WEB_PORT),domain);
  const addresses=await lookup(name,{all:true});
  if(!addresses.length||addresses.some(x=>x.address!==ip))throw Error('DNS must point only to WEB_BIND');
  if(action==='network'){console.log(name);return}
  if(!chain||!key||!existsSync(chain)||!existsSync(key))throw Error('Missing certificate or key');
  readIdentity({...env,WEB_CERT:chain,WEB_KEY:key});
  if(action==='certificate')update(raw,{WEB_CERT:resolve(chain),WEB_KEY:resolve(key)});
  else if(action!=='renew'||resolve(env.WEB_CERT)!==resolve(chain)||resolve(env.WEB_KEY)!==resolve(key))
    throw Error('Changed certificate paths. Check .env');
}
main().catch(e=>{console.error('Office setup failed:',e.code||e.message);process.exitCode=1});
