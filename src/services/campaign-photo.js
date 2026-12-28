import jpeg from 'jpeg-js';

export const MAX_BYTES=1024*1024;
export function parsePhoto(value,caption){
  if(value===undefined||value===null)return null;
  if(typeof caption!=='string'||!caption.trim()||Array.from(caption).length>1024){
    throw Error('Ảnh cần chú thích từ 1 đến 1.024 ký tự.');
  }
  return decodePhoto(value);
}

export function decodePhoto(value){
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

export function parseAlbum({photo,photos,message}){
  const album=photos===undefined?(photo==null?[]:[photo]):photos;
  if(!Array.isArray(album)||album.length>10||album.some(item=>typeof item!=='string'))
    throw Error('Mỗi thông báo được đính kèm tối đa 10 ảnh.');
  return album.map(item=>{
    const bytes=parsePhoto(item,message);
    if(album.length>1&&bytes.length>512*1024)throw Error('Mỗi ảnh trong album cần nén dưới 512 KB.');
    return bytes;
  });
}

export async function sendCampaign(telegram,chat,campaign){
  const options=campaign.parse_mode?{parse_mode:campaign.parse_mode}:{};
  const photos=campaign.photos??(campaign.jpeg?[campaign]:[]);
  if(!photos.length)return telegram.sendMessage(chat,campaign.message_text,{...options,disable_web_page_preview:true});
  const caption={...options,caption:campaign.message_text};
  function send(){
    const media=photos.map((photo,i)=>photo.telegram_file_id||{source:photo.jpeg,filename:'nhat-linh-'+(i+1)+'.jpg'});
    if(media.length===1)return telegram.sendPhoto(chat,media[0],caption);
    return telegram.sendMediaGroup(chat,media.map((item,i)=>({
      type:'photo',media:item,...(i===0?caption:{})
    })));
  }
  try{return await send()}
  catch(error){
    // Never retry an ambiguous outcome for the whole album.
    if(!photos.some(p=>p.telegram_file_id)||error.response?.error_code!==400||
      !/wrong (remote )?file identifier|file reference expired|file_reference_expired/i.test(error.response.description||''))throw error;
    for(const photo of photos)photo.telegram_file_id=null;
    return send();
  }
}
