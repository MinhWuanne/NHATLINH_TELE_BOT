// Shared by the customer bot, Web Admin and Telegram Admin. No browser/DB dependencies.
const stopWords=new Set([
  'tim','kiem','o','san','pham','cho','toi','minh','giup','can','muon','hay','loai','hang',
  'please','find','looking','for','the'
]);

function fold(value){
  return String(value??'').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
}
const compact=value=>fold(value).replace(/(\d)\.(?=\d)/g,'$1_').replace(/[^a-z0-9_]/g,'');
export function tokenizeSearchQuery(value){
  return fold(value).split(/[^a-z0-9]+/).filter(token=>token&&!stopWords.has(token));
}

// Normalize both the query and the stored name. A catalogue can itself contain "Win Svr Dat".
const aliases=new Map([
  ['win','windows'],['window','windows'],['winserv','windows server'],['wsvr','windows server'],
  ['svr','server'],['srv','server'],['sv','server'],['sever','server'],
  ['std','standard'],['dat','datacenter'],['dc','datacenter'],
  ['pro','professional'],['ent','enterprise'],['lic','license'],['licence','license'],
  ['mem','ram'],['memory','ram'],['processor','cpu'],['psu','power supply']
]);
function canonical(value){
  return fold(value)
    .replaceAll('_',' ')
    .replace(/(\d)\.(?=\d)/g,'$1_')
    .replace(/[^a-z0-9_]+/g,' ')
    .replace(/\bms +(?=win|office\b|sql\b|365\b)/g,'microsoft ')
    .replace(/\bpower +edge\b/g,'poweredge')
    .replace(/\b(win(?:dows?)?|windos|windwos|windws|wndows) *(server|sever|servr|sver|svr|srv|sv|serv|srvr|servre|srever|serer|srver)(?=\b|\d|std|dat|dc)/g,'windows server ')
    .replace(/\b(win(?:dows?)?|server|svr|srv|standard|datacenter|dat|std|dc|ssd|hdd|ram)(?=\d)/g,'$1 ')
    .replace(/\b(\d{4})(?=std|dat|dc|standard)/g,'$1 ')
    .replace(/\bddr +(\d)\b/g,'ddr$1')
    .replace(/\bdata +cent(?:er|re)\b/g,'datacenter')
    .replace(/\bmay +chu\b/g,'server')
    .replace(/\bbo +nho\b/g,'ram')
    .replace(/\bo +cung +the +ran\b|\bsolid +state +drive\b/g,'ssd')
    .replace(/\bo +cung +(?=ssd\b|hdd\b)/g,'')
    .replace(/\bhard +(?:disk|drive)(?: +drive)?\b/g,'hdd')
    .replace(/\bbo +vi +xu +ly\b/g,'cpu')
    .replace(/\b(\d+(?:_\d+)?) *(tb|gb|mb|mhz|ghz|t|g)\b/g,(_,n,u)=>n+(u==='t'?'tb':u==='g'?'gb':u))
    .replace(/\b[a-z]+\b/g,t=>aliases.get(t)??t)
    .replace(/\s+/g,' ').trim();
}

// Bounded edit distance, including a swapped adjacent pair. Never correct digits or short codes.
const technical=new Set(['sata','scsi','sas','ssd','hdd','nvme','pcie','raid','ddr','sfp','wifi','ram','cpu']);
function typoCost(a,b){
  const max=a.length>=8?2:1;
  if(Math.abs(a.length-b.length)>max||Math.min(a.length,b.length)<4||
      a.length>32||technical.has(a)||technical.has(b)||!/^[a-z]+$/.test(a)||!/^[a-z]+$/.test(b))return 0;
  let older,prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const row=[i];
    let best=i;
    for(let j=1;j<=b.length;j++){
      row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])row[j]=Math.min(row[j],older[j-2]+1);
      best=Math.min(best,row[j]);
    }
    if(best>max)return 0;
    older=prev;prev=row;
  }
  return prev[b.length]<=max?prev[b.length]:0;
}

function indexProduct(product,admin){
  const codes=[product.sku,product.model,...(admin?[product.misa_id]:[]),
    ...String(product.identifiers??'').split(/\s+/)].map(compact).filter(Boolean);
  const labels=[product.name,product.brand_name,admin&&product.vat_name].filter(Boolean).map(canonical);
  const ids=[product.sku,product.model,product.identifiers,admin&&product.misa_id].filter(Boolean).map(canonical);
  const main=[...labels,...ids];
  const extra=[product.category_name,product.searchable_specs,product.short_description,product.search_text]
    .filter(Boolean).map(canonical);
  const strong=new Set(main.join(' ').split(' '));
  const secondary=extra.join(' ').split(' ');
  const words=new Set([...strong,...secondary]);
  const spellings=new Set([...labels.join(' ').split(' '),...secondary]);
  // A PC running Windows 11 may be filed under "Máy tính & Máy chủ".
  // Never assemble the software name from two unrelated parts of a record.
  const windowsServer=[...main,...extra].some(field=>/\bwindows server\b/.test(field));
  const joined=main.map(v=>v.replaceAll(' ',''));
  return {product,codes,main,joined,strong,words,spellings,windowsServer,name:fold(product.name).trim()};
}

function compile(raw,admin){
  const text=String(raw).trim();
  const explicit=admin&&/^#\d+$/.test(text);
  const id=admin&&/^#?\d+$/.test(text)?Number(text.replace('#','')):null;
  const tokens=[...new Set(canonical(text).split(' ').filter(t=>t&&!stopWords.has(t)))];
  const hasTerm=term=>tokens.some(t=>t===term||typoCost(t,term)>0);
  const windowsServer=hasTerm('windows')&&hasTerm('server');
  return {text:fold(text),code:compact(text),phrase:tokens.join(' '),tokens,id,explicit,windowsServer};
}

function score(doc,q){
  if(q.id!==null&&Number(doc.product.id)===q.id)return 5000;
  if(q.explicit)return 0;
  if(q.code&&doc.codes.includes(q.code))return 4000;
  if(!q.tokens.length||(q.windowsServer&&!doc.windowsServer))return 0;
  if(doc.name===q.text)return 3500;
  if(doc.main.includes(q.phrase))return 3200;
  const collapsed=q.tokens.join('');
  if(collapsed.length>=3&&doc.joined.includes(collapsed))return 3000;
  let quality=0,approximate=false;
  for(const token of q.tokens){
    if(doc.strong.has(token)){quality+=100;continue}
    if(doc.words.has(token)){quality+=76;continue}
    let best=0;
    const numeric=/\d/.test(token);
    const numberOnly=/^\d+(?:_\d+)?$/.test(token);
    for(const word of doc.words){
      if(token.length>=3&&word.startsWith(token)&&(!numeric||
        (numberOnly&&/^[a-z]+$/.test(word.slice(token.length))))){
        best=70;break;
      }
      if(!numeric&&token.length>=4&&doc.spellings.has(word)){
        const distance=typoCost(token,word);
        if(distance)best=Math.max(best,(doc.strong.has(word)?60:50)-10*distance);
      }
    }
    if(!best){
      // Handle a joined product name and punctuation-free fragments of manufacturer codes.
      if(!numeric&&token.length>=5&&doc.joined.some(v=>v.includes(token)))best=67;
      else if(numeric&&token.length>=4&&/[a-z]/.test(token)&&!/^(\d+_)?\d+(gb|tb|mb|ghz|mhz)$/.test(token)
        &&doc.codes.some(v=>{
          const position=v.indexOf(token);
          return position>=0&&!/\d/.test(v.charAt(position+token.length));
        }))best=65;
      else return 0;
    }
    if(best<60)approximate=true;
    quality+=best;
  }
  const phrase=doc.main.some(v=>v.includes(q.phrase))?50:0;
  return (approximate?100:1000)+quality/q.tokens.length+phrase;
}

export function buildProductSearch(products,{admin=false}={}){
  const docs=products.map(p=>indexProduct(p,admin));
  return input=>{
    const raw=Array.isArray(input)?input:String(input??'').split(',');
    const queries=raw.map(s=>String(s).trim()).filter(Boolean).slice(0,10).map(s=>compile(s,admin));
    if(!queries.length)return admin&&!String(input??'').trim()?products:[];
    const matches=[];
    for(const doc of docs){
      let relevance=0;
      for(const query of queries)relevance=Math.max(relevance,score(doc,query));
      if(relevance)matches.push({...doc.product,relevance,approximate:relevance<1000});
    }
    return matches.sort((a,b)=>b.relevance-a.relevance||a.name.localeCompare(b.name,'vi')||a.id-b.id);
  };
}
