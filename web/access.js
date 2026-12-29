import {BlockList,isIPv4} from 'node:net';
import {randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
const secret=()=>randomBytes(24).toString('base64url');
const hash=value=>createHash('sha256').update(value||'').digest('hex');
export const roles=['STAFF','MANAGER','OWNER'];
const routes=[
 ['/data','/photo','/status','/select','/visible','/draft','/edit','/samples','/save-samples','/quote-contacts','/logout'],
 ['/operations','/control','/export','/preview','/apply','/contact','/activate','/audience','/cancel','/members','/member','/inbox','/reply','/release','/chat-photo','/approve-guest'],
 ['/check-version','/invite','/review','/backup','/restart','/delete-member','/switch','/operators','/account','/device','/events']
];
export function permitted(role,path){
  return routes.some((list,i)=>roles.indexOf(role)>=i&&list.includes(path));
}
export function network(spec){
  const list=new BlockList();
  for(const part of spec.split(',')){
    const [ip,mask='32',extra]=part.trim().split('/');
    if(!isIPv4(ip)||extra!==undefined||!/^\d+$/.test(mask)||+mask<1||+mask>32)
      throw Error('WEB_NETWORKS cần địa chỉ IPv4 hoặc CIDR hợp lệ.');
    list.addSubnet(ip,+mask);
  }
  return addr=>isIPv4(addr)&&list.check(addr);
}
export function deny(status=403){
  throw Object.assign(Error(status===401?'Cần đăng nhập lại.':'Truy cập bị từ chối.'),{status});
}
export async function transaction(pool,fn){
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const result=await fn(c);
    await c.commit();
    return result;
  }catch(e){await c.rollback();throw e}
  finally{c.release()}
}
export function log(c,id,action,detail=''){
  return c.execute('INSERT INTO web_events(actor,action,detail) VALUES(?,?,?)',[id,action,String(detail).slice(0,200)]);
}
function accountId(value){
  const id=Number(value);
  if(!Number.isSafeInteger(id)||id<=0)throw Error('Cần ID Telegram dạng số dương.');
  return id;
}
async function credentials(){
  const password=secret(),salt=secret();
  return {password,encoded:salt+':'+(await derive(password,salt,64)).toString('hex')};
}
export async function account(pool,actor,d){
  const id=accountId(d.id),action=d.action;
  if(actor===id&&action!=='pair')throw Error('Không thể tự thay đổi tài khoản đang sử dụng.');
  const creds=['create','reset','bootstrap'].includes(action)?await credentials():null;
  const pair=['pair','create','bootstrap','reset'].includes(action)?secret():null;
  return transaction(pool,async c=>{
    // Serialize account changes and protect the last owner.
    await c.query('SELECT id FROM bot_route WHERE id=1 FOR UPDATE');
    const [[row]]=await c.execute('SELECT * FROM web_operators WHERE id=? FOR UPDATE',[id]);
    if(action==='bootstrap'){
      if(actor!==null)deny();
      d.role='OWNER';
    }
    if(actor!==null){
      const [[operator]]=await c.execute("SELECT id FROM web_operators WHERE id=? AND role='OWNER' AND active=1 FOR UPDATE",[actor]);
      if(!operator)deny();
    }
    if(action==='create'||action==='bootstrap'){
      if(!roles.includes(d.role)||row)throw Error('ID đã tồn tại hoặc quyền không hợp lệ.');
      await c.execute('INSERT INTO web_operators(id,role,password_hash) VALUES(?,?,?)',[id,d.role,creds.encoded]);
    }else{
      if(!row)throw Error('Không có tài khoản.');
      if(action==='change'){
        if(!roles.includes(d.role)||typeof d.active!=='boolean')deny();
        await c.execute('UPDATE web_operators SET role=?,active=? WHERE id=?',[d.role,d.active,id]);
      }else if(action==='reset'){
        await c.execute('UPDATE web_operators SET password_hash=? WHERE id=?',[creds.encoded,id]);
      }else if(action!=='pair')deny();
      if(action!=='pair'){
        await c.execute('DELETE FROM web_sessions WHERE operator_id=?',[id]);
        await c.execute('UPDATE support_sessions SET operator_id=NULL,live_id=NULL,live_until=NULL WHERE operator_id=?',[id]);
        if(action==='reset'||!d.active)await c.execute('DELETE FROM web_devices WHERE operator_id=?',[id]);
      }
    }
    const [[owner]]=await c.query("SELECT id FROM web_operators WHERE role='OWNER' AND active=1 LIMIT 1");
    if(!owner)throw Error('Cần ít nhất một Super Admin.');
    await c.execute('UPDATE web_operators SET revision=revision+1,pair_hash=?,pair_until=UTC_TIMESTAMP()+INTERVAL 15 MINUTE WHERE id=?',[pair?hash(pair):null,id]);
    await log(c,actor,'account.'+action,[id,d.role,d.active].join(' '));
    return {id,password:creds?.password,pair};
  });
}
function cookie(req,name){
  return req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
}
function setCookie(req,k,v,age){
  return k+'='+v+'; HttpOnly; Path=/; SameSite=Strict; Max-Age='+age+(req.socket.encrypted?'; Secure':'');
}
export function access(pool,mode){
  if(!['NETWORK','DEVICE','BOTH'].includes(mode))throw Error('WEB_ACCESS không hợp lệ');
  const requiresDevice=mode!=='NETWORK';
  const attempts=new Map();
  async function login(req,res,d){
    const ip=req.socket.remoteAddress;
    const time=Date.now();
    for(const [key,v] of attempts)if(v.until<time)attempts.delete(key);
    const bucket=attempts.get(ip)||{count:0,until:time+60000};
    attempts.set(ip,bucket);
    if(++bucket.count>12)throw Object.assign(Error('Thử lại sau một phút.'),{status:429});
    if(d.invite)return submitInvite(pool,res,req,d);
    const id=accountId(d.id);
    const [[user]]=await pool.execute('SELECT * FROM web_operators WHERE id=?',[id]);
    const [salt,expected]=(user?.password_hash||'invalid:'+('0'.repeat(128))).split(':');
    const actual=await derive(String(d.password||'').slice(0,128),salt,64);
    if(!user?.active||!timingSafeEqual(actual,Buffer.from(expected,'hex')))throw Error('Kiểm tra ID và mật khẩu Web Admin. Không dùng PIN Telegram.');
    const token=secret(),device=secret();
    const cookies=[setCookie(req,'nl_session',token,28800)];
    const challenge=await transaction(pool,async c=>{
      const [[current]]=await c.execute('SELECT id FROM web_operators WHERE id=? AND revision=? AND active=1 FOR UPDATE',[id,user.revision]);
      if(!current)deny();
      let deviceId=null;
      if(requiresDevice){
        const [[known]]=await c.execute('SELECT id FROM web_devices WHERE operator_id=? AND secret_hash=? AND expires>UTC_TIMESTAMP() FOR UPDATE',[id,hash(cookie(req,'nl_device'))]);
        if(known)deviceId=known.id;
        else{
          if(!d.pair)return {needsPair:true};
          const [used]=await c.execute('UPDATE web_operators SET pair_hash=NULL WHERE id=? AND pair_hash=? AND pair_until>UTC_TIMESTAMP()',[id,hash(String(d.pair||''))]);
          if(!used.affectedRows)throw Error('Cần mã ghép trình duyệt mới từ Super Admin.');
          const [result]=await c.execute('INSERT INTO web_devices(operator_id,label,secret_hash,expires) VALUES(?,?,?,UTC_TIMESTAMP()+INTERVAL 90 DAY)',[id,String(d.label||'Trình duyệt').slice(0,90),hash(device)]);
          deviceId=result.insertId;
          cookies.push(setCookie(req,'nl_device',device,7776000));
        }
      }
      await c.query('DELETE FROM web_sessions WHERE expires<=UTC_TIMESTAMP()');
      await c.execute('INSERT INTO web_sessions(token_hash,operator_id,device_id,expires) VALUES(?,?,?,UTC_TIMESTAMP()+INTERVAL 8 HOUR)',[hash(token),id,deviceId]);
      await log(c,id,'login',deviceId||'network');
    });
    if(challenge)return challenge;
    attempts.delete(ip);
    res.setHeader('Set-Cookie',cookies);
    return {};
  }
  async function authenticate(req){
    const [[user]]=await pool.execute(`SELECT u.id,u.role,s.device_id FROM web_sessions s
      JOIN web_operators u ON u.id=s.operator_id AND u.active=1
      LEFT JOIN web_devices d ON d.id=s.device_id AND d.operator_id=u.id
      WHERE s.token_hash=? AND s.expires>UTC_TIMESTAMP()
      AND (?=0 OR (d.secret_hash=? AND d.expires>UTC_TIMESTAMP()))`,
      [hash(cookie(req,'nl_session')),Number(requiresDevice),hash(cookie(req,'nl_device'))]);
    if(!user)deny(401);
    return user;
  }
  async function manage(req,res,user,d){
    switch(req.url){
      case '/logout':
        await pool.execute('DELETE FROM web_sessions WHERE token_hash=?',[hash(cookie(req,'nl_session'))]);
        res.setHeader('Set-Cookie',setCookie(req,'nl_session','',0));
        return {};
      case '/invite':case '/review':return invitation(pool,user.id,d,req.url==='/review');
      case '/account':return account(pool,user.id,d);
      case '/device':
        await transaction(pool,async c=>{
          await c.execute('DELETE FROM web_devices WHERE id=?',[accountId(d.id)]);
          await log(c,user.id,'device.revoke',d.id);
        });
        return {};
      case '/operators':return {
        mode,invites:(await pool.query("SELECT id,operator_id,role,label,ip,expires FROM web_invites WHERE expires>UTC_TIMESTAMP() ORDER BY id DESC"))[0],users:(await pool.query('SELECT id,role,active FROM web_operators ORDER BY id'))[0],
        devices:(await pool.query('SELECT id,operator_id,label,expires FROM web_devices WHERE expires>UTC_TIMESTAMP()'))[0]};
      case '/events':return (await pool.query('SELECT actor,action,detail,created_at FROM web_events ORDER BY id DESC LIMIT 80'))[0];
    }
  }
  return {login,authenticate,manage};
}

export async function ensureInvites(db){
  await db.query(`CREATE TABLE IF NOT EXISTS web_invites(
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, operator_id BIGINT UNSIGNED NOT NULL UNIQUE,
    issuer BIGINT UNSIGNED NOT NULL, role ENUM('STAFF','MANAGER') NOT NULL,
    token_hash CHAR(64) UNIQUE, expires DATETIME NOT NULL,
    label VARCHAR(90),ip VARCHAR(45), password_hash VARCHAR(256), device_hash CHAR(64), code CHAR(8)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

async function submitInvite(pool,res,req,d){
  if(typeof d.invite!=='string'||!/^[-\w]{32}$/.test(d.invite)||typeof d.password!=='string'||
    d.password.length<12||d.password.length>128||!String(d.label||'').trim())throw Error('Nhập tên máy và mật khẩu từ 12 đến 128 ký tự.');
  const token=hash(d.invite);
  const [[valid]]=await pool.execute('SELECT id FROM web_invites WHERE token_hash=? AND expires>UTC_TIMESTAMP()',[token]);
  if(!valid)throw Error('Lời mời không hợp lệ hoặc đã dùng.');
  const salt=secret(),encoded=salt+':'+(await derive(d.password,salt,64)).toString('hex');
  const device=secret(),code=randomBytes(4).toString('hex').toUpperCase();
  const [result]=await pool.execute(`UPDATE web_invites SET token_hash=NULL,label=?,ip=?,password_hash=?,device_hash=?,code=?,
    expires=UTC_TIMESTAMP()+INTERVAL 15 MINUTE WHERE token_hash=? AND expires>UTC_TIMESTAMP()`,
    [String(d.label).trim().slice(0,90),req.socket.remoteAddress,encoded,hash(device),code,token]);
  if(!result.affectedRows)throw Error('Lời mời hết hạn.');
  res.setHeader('Set-Cookie',setCookie(req,'nl_device',device,7776000));
  return {code};
}

async function invitation(pool,actor,d,review){
  return transaction(pool,async c=>{
    await c.query('SELECT id FROM bot_route WHERE id=1 FOR UPDATE');
    const [[owner]]=await c.execute("SELECT id FROM web_operators WHERE id=? AND role='OWNER' AND active=1 FOR UPDATE",[actor]);
    if(!owner)deny();
    await c.query('DELETE FROM web_invites WHERE expires<=UTC_TIMESTAMP()');
    const id=accountId(d.id);
    if(!review){
      if(!['STAFF','MANAGER'].includes(d.role))deny();
      const [[existing]]=await c.execute('SELECT id FROM web_operators WHERE id=?',[id]);
      if(existing)throw Error('ID đã có tài khoản.');
      const token=secret();
      await c.execute('DELETE FROM web_invites WHERE operator_id=?',[id]);
      await c.execute('INSERT INTO web_invites(operator_id,issuer,role,token_hash,expires) VALUES(?,?,?,?,UTC_TIMESTAMP()+INTERVAL 24 HOUR)',[id,actor,d.role,hash(token)]);
      await log(c,actor,'invite.create',id);
      return {token};
    }
    const [[row]]=await c.execute('SELECT * FROM web_invites WHERE id=? AND expires>UTC_TIMESTAMP() FOR UPDATE',[id]);
    if(!row)throw Error('Lời mời không còn hiệu lực.');
    if(d.approve===true){
      if(!row.device_hash||!row.password_hash||!row.code||row.code!==d.code)throw Error('Mã đối chiếu không khớp.');
      await c.execute('INSERT INTO web_operators(id,role,password_hash) VALUES(?,?,?)',[row.operator_id,row.role,row.password_hash]);
      await c.execute('INSERT INTO web_devices(operator_id,label,secret_hash,expires) VALUES(?,?,?,UTC_TIMESTAMP()+INTERVAL 90 DAY)',[row.operator_id,row.label,row.device_hash]);
    }
    await c.execute('DELETE FROM web_invites WHERE id=?',[id]);
    await log(c,actor,d.approve===true?'invite.approve':'invite.cancel',row.operator_id);
    return {};
  });
}
