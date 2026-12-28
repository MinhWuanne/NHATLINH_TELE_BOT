export async function languageOf(db,telegramId){
  const [[row]]=await db.execute('SELECT lang FROM client_languages WHERE telegram_id=?',[telegramId]);
  return row?.lang==='en'?'en':'vi';
}

export async function setLanguage(db,telegramId,lang){
  if(!['vi','en'].includes(lang))throw Error('Invalid language');
  await db.execute('INSERT INTO client_languages(telegram_id,lang) VALUES(?,?) ON DUPLICATE KEY UPDATE lang=VALUES(lang)',[telegramId,lang]);
}

export const tr=(ctx,vi,en)=>ctx.state.lang==='en'?en:vi;
export const switchLabel=ctx=>tr(ctx,'🌐 English','🌐 Tiếng Việt');
export const switchData=ctx=>'client:lang:'+tr(ctx,'en','vi');
