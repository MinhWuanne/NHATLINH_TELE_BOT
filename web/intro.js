export const channels=['Telegram','WhatsApp','WeChat','Team'];

export function intro(names,lang){
  const english=lang==='en';
  return [
    english?'Nhật Linh Group is pleased to introduce':'Nhật Linh Group trân trọng giới thiệu sản phẩm',
    '',
    names.join('\n'),
    '',
    english?'💕 In stock at special prices':'💕 Sản phẩm sẵn hàng, giá ưu đãi',
    english?'✈️ Nationwide delivery':'✈️ Giao hàng toàn quốc'
  ].join('\n');
}

export function compose(body,contacts,lang){
  const rows=channels.filter(k=>contacts[k]?.trim()).map(k=>k+': '+contacts[k].trim());
  const heading=lang==='en'?'Contact us for a quote:':'Liên hệ nhận báo giá:';
  return body.trim()+(rows.length?'\n\n'+heading+'\n'+rows.join('\n'):'');
}
