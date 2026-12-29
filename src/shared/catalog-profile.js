// Derived only from customer-facing catalogue fields. No writes or source-row joins.
export const families = {
  ssd:['SSD','SSD'], hdd:['HDD','HDD'], ram:['RAM','RAM'], cpu:['CPU','CPU'],
  gpu:['Card đồ họa','Graphics'], server:['Máy chủ','Servers'],
  pc:['Máy tính','Computers'], soft:['Phần mềm','Software'],
  nic:['Card mạng','Network cards'], hba:['HBA / RAID','HBA / RAID'],
  net:['Thiết bị mạng','Networking'], power:['Nguồn & UPS','Power & UPS'],
  parts:['Phụ kiện','Components'], office:['Ngoại vi','Peripherals'],
  drive:['Ổ lưu trữ','Other drives'], other:['Sản phẩm khác','Other items']
};
const fold=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/gi,'d').toLowerCase().replace(/[_\s]+/g,' ').trim();
const byCategory={
  'Ổ cứng SSD':'ssd','Ổ cứng HDD':'hdd','RAM (Bộ nhớ trong)':'ram','CPU (Bộ vi xử lý)':'cpu',
  'Card đồ họa (GPU)':'gpu','Máy chủ':'server','Laptop':'pc','PC để bàn':'pc','Máy trạm':'pc',
  'Card mạng (NIC)':'nic','Card HBA / RAID':'hba','Switch':'net','Tường lửa':'net',
  'Module quang':'net','Thiết bị WiFi':'net','Bộ nguồn (PSU)':'power','UPS':'power',
  'Tản nhiệt & Quạt':'parts','Mainboard':'parts','Phụ kiện máy chủ':'parts',
  'Màn hình':'office','Máy quét mã vạch':'office','Máy in':'office'
};
const software=/\b(windows?|win|sql|office|acrobat|coreldraw|adobe|autodesk|photoshop|creative cloud|inventor|revit|3ds max|autocad|sketchup|phan mem)\b/;
function classify(n,category){
  const known=Object.hasOwn(byCategory,category)?byCategory[category]:null;
  if(/\b(hba|megaraid|raid card|card raid|fibre channel)\b/.test(n)&&!/^may (chu|tinh|tram)/.test(n))return 'hba';
  // A Xeon may list DDR support and a UPS may have an LCD display.
  if(/^(?:\S+ )?may chu |^server (?:dell|hp|lenovo|ibm)/.test(n))return 'server';
  if(/^(may tinh (?:de ban|tram|xach tay)|laptop|may tram|pc )/.test(n))return 'pc';
  if(/^bo luu dien|^ups\b/.test(n))return 'power';
  if(/^(?:bo |chip )?vi xu ly|^intel xeon/.test(n))return 'cpu';
  if(/^(?:card|cac) (?:man hinh|do hoa)/.test(n))return 'gpu';
  if(/^card mang/.test(n))return 'nic';
  if(/\b(ssd|nvme)\b/.test(n)&&/\bhdd\b/.test(n)&&!/tray caddy/.test(n))return 'drive';
  if(known)return known;
  if(software.test(fold(category)))return 'soft';
  if(/tan nhiet|heatsink|cooling|\bfan\b|system high perfo|sas\/sata tray|gia do|ga do|caddy tray|tray caddy|khay |^cap |^cable|mainboard|bo ma[cn]h chu|bo dieu khien ket noi|mo rong|extender card|tpm 2|^o dvd|^bo ray|bracket/.test(n))return 'parts';
  if(/bo nguon|^nguon|power supply|\bups\b|luu dien/.test(n))return 'power';
  if(/card mang|ethernet|broadcom.*(?:adapter|sfp)|network adapter/.test(n)&&!/^may /.test(n))return 'nic';
  if(/chuyen mach|tuong lua|module quang|chuyen doi quang|thu phat vo tuyen|\bswitch\b/.test(n))return 'net';
  if(/^dell poweredge|^hpe proliant/.test(n))return 'server';
  if(/^(hp (?:240|340s)|dell (?:vostro|latitude|precision))/.test(n))return 'pc';
  if(/^(?:\S+ )?(man hinh|may quet|may in)/.test(n))return 'office';
  if(software.test(n))return 'soft';
  if(/\b(gpu|nvidia|tesla|quadro|gddr\d|rtx\d*)\b|(?:card|cac) (?:man hinh|do hoa)/.test(n))return 'gpu';
  if(/xeon|vi xu ly|processor|\bcpu\b|intel core/.test(n))return 'cpu';
  if(/bo nho|optane persistent|(?:^|[^g])ddr[345]|\b(ram|memory|rdimm|udimm)\b/.test(n))return 'ram';
  if(/solid state|\bssd\b|nvme|\bpm16\d\d[a-z]?\b/.test(n))return 'ssd';
  if(/ultrastar|\bhdd\b|hard (disk|drive)|\d\s*(?:rpm|k\b)/.test(n))return 'hdd';
  if(/o (dia )?cung|\b(sata|sas)\b/.test(n))return 'drive';
  return 'other';
}

function capacity(n,kind){
  if(!['ssd','hdd','drive','ram','gpu'].includes(kind))return;
  for(const m of n.matchAll(/(?:^|[^a-z0-9.])(\d+(?:[.,]\d+)?)\s*(tb|gb|t|g)\b(?!\s*\/s)/g)){
    const size=Number(m[1].replace(',','.')),tb=m[2][0]==='t';
    if(kind==='ram'&&m[2]==='g'&&/^-\d+\s/.test(n.slice(m.index+m[0].length))&&size<4)continue;
    if(!size||(!tb&&size<32&&kind!=='ram'&&kind!=='gpu'))continue;
    if(!tb&&kind!=='ram'&&kind!=='gpu'&&size>=1000&&size%1000===0)return size/1000+' TB';
    return size+(tb?' TB':' GB');
  }
}

function typeOf(n,k,category){
  if(['ssd','hdd','drive'].includes(k))return n.match(/\b(nvme|sas|sata)\b/)?.[1].toUpperCase();
  if(k==='ram'){
    const version=n.match(/ddr([345])/)?.[1]||n.match(/\bpc([345])l?-/)?.[1];
    return version?'DDR'+version:undefined;
  }
  if(k==='soft'){
    if(/\bsql\b/.test(n))return 'SQL Server';
    if(/\b(rds|cal)\b/.test(n))return 'CAL / RDS';
    if(/\bwin(?:dows)? *(?:svr|server)/.test(n))return 'Windows Server';
    if(/\bwin(?:dows)?\b/.test(n))return 'Windows';
    if(/office/.test(n))return 'Office';
    if(/revit|inventor|3ds max|autocad/.test(n))return 'Autodesk';
    if(/acrobat|creative cloud|photoshop/.test(n))return 'Adobe';
    if(/coreldraw/.test(n))return 'CorelDRAW';
    if(/sketchup/.test(n))return 'SketchUp';
  }
  if(k==='cpu')return /xeon/.test(n)?'Xeon':/core/.test(n)?'Core':undefined;
  if(k==='power')return /ups|luu dien/.test(n)?'UPS':'PSU';
  if(k==='hba')return /hba|fibre channel/.test(n)?'HBA':/raid/.test(n)?'RAID':undefined;
  if(k==='gpu')return n.match(/gddr\d[x]?/)?.[0].toUpperCase();
  if(k==='nic')return n.match(/\b(sfp28|sfp\+|rj45)/)?.[0].toUpperCase();
  if(['net','office','pc','parts'].includes(k)&&Object.hasOwn(byCategory,category))return category;
}

export function profile(p){
  const category=p.category_name||p.subcategory;
  const name=fold(p.name);
  const kind=classify(name,category);
  const n=name+' '+(Number(p.show_specs)===0?'':fold(p.short_description));
  const brand=String(p.brand_name||p.brand||'').trim()||undefined;
  const size=capacity(n,kind),type=typeOf(n,kind,category);
  const stock=Number(p.is_initialized)===1&&Number(p.quantity_available)>0;
  return {kind,brand,size,type,stock};
}

export function publicCategory(p,lang='vi'){
  const {kind}=profile(p);
  const original=p.category_name||p.subcategory;
  if(kind==='other'&&original)return original;
  return families[kind][lang==='en'?1:0];
}

// Apply a strict family filter only when the customer starts with an explicit
// hardware type. Free text, part numbers and multi-query searches remain broad.
export function filterFamily(matches,query){
  const input=Array.isArray(query)?query:[query];
  if(input.length!==1)return matches;
  const kind=fold(input[0]).match(/^(?:o cung )?(ssd|hdd|gpu|cpu|ram|hba)\b/)?.[1];
  if(!kind)return matches;
  return matches.filter(p=>['other',kind].includes(profile(p).kind)||p.relevance>=4000);
}
