import {pool} from '../db/pool.js';
import {approveMemberAccessRequest,resetMemberPassword} from './member-auth.service.js';
import {languageOf} from './client-language.js';
import {guestId} from './guest-inbox.js';

// The Telegram client must be verified before creating an account. Delivery happens
// after commit. Never return, log, queue or store a plaintext password in the inbox.
export async function approveGuest(telegram,actor,{id,confirmId,retry}){
  if(!guestId(id)||String(-id)!==String(confirmId))throw Error('Hãy xác nhận đúng Telegram ID.');
  const chat=String(-id);
  const en=(await languageOf(pool,chat))==='en';
  let credentials;
  if(retry===true){
    const [[a]]=await pool.execute('SELECT username FROM member_accounts WHERE telegram_user_id=? AND is_active=1',[chat]);
    if(!a)throw Error('Tài khoản không còn khả dụng.');
    credentials={username:a.username,...await resetMemberPassword(a.username,actor,chat)};
  }else credentials=await approveMemberAccessRequest({telegramId:chat,createdBy:actor,web:true});
  const {username,password}=credentials;
  let delivered=false;
  try{
    await telegram.sendMessage(chat,[
      en?'Access approved':'Nhật Linh đã cấp tài khoản cho bạn','',
      (en?'Username: ':'Tài khoản: ')+username,
      (en?'Password: ':'Mật khẩu: ')+password,'',
      en?'Tap Sign in to browse products. Never share your password.':'Bấm Đăng nhập để tra cứu sản phẩm. Không chia sẻ mật khẩu.'
    ].join('\n'),{protect_content:true,reply_markup:{inline_keyboard:[
      [{text:en?'Copy username':'Sao chép tài khoản',copy_text:{text:username}}],
      [{text:en?'Copy password':'Sao chép mật khẩu',copy_text:{text:password}}],
      [{text:en?'Sign in':'Đăng nhập',callback_data:'client:login'}]
    ]}});
    delivered=true;
  }catch{
    // Telegram errors can include the entire outgoing payload. Do not propagate them.
  }
  await pool.execute("UPDATE guest_sessions SET delivery_state=?,delivery_at=CURRENT_TIMESTAMP WHERE chat_id=? AND delivery_state='SENDING'",[delivered?'SENT':'FAILED',chat]);
  return {username,delivered};
}
