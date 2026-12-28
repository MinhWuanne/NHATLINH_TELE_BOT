const $=s=>document.querySelector(s), page=$('#page'), dialog=$('dialog');
const key=location.hash.slice(1)||sessionStorage.getItem('key');
sessionStorage.setItem('key',key);history.replaceState(null,'','/');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let data,tab=0,filter=0,picked=new Set(),timer;
function note(msg){
  $('#toast').textContent=msg;$('#toast').hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,4800);
}
async function api(path,d={}){
  const r=await fetch('/'+path,{method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify(d)});
  if(!r.ok)throw Error(await r.text());
  return path==='export'?r.blob():r.json();
}
const run=fn=>async e=>{try{await fn(e)}catch(err){dialog.close();note(err.message)}};
const bind=(sel,fn)=>$(sel).onclick=run(fn);
function modal(html){$('#modal').innerHTML=html;dialog.showModal()}
bind('#close',()=>dialog.close());
async function load(){
  data=await api('data');
  $('#mode').textContent='Kho '+data.warehouse+' · '+(data.demo?'Bản thử':'MySQL');
  $('#hint').textContent=data.demo?'Dữ liệu mẫu · Mọi thay đổi chỉ giữ trong phiên máy chủ. Không gửi tin thật.':'';
  draw();
}
function draw(){
  document.querySelectorAll('nav button').forEach((b,i)=>b.classList.toggle('on',i===tab));
  [catalog,upload,notify,contacts][tab]();
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>{if(data){tab=i;draw()}});
const state=p=>p.stock==null?3:p.stock>p.reserved?1:2;
const labels=['Tất cả sản phẩm','Còn hàng','Hết hàng','Chưa cập nhật'];
const heading=(name,actions='')=>'<div class="row"><h1>'+name+'</h1><div>'+actions+'</div></div>';
function catalog(){
  page.innerHTML=heading('Danh mục sản phẩm','<button id="refresh">Làm mới</button> <button class="primary" id="compose"></button>')+
    '<div class="cards">'+labels.map((v,i)=>'<button class="card '+(i===filter?'on':'')+'" data-filter="'+i+'">'+v+'<strong>'+data.products.filter(p=>!i||state(p)===i).length+'</strong></button>').join('')+
    '</div><section class="panel"><div class="buttons"><input type="search" id="search" placeholder="Tìm theo tên, SKU, mã AMIS hoặc tên VAT…"><button id="download">Xuất Excel</button><button id="reset">Bỏ chọn</button></div><div class="scroll"><table><thead><tr><th>Chọn</th><th>Sản phẩm</th><th>Khả dụng</th><th>Trạng thái</th><th>Nguồn nhập gần nhất</th><th>Telegram</th></tr></thead><tbody></tbody></table></div></section>';
  const count=()=>$('#compose').textContent='Soạn thông báo ('+picked.size+')';
  function rows(){
    const q=$('#search').value.toLowerCase().trim();
    $('tbody').innerHTML=data.products.filter(p=>(!filter||filter===state(p))&&[p.sku,p.name,p.misa_id,p.vat_name].join(' ').toLowerCase().includes(q)).map(p=>
      '<tr><td><input aria-label="Chọn '+esc(p.name)+'" type="checkbox" value="'+p.id+'" '+(picked.has(p.id)?'checked ':'')+(!p.active?'disabled':'')+'></td><td><b>'+esc(p.name)+'</b><br><small>#'+p.id+' · '+esc(p.sku)+(p.vat_name?'<br>VAT · '+esc(p.vat_name):'')+(p.misa_id?'<br>AMIS · '+esc(p.misa_id):'')+'</small></td><td>'+(p.stock==null?'—':p.stock-p.reserved)+'</td><td><span class="pill '+['','ok','out',''][state(p)]+'">'+labels[state(p)]+'</span></td><td>'+({SHEET:'Bảng tính',MISA:'AMIS'}[p.source]||'Nội bộ')+(p.stamp?'<br><small>'+new Date(Number(p.stamp)).toLocaleString('vi-VN')+'</small>':'')+'</td><td><button data-visible="'+p.id+'">'+(p.active?'Ẩn':'Hiện lại')+'</button></td></tr>').join('')||'<tr><td colspan="6">Không tìm thấy sản phẩm.</td></tr>';
    count();
  }
  rows();$('#search').oninput=rows;
  $('tbody').onchange=e=>{const id=+e.target.value;if(e.target.checked)picked.add(id);else picked.delete(id);count()};
  $('tbody').onclick=run(async e=>{
    const p=data.products.find(x=>x.id===+e.target.dataset.visible);
    if(!p||!confirm((p.active?'Ẩn ':'Hiện ')+p.name+' trên Telegram?'))return;
    await api('visible',{id:p.id,active:!p.active});picked.delete(p.id);await load();
  });
  document.querySelectorAll('.card').forEach((b,i)=>b.onclick=()=>{filter=i;catalog()});
  bind('#refresh',load);bind('#reset',()=>{picked.clear();rows()});
  bind('#download',download);bind('#compose',()=>{if(!picked.size)return note('Chọn ít nhất một sản phẩm trước.');tab=2;draw()});
}
async function download(){
  const a=document.createElement('a');a.href=URL.createObjectURL(await api('export'));a.download='NhatLinh-ton-kho.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function upload(){
  page.innerHTML=heading('Nhập tồn kho','<button id="download">Tải bảng Excel hiện tại</button>')+
  '<div class="split"><section class="panel"><h2>1. Chọn nguồn dữ liệu</h2><p>Tải tệp .xlsx hoặc dán bảng từ Google Sheets có hàng tiêu đề. Chỉ nhập các sản phẩm đã có.</p><input id="file" type="file" accept=".xlsx"><textarea id="paste" rows="6" placeholder="product_id&#9;sku&#9;stock&#10;1&#9;MCB-32&#9;10"></textarea><button class="primary" id="preview">Xem trước thay đổi</button> <button id="select">Chỉ soạn tin từ danh sách</button><p>Để soạn tin mà không sửa kho, chỉ cần cột sku hoặc product_id. Bỏ các sản phẩm ẩn khỏi danh sách.</p></section><section class="panel"><h2>Quy tắc đối soát</h2><p>Ưu tiên product_id. Nếu chỉ dùng sku, mã phải duy nhất. Cột stock là tồn thực tế trước khi trừ phần đã giữ.</p><p>Ô trống giữ nguyên dữ liệu. Nhập 0 để đánh dấu hết hàng. Tên VAT chỉ hiển thị ở trang quản trị.</p><h2>AMIS Kế toán</h2><span class="pill">Chưa kết nối API</span><p>Điền misa_id để ghép mã trước khi chuyển nguồn. Sau lần nhập AMIS đầu tiên, bảng tính không thể ghi đè mặt hàng đó.</p></section></div><div id="review"></div>';
  bind('#download',download);
  const reset=()=>$('#review').innerHTML='';
  $('#file').onchange=reset;$('#paste').oninput=reset;
  async function readSource(){
    reset();const file=$('#file').files[0],body={text:$('#paste').value};
    if(file&&body.text.trim())throw Error('Chỉ chọn một nguồn mỗi lần.');
    if(file){
      if(file.size>5e6)throw Error('Tối đa 5 MB.');
      const reader=new FileReader();
      body.xlsx=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)});
    }
    return body;
  }
  bind('#select',async()=>{
    const {ids}=await api('select',await readSource());
    picked=new Set(ids);tab=2;draw();note('Đã chọn '+ids.length+' sản phẩm. Tồn kho giữ nguyên.');
  });
  bind('#preview',async()=>{
    const body=await readSource();
    const plan=await api('preview',body);
    if(!plan.changes.length)return note('Không có thay đổi.');
    $('#review').innerHTML='<section class="panel"><h2>2. Đối chiếu '+plan.changes.length+' sản phẩm</h2><div class="scroll"><table><tr><th>Sản phẩm</th><th>Tồn cũ</th><th>Tồn mới</th><th>Tên VAT</th><th>Mã AMIS</th></tr>'+plan.changes.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+(x.before??'—')+'</td><td>'+(x.stock??'—')+'</td><td>'+esc(x.vat_name)+'</td><td>'+esc(x.misa_id)+'</td></tr>').join('')+'</table></div><p>Chỉ cập nhật kho. Không tự gửi tin.</p><button class="primary" id="apply">Xác nhận cập nhật</button></section>';
    bind('#apply',async()=>{const r=await api('apply',{...body,token:plan.token});picked=new Set(plan.ids.filter(id=>data.products.some(p=>p.active&&p.id===id)));tab=0;filter=0;await load();note('Đã cập nhật '+r.count+' sản phẩm.')});
  });
}
function notify(){
  const items=data.products.filter(p=>picked.has(p.id)&&p.active),c=data.contact||{};
  page.innerHTML=heading('Thông báo Telegram')+'<div class="split"><section class="panel"><h2>Soạn tin giới thiệu</h2><p>Chọn sản phẩm ở danh mục. Kiểm tra nội dung trước khi gửi, không ghi giá bán.</p><input id="name" maxlength="160" placeholder="Tên đợt giới thiệu"><textarea id="message" rows="8" maxlength="4096"></textarea><label>Giờ gửi tại Việt Nam<input id="when" type="datetime-local"></label><button class="primary" id="draft">Lưu bản nháp</button></section><section class="panel"><h2>Khách sẽ thấy</h2><pre id="bubble"></pre><small>Nội dung được lưu cố định. Khách tra cứu tồn mới nhất trên bot.</small></section></div><section class="panel"><h2>Lịch thông báo gần đây</h2><div id="list"></div></section>';
  const msg=$('#message');
  msg.value=['Nhật Linh trân trọng giới thiệu',...items.map(p=>'• '+p.name+(p.sku?' ('+p.sku+')':'')),'','Tra cứu trên bot để kiểm tra tồn kho.',c.phone?'Liên hệ '+c.contact_name+' · '+c.phone:''].join('\n');
  msg.oninput=()=>$('#bubble').textContent=msg.value;msg.oninput();
  bind('#draft',async()=>{await api('draft',{name:$('#name').value,message:msg.value,when:$('#when').value});picked.clear();await load();note('Đã lưu nháp. Chưa gửi tin.')});
  const statuses={DRAFT:'Bản nháp',SCHEDULED:'Đã lên lịch',RUNNING:'Đang chạy',PAUSED:'Tạm dừng',CANCELLED:'Đã hủy',COMPLETED:'Hoàn tất'};
  $('#list').innerHTML=data.campaigns.map(c=>'<div class="row"><div><b>'+esc(c.name)+'</b><br><small>'+esc(c.start_date)+' · '+esc(c.send_time)+' · '+statuses[c.status]+'</small></div><button data-id="'+c.id+'">Xem chi tiết</button></div>').join('')||'<p>Chưa có thông báo.</p>';
  $('#list').onclick=run(async e=>{
    const item=data.campaigns.find(c=>c.id===+e.target.dataset.id);
    if(!item)return;
    const draft=item.status==='DRAFT'&&(!item.schedule_type||item.schedule_type==='FIXED_DATES'&&item.start_date===item.end_date&&!item.parse_mode);
    modal('<h2>'+esc(item.name)+'</h2><pre>'+esc(item.message_text)+'</pre><p>'+esc(item.start_date)+' · '+esc(item.send_time)+' (Việt Nam)</p>'+(draft?'<label><input id="private" type="checkbox"> Tất cả khách đã đồng ý nhận tin</label><select id="group"><option value="">Không gửi vào nhóm</option>'+data.groups.map(g=>'<option value="'+g.id+'">'+esc(g.title)+'</option>').join('')+'</select><button id="activate" class="primary">Xác nhận lên lịch</button> ':item.status==='DRAFT'?'<p>Dùng Admin Bot để kích hoạt lịch nâng cao.</p>':'')+(!['COMPLETED','CANCELLED'].includes(item.status)?'<button id="cancel">Hủy thông báo</button>':''));
    if(draft)bind('#activate',async()=>{
      if(!confirm('Lên lịch gửi đến các đối tượng vừa chọn?'))return;
      await api('activate',{id:item.id,private:$('#private').checked,group:$('#group').value});dialog.close();await load();note('Đã lên lịch.');
    });
    if($('#cancel'))bind('#cancel',async()=>{if(confirm('Hủy thông báo này?')){await api('cancel',{id:item.id});dialog.close();await load()}});
  });
}
function contacts(){
  const c=data.contact||{};
  page.innerHTML=heading('Thông tin liên hệ')+'<section class="panel"><p>Thông tin khách nhận khi bấm liên hệ trong Telegram.</p><form>'+[['contact_name','Người phụ trách',160],['phone','Điện thoại',80],['email','Email',190],['note','Ghi chú',500]].map(([k,label,n])=>'<label>'+label+'<input name="'+k+'" maxlength="'+n+'" value="'+esc(c[k])+'"></label>').join('')+'<button type="button" id="save" class="primary">Lưu liên hệ</button></form></section>';
  bind('#save',async()=>{await api('contact',Object.fromEntries(new FormData($('form'))));await load();note('Đã lưu liên hệ.')});
}
load().catch(e=>page.textContent=e.message);
let running=false;
async function health(){
  const state=await api('status');
  running=state.desired;
  $('#health').textContent='Telegram · '+({RUNNING:'Đang chạy',STARTING:'Đang khởi động',STOPPING:'Đang dừng',STOPPED:'Đã tạm dừng',RETRY:'Mất kết nối, sẽ thử lại'}[state.status]);
  $('#toggle').textContent=running?'Tạm dừng bot':'Khởi chạy bot';
  $('#toggle').disabled=state.status==='STOPPING';
}
bind('#toggle',async()=>{
  if(!confirm(running?'Tạm dừng cả hai bot và lịch gửi? Tin đang xử lý có thể hoàn tất.':'Khởi chạy hai bot và tiếp tục xử lý các lịch gửi còn hiệu lực?'))return;
  $('#toggle').disabled=true;
  await api('control',{enabled:!running});await health();
});
function poll(){health().catch(()=>{$('#health').textContent='Không kết nối được máy chủ';$('#toggle').disabled=true})}
poll();setInterval(poll,5000);
