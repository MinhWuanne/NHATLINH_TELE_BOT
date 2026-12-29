import {readFileSync} from 'node:fs';
import {X509Certificate,createPrivateKey} from 'node:crypto';
import {isIP} from 'node:net';
import {createSecureContext} from 'node:tls';

export function readIdentity({WEB_CERT,WEB_KEY,WEB_HOSTNAME,WEB_BIND},now=Date.now()){
  const cert=readFileSync(WEB_CERT),key=readFileSync(WEB_KEY);
  const leaf=new X509Certificate(cert);
  const name=WEB_HOSTNAME?.trim()||WEB_BIND;
  if(!(isIP(name)?leaf.checkIP(name):leaf.checkHost(name,{subject:'never'}))||
      !(Date.parse(leaf.validFrom)<=now&&now<Date.parse(leaf.validTo))||
      !leaf.checkPrivateKey(createPrivateKey(key)))throw Error('Invalid LAN TLS certificate, key or date');
  createSecureContext({cert,key});
  return {cert,key};
}

// During renewal the two files may be replaced separately. Keep the last valid pair.
export function monitorIdentity(server,current,load,onError){
  let failed=false;
  return ()=>{
    try{
      const next=load();
      if(!current.cert.equals(next.cert)||!current.key.equals(next.key)){
        server.setSecureContext(next);
        current=next;
      }
      failed=false;
    }catch{
      if(!failed)onError();
      failed=true;
    }
  };
}
