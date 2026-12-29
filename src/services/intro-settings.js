export async function ensureIntroSettings(db){
  await db.query(`CREATE TABLE IF NOT EXISTS campaign_english(
    campaign_id BIGINT UNSIGNED PRIMARY KEY,
    message_text TEXT NOT NULL,
    FOREIGN KEY(campaign_id) REFERENCES message_campaigns(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE IF NOT EXISTS web_quote_contacts(
    operator_id BIGINT UNSIGNED PRIMARY KEY,
    channels TEXT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

export function cleanContacts(value){
  const result={};
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Thông tin liên hệ không hợp lệ.');
  for(const key of ['Telegram','WhatsApp','WeChat','Team']){
    const raw=value[key]??'';
    if(typeof raw!=='string'||raw.length>160||/[\r\n]/.test(raw))throw Error('Kiểm tra liên hệ '+key);
    result[key]=raw.trim();
  }
  return result;
}

export async function readContacts(db,id){
  const [[row]]=await db.execute('SELECT channels FROM web_quote_contacts WHERE operator_id=?',[id]);
  return row?JSON.parse(row.channels):{};
}

export async function saveContacts(db,id,value){
  await db.execute(`INSERT INTO web_quote_contacts(operator_id,channels) VALUES(?,?)
    ON DUPLICATE KEY UPDATE channels=VALUES(channels)`,[id,JSON.stringify(cleanContacts(value))]);
}
