import jpeg from 'jpeg-js';

export const MAX_BYTES=1024*1024;
export function parsePhoto(value,caption){
  if(value===undefined||value===null)return null;
  if(typeof caption!=='string'||!caption.trim()||Array.from(caption).length>1024){
    throw Error('Ảnh cần chú thích từ 1 đến 1.024 ký tự.');
  }
  if(typeof value!=='string'||value.length>4*Math.ceil(MAX_BYTES/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(value)){
    throw Error('Ảnh không hợp lệ hoặc vượt 1 MB sau khi nén.');
  }
  const bytes=Buffer.from(value,'base64');
  if(bytes.length>MAX_BYTES||bytes.length<32||bytes.toString('base64')!==value||
     bytes.readUInt16BE(0)!==0xffd8||bytes.readUInt16BE(bytes.length-2)!==0xffd9){
    throw Error('Dữ liệu JPEG không hợp lệ.');
  }
  let image;
  try{
    image=jpeg.decode(bytes,{maxResolutionInMP:3,maxMemoryUsageInMB:96,tolerantDecoding:false});
  }catch{
    throw Error('Không thể đọc ảnh. Hãy chọn một ảnh khác.');
  }
  const {width,height}=image;
  if(!width||!height||Math.max(width,height)>1600||Math.max(width,height)>20*Math.min(width,height)){
    throw Error('Ảnh quá lớn hoặc quá dài. Hãy cắt ảnh trước khi dùng.');
  }
  return bytes;
}

export async function sendCampaign(telegram,chat,campaign){
  const options=campaign.parse_mode?{parse_mode:campaign.parse_mode}:{};
  if(!campaign.jpeg){
    return telegram.sendMessage(chat,campaign.message_text,{...options,disable_web_page_preview:true});
  }
  const upload={source:campaign.jpeg,filename:'nhat-linh.jpg'};
  const send=photo=>telegram.sendPhoto(chat,photo,{...options,caption:campaign.message_text});
  if(campaign.telegram_file_id){
    try{return await send(campaign.telegram_file_id)}
    catch(error){
      // Retry only after Telegram explicitly rejected the cached identifier.
      if(error.response?.error_code!==400||!/wrong (remote )?file identifier|file reference expired|file_reference_expired/i.test(error.response.description||''))throw error;
      campaign.telegram_file_id=null;
    }
  }
  return send(upload);
}
