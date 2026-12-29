import {isIPv4,BlockList} from 'node:net';
import {network} from './access.js';

// Only one directly attached private IPv4 subnet. Never trust proxy headers.
export function officePolicy(address,spec,mode,interfaces){
  if(mode!=='BOTH')throw Error('Web nội bộ cần WEB_ACCESS=BOTH.');
  const allowed=network(spec);
  if(address==='127.0.0.1')return ip=>ip===address&&allowed(ip);
  const [base,mask,extra]=spec.split('/');
  if(!isIPv4(address)||!isIPv4(base)||extra!==undefined||!/^\d+$/.test(mask)||+mask>30||
    !allowed(address))throw Error('Cần một dải mạng LAN chứa WEB_BIND.');
  const privateNet=new BlockList();
  privateNet.addSubnet('10.0.0.0',8);
  privateNet.addSubnet('172.16.0.0',12);
  privateNet.addSubnet('192.168.0.0',16);
  const nic=Object.values(interfaces).flat().find(x=>!x.internal&&x.address===address&&x.cidr?.endsWith('/'+Number(mask)));
  if(!nic||!privateNet.check(address)||Number(mask)<(address.startsWith('10.')?8:address.startsWith('172.')?12:16))
    throw Error('WEB_BIND và WEB_NETWORKS phải trùng IPv4 và subnet trên card mạng công ty.');
  return ip=>isIPv4(ip)&&privateNet.check(ip)&&allowed(ip);
}

export function officeAddresses(interfaces){
  const rows=[];
  for(const [name,addresses] of Object.entries(interfaces)){
    for(const nic of addresses){
      if(nic.internal||!isIPv4(nic.address)||nic.address.startsWith('127.')||!nic.cidr||!isIPv4(nic.netmask))continue;
      const mask=nic.netmask.split('.');
      const base=nic.address.split('.').map((byte,i)=>Number(byte)&Number(mask[i])).join('.');
      const subnet=base+'/'+nic.cidr.split('/')[1];
      try{officePolicy(nic.address,subnet,'BOTH',interfaces)}
      catch{continue}
      rows.push({name,address:nic.address,subnet});
    }
  }
  return rows;
}

export function officeEndpoint(ip,port,hostname=''){
  const local=ip==='127.0.0.1';
  const name=hostname.trim().toLowerCase();
  if(name&&(local||name.length>253||!name.includes('.')||!/[a-z]$/.test(name)||
    name.split('.').some(label=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))))
    throw Error('Invalid WEB_HOSTNAME for LAN HTTPS');
  const url=new URL((local?'http':'https')+'://'+(name||ip)+':'+port);
  return {host:url.host,origin:url.origin,name};
}
