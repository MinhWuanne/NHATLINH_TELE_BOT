// Translate catalogue wording only at the Telegram boundary. Identifiers,
// searches, callback tokens and the Vietnamese source keep their original values.
const phrases = {
  'ổ cứng ssd':'SSD', 'ổ cứng hdd':'HDD', 'card hba / raid':'HBA / RAID cards',
  'ổ cứng máy vi tính hiệu':'Drive ·', 'ổ đĩa cứng gắn trong máy vi tính hiệu':'Internal drive ·',
  'ổ cứng gắn trong':'Internal drive', 'ổ cứng lắp trong':'Internal drive',
  'ổ đĩa cứng dùng cho máy chủ':'Server drive', 'ổ cứng máy chủ':'Server drive',
  'hãng sx':'manufacturer', 'bộ nguồn cho máy tính':'Computer power supply',
  'bộ nhớ trong máy vi tính':'Memory', 'máy in laser đa chức năng':'Multifunction laser printer',
  'trắng đen':'monochrome', 'trang a4/phút':'A4 pages/min', 'ổ đĩa quang':'Optical drive',
  'khay / cage ổ cứng':'Drive tray / cage', 'bộ điều khiển':'Controller', 'ray gắn tủ':'Rack rails',
  'card / bộ mở rộng':'Card / expander', 'cáp':'Cable', 'tản nhiệt cpu':'CPU cooler',
  'nhân':'cores', 'luồng':'threads', 'cổng':'ports', 'điện tử':'digital',
  'thuê bao năm':'Annual subscription', 'thuê bao':'Subscription', 'vĩnh viễn':'Perpetual',
  'không kèm hđh':'No OS included',
  'phần mềm ứng dụng':'Software', 'bản quyền phần mềm':'Software license',
  'phần mềm':'Software', 'hàng năm':'annual', 'bao gồm':'includes', 'chỉ gồm':'only includes',
  'gồm':'includes', 'không add vào tài khoản':'cannot be added to an account',
  'hệ điều hành':'operating system', 'máy tính & máy chủ':'Computers & Servers',
  'linh kiện':'Components', 'thiết bị mạng & ups':'Networking & UPS',
  'thiết bị ngoại vi':'Peripherals', 'máy tính xách tay':'Laptop',
  'máy tính để bàn':'Desktop PC', 'pc để bàn':'Desktop PC', 'máy tính trạm':'Workstation',
  'máy trạm':'Workstation', 'máy chủ':'Server', 'máy vi tính':'Computer', 'máy tính':'Computer',
  'bộ vi xử lý vi tính':'Processor', 'bộ vi xử lý':'Processor', 'bộ vi xử':'Processor',
  'chíp vi xử lý':'Processor', 'chíp':'Chip', 'bộ nhớ trong':'Memory', 'bộ nhớ':'Memory',
  'thanh ram':'RAM', 'ổ đĩa cứng':'Drive', 'ổ cứng':'Drive', 'ổ dvd':'DVD drive',
  'gắn trong':'internal', 'lắp trong':'internal', 'dung lượng':'capacity',
  'card màn hình':'Graphics card', 'cạc màn hình':'Graphics card', 'card đồ họa':'Graphics card',
  'card mạng':'Network adapter', 'card lưu trữ':'Storage adapter', 'card mở rộng':'Expansion card',
  'bo mạch chủ':'Motherboard', 'bo mạnh chủ':'Motherboard', 'bộ nguồn':'Power supply',
  'nguồn':'Power supply', 'bộ lưu điện':'UPS', 'tản nhiệt & quạt':'Cooling & Fans',
  'bộ tản nhiệt':'Heatsink', 'tản nhiệt':'Heatsink', 'tiêu chuẩn':'standard',
  'có gắn quạt':'with fan', 'quạt':'fan', 'phụ kiện máy chủ':'Server accessories',
  'bộ điều khiển kết nối':'Interface controller', 'bộ mở rộng cổng kết nối':'Port expander',
  'bộ ray gắn máy chủ':'Server rails', 'cáp chuyển đổi':'Adapter cable',
  'cáp mở rộng dạng dẹt':'Flat extension cable', 'có đầu nối':'with connectors',
  'đường kính lõi':'core diameter', 'cách điện bằng':'insulated with',
  'gá đỡ ổ đĩa':'Drive bracket', 'giá đỡ ổ cứng':'Drive bracket',
  'giá đỡ card đồ họa':'Graphics card bracket', 'giá đỡ':'Bracket',
  'khay gắn ổ cứng':'Drive tray', 'khay ổ cứng':'Drive tray', 'khung mở rộng ổ cứng':'Drive expansion cage',
  'chất liệu bằng thép':'steel', 'chất liệu thép':'steel', 'bằng thép':'steel',
  'thiết bị chuyển mạch switch':'Network switch', 'thiết bị chuyển mạch':'Network switch',
  'thiết bị tường lửa':'Firewall', 'tường lửa':'Firewall', 'thiết bị wifi':'WiFi devices',
  'mô-đun chuyển đổi quang điện':'Optical transceiver', 'mô-đun':'Module', 'module quang':'Optical module',
  'thiết bị thu phát vô tuyến sử dụng kỹ thuật điều trải phổ trong băng tần':'Spread-spectrum wireless transceiver',
  'mạng hữu tuyến':'wired networks', 'màn hình máy tính':'Monitor', 'màn hình vi tính':'Monitor',
  'màn hình lcd':'LCD display', 'màn hình':'Monitor', 'máy quét mã vạch cầm tay':'Handheld barcode scanner',
  'máy quét mã vạch':'Barcode scanner', 'có dây':'wired', 'không dây':'wireless',
  'máy in laser đa chức năng trắng đen':'Monochrome multifunction laser printer',
  'máy in':'Printer', 'tốc độ':'speed', 'trang a4/ phút':'A4 pages/min', 'copy, in, scan':'copy, print, scan',
  'dung cho':'for', 'sử dụng cho':'for', 'dùng cho':'for', 'dành cho':'for', 'lắp cho':'for', 'cho':'for',
  'dùng để xử lý kết nối các dữ liệu trong máy tính':'for computer data processing',
  'nhãn hiệu':'brand', 'hãng':'brand', 'hiệu':'brand', 'hsx':'manufacturer', 'loại':'type',
  'mã':'code', 'công suất':'power', 'điện áp':'voltage', 'màu đen':'black', 'màu tím':'purple',
  'đen':'black', 'xám':'gray', 'tháo máy':'system pull', 'tháng':'months', 'năm':'years',
  'cấp co/cq':'CO/CQ provided', 'chưa ghi':'unwritten', 'có':'with'
};
// Match whole phrases, including terms next to punctuation or underscores.
// One pass prevents a translation from being translated again.
const terms=Object.keys(phrases).sort((a,b)=>b.length-a.length)
  .map(s=>s.replace(/[.*+?^$()|[\]\\]/g,'\\$&')).join('|');
const phrase=new RegExp('(?<![\\p{L}\\p{N}])('+terms+')(?![\\p{L}\\p{N}])','giu');

const fields = new Map(Object.entries({
  'Thông số chính':'Key specifications', 'Phiên bản / Dòng':'Version / Series',
  'Hình thức':'Format', 'Cấu hình / Giấy phép':'Configuration / License',
  'Ổ cứng':'Storage', 'Hệ điều hành':'Operating system', 'Mã khác':'Other codes',
  'Dòng CPU':'CPU series', 'Xung nhịp':'Clock speed', 'Số nhân / luồng':'Cores / Threads',
  'Dung lượng':'Capacity', 'Chuẩn DDR':'DDR standard', 'Loại':'Type', 'Giao tiếp':'Interface',
  'Tốc độ / RPM':'Speed / RPM', 'Kích thước':'Size', 'Chuẩn nhớ':'Memory type',
  'Cổng':'Ports', 'Tốc độ':'Speed', 'Tương thích':'Compatibility', 'Công suất':'Power',
  'Công suất / Cổng':'Power / Ports', 'Kích thước / Kiểu':'Size / Form factor'
}));

export function specLabel(ctx,name){
  return ctx.state.lang==='en'?fields.get(name)??name:name;
}

export function catalogText(ctx,value){
  if(ctx.state.lang!=='en'||typeof value!=='string')return value;
  return value.replace(/\bBH (?=\d+ tháng)/giu,'warranty ')
    .replace(/(?<!\d)1 năm(?!\p{L})/gu,'1 year')
    .replace(phrase,key=>phrases[key.toLowerCase()]);
}

function memoryTitle(value){
  const rest=value.replace(/^(?:thanh ram|bộ nhớ(?: trong)?)(?: máy)?(?: ram)?(?: vi tính| tính)?\s+/iu,'')
    .replace(/^ram \( bộ nhớ\) máy chủ /iu,'Server ')
    .replace(/^\(RAM\)\s*/i,'').replace(/,?\s+chưa ghi$/iu,'')
    .replace(/(\dRx\d)(?=ECC\b)/gi,'$1 ')
    .replace(/^(?:dùng cho )?máy chủ /iu,'Server ')
    .replace(/^dùng cho máy tính /iu,'');
  if(!rest||rest===value)return value;
  if(/^(?:dùng cho|cho)\s/iu.test(rest))return 'RAM '+rest;
  if(/\b(?:RAM|memory|[a-z]*DIMMs?)\b/i.test(rest))return rest;
  return rest.replace(/(?= (?:dùng cho|for |\()|$)/iu,' Memory');
}

export function productName(ctx,p){
  if(ctx.state.lang!=='en')return p.name;
  let s=p.name.normalize('NFC');
  if(p.sku&&s.includes('(SKU-'+p.sku+')'))s=s.replace('(SKU-'+p.sku+')','(P/N '+p.sku+')');
  if(!/[À-ỹ]|thanh ram|module quang/i.test(s))return s;
  s=s.trim().replace(/\s+/g,' ');
  if(/^(?:thanh ram|bộ nhớ|ram \( bộ nhớ\))/iu.test(s))s=memoryTitle(s);
  // Skip redundant type prefixes when the full English type is already present.
  s=s.replace(/^ổ (?:đĩa )?cứng (?:dùng cho )?máy chủ /iu,'Server drive · ')
    .replace(/^ổ (?:đĩa )?cứng (?:gắn trong|lắp trong)(?: máy vi tính hiệu)? /iu,'Internal drive · ')
    .replace(/^ổ (?:đĩa )?cứng (?=.*\b(?:ssd|hdd|hard (?:disk|drive)|solid state drive)\b)/iu,'')
    .replace(/^bộ vi xử(?: lý)? (?=.*\b(?:processor|CPU)\b)/iu,'')
    .replace(/^bộ tản nhiệt (?=heatsink\b)/iu,'')
    .replace(/ annual subscription \(hàng năm\)/iu,' Annual Subscription')
    .replace(/^bộ nguồn cho máy tính (?=.*\bpower suppl(?:y|ies)\b)/iu,'')
    .replace(/^card mạng (?=.*\b(?:network card|adapter|nic|hba)\b)/iu,'')
    .replace(/^màn hình (?=.*\bmonitor\b)/iu,'')
    .replace(/^máy chủ (?=.*\bserver\b)/iu,'')
    .replace(/^bộ lưu điện \(ups\)/iu,'UPS')
    .replace(/^(card màn hình|card lưu trữ|card mở rộng) card /iu,'$1 ')
    .replace(/,?\s+(?:chấ|chỉ dùn|có l)…$/iu,'…');
  return catalogText(ctx,s);
}

export function productRow(ctx,p){
  const title=productName(ctx,p);
  const pn=partNumber(p);
  return pn&&!title.includes(pn)?title+'\n    P/N · '+pn:title;
}

// A legacy import can include the last letter of "dây" in a scanner code
// separated by "_". Only use the suffix when the original title confirms it.
export function partNumber(p){
  const code=p.sku;
  return code?.startsWith('y_')&&p.name.includes('dâ'+code)?code.slice(2):code;
}
