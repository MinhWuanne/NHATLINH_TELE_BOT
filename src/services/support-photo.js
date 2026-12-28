import {decodePhoto} from './campaign-photo.js';

const MAX_DOWNLOAD=5*1024*1024;

// Telegram supplies several sizes of the same photo. Keep just one usable ID.
export function choosePhoto(sizes){
  if(!Array.isArray(sizes))return null;
  const best=sizes.filter(p=>typeof p?.file_id==='string'&&p.file_id.length&&p.file_id.length<=512&&
    (p.file_size??0)<=MAX_DOWNLOAD).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return best?.file_id??null;
}

export function photoIntro(lang){
  return lang==='en'?'💬 Nhật Linh · Live chat. Send text or photos here. Never share passwords. Use /endchat to search again.':
    '💬 Nhật Linh · Chat trực tiếp. Gửi ảnh hoặc nhắn tại đây. Không gửi mật khẩu. Gõ /endchat để tra cứu.';
}

export function prepareReply({body,photo,liveId}){
  const text=String(body??'').trim();
  if(photo==null){
    if(!text||text.length>3500)throw Error('Nhập từ 1 đến 3.500 ký tự hoặc chọn ảnh.');
    return {text};
  }
  const limit=liveId?1024:900;
  if(Array.from(text).length>limit)throw Error('Chú thích ảnh tối đa '+limit+' ký tự.');
  const intro=liveId?'':photoIntro('vi');
  return {text,caption:[intro,text].filter(Boolean).join('\n\n'),bytes:decodePhoto(photo)};
}

export async function saveReference(c,id,fileId){
  await c.execute('INSERT INTO support_photos(message_id,telegram_file_id) VALUES(?,?)',[id,fileId]);
}

// The browser may request a message, never a Telegram file ID or a download URL.
export async function readChatPhoto(pool,telegram,{id,messageId},days){
  if(![id,messageId].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Thiếu mã hội thoại hoặc tin nhắn.');
  const [[row]]=await pool.execute(`SELECT p.telegram_file_id FROM support_photos p
    JOIN support_messages m ON m.id=p.message_id
    JOIN member_accounts a ON a.id=m.account_id AND a.telegram_user_id=m.chat_id
    WHERE m.account_id=? AND m.id=? AND m.created_at>=CURRENT_TIMESTAMP-INTERVAL ? DAY
      AND (SELECT COUNT(*) FROM support_messages newer WHERE newer.account_id=m.account_id
        AND newer.chat_id=m.chat_id AND newer.id>m.id)<100`,[id,messageId,days]);
  if(!row)throw Error('Ảnh không còn trong hội thoại.');
  try{
    const url=await telegram.getFileLink(row.telegram_file_id);
    if(url.origin!=='https://api.telegram.org'||!url.pathname.startsWith('/file/bot'))throw Error();
    const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!res.ok||Number(res.headers.get('content-length'))>MAX_DOWNLOAD){
      await res.body?.cancel();
      throw Error();
    }
    const chunks=[];
    let length=0;
    for await(const chunk of res.body){
      length+=chunk.length;
      if(length>MAX_DOWNLOAD)throw Error();
      chunks.push(chunk);
    }
    const bytes=Buffer.concat(chunks);
    if(bytes.readUInt16BE(0)!==0xffd8||bytes.readUInt16BE(length-2)!==0xffd9)throw Error();
    return bytes;
  }catch{
    // Telegram download links contain the bot token. Never log or return these errors.
    throw Error('Không tải được ảnh từ Telegram. Hãy thử lại sau.');
  }
}
