const $=s=>document.querySelector(s), page=$('#page'), dialog=$('dialog');
const key=location.hash.slice(1)||sessionStorage.getItem('key')||'';
sessionStorage.setItem('key',key);history.replaceState(null,'','/');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let data,tab=0,filter=0,picked=new Set(),timer;
function note(msg){
  $('#toast').textContent=msg;$('#toast').hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,4800);
}
async function api(path,d={}){
  const r=await fetch('/'+path,{method:'POST',headers:{'X-NL':'admin',Authorization:'Bearer '+key},body:JSON.stringify(d)});
  if(r.status===401){loginPage();throw Error('Cần đăng nhập.')}
  if(!r.ok)throw Error(await r.text());
  return path==='export'?r.blob():r.json();
}
const run=fn=>async e=>{try{await fn(e)}catch(err){dialog.close();note(err.message)}};
const bind=(sel,fn)=>$(sel).onclick=run(fn);
function modal(html){$('#modal').innerHTML=html;dialog.showModal()}
bind('#close',()=>dialog.close());
async function load(){
  data=await api('data');
  $('nav').hidden=false;$('#control').hidden=false;
  $('#logout').hidden=data.demo;$('#toggle').hidden=!manager();
  $('#mode').textContent=roleName[data.user.role]+' · '+data.user.id+' · '+'Kho '+data.warehouse+' · '+(data.demo?'Bản thử':'MySQL');
  $('#hint').textContent=data.demo?'Dữ liệu mẫu · Mọi thay đổi chỉ giữ trong phiên máy chủ. Không gửi tin thật.':'';
  draw();
}
function draw(){
  document.querySelectorAll('nav button').forEach((b,i)=>b.classList.toggle('on',i===tab));
  [catalog,upload,notify,contacts,systemPage][tab]();
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>{if(data){tab=i;draw()}});
const stockState=p=>p.stock==null?3:p.stock>p.reserved?1:2;
const labels=['Tất cả sản phẩm','Còn hàng','Hết hàng','Chưa cập nhật'];
const heading=(name,actions='')=>'<div class="row"><h1>'+name+'</h1><div>'+actions+'</div></div>';
function catalog(){
  page.innerHTML=heading('Danh mục sản phẩm','<button id="refresh">Làm mới</button> <button class="primary" id="compose"></button>')+
    '<div class="cards">'+labels.map((v,i)=>'<button class="card '+(i===filter?'on':'')+'" data-filter="'+i+'">'+v+'<strong>'+data.products.filter(p=>!i||stockState(p)===i).length+'</strong></button>').join('')+
    '</div><section class="panel"><div class="buttons"><input type="search" id="search" placeholder="Tìm theo tên, SKU, mã AMIS hoặc tên VAT…"><button id="download">Xuất Excel</button><button id="reset">Bỏ chọn</button></div><div class="scroll"><table><thead><tr><th>Chọn</th><th>Sản phẩm</th><th>Khả dụng</th><th>Trạng thái</th><th>Nguồn nhập gần nhất</th><th>Telegram</th></tr></thead><tbody></tbody></table></div></section>';
  const count=()=>$('#compose').textContent='Soạn thông báo ('+picked.size+')';
  function rows(){
    const q=$('#search').value.toLowerCase().trim();
    $('tbody').innerHTML=data.products.filter(p=>(!filter||filter===stockState(p))&&[p.sku,p.name,p.misa_id,p.vat_name].join(' ').toLowerCase().includes(q)).map(p=>
      '<tr><td><input aria-label="Chọn '+esc(p.name)+'" type="checkbox" value="'+p.id+'" '+(picked.has(p.id)?'checked ':'')+(!p.active?'disabled':'')+'></td><td><b>'+esc(p.name)+'</b><br><small>#'+p.id+' · '+esc(p.sku)+(p.vat_name?'<br>VAT · '+esc(p.vat_name):'')+(p.misa_id?'<br>AMIS · '+esc(p.misa_id):'')+'</small></td><td>'+(p.stock==null?'—':p.stock-p.reserved)+'</td><td><span class="pill '+['','ok','out',''][stockState(p)]+'">'+labels[stockState(p)]+'</span></td><td>'+({SHEET:'Bảng tính',MISA:'AMIS'}[p.source]||'Nội bộ')+(p.stamp?'<br><small>'+new Date(Number(p.stamp)).toLocaleString('vi-VN')+'</small>':'')+'</td><td><button data-edit="'+p.id+'">Sửa tên</button> <button data-visible="'+p.id+'">'+(p.active?'Ẩn':'Hiện lại')+'</button></td></tr>').join('')||'<tr><td colspan="6">Không tìm thấy sản phẩm.</td></tr>';
    count();
  }
  rows();$('#search').oninput=rows;
  $('tbody').onchange=e=>{const id=+e.target.value;if(e.target.checked)picked.add(id);else picked.delete(id);count()};
  $('tbody').onclick=run(async e=>{
    const edit=data.products.find(x=>x.id===+e.target.dataset.edit);
    if(edit){
      const name=prompt('Tên sản phẩm trên Telegram',edit.name);
      if(name&&name!==edit.name){await api('edit',{id:edit.id,name});await load()}
      return;
    }
    const p=data.products.find(x=>x.id===+e.target.dataset.visible);
    if(!p||!confirm((p.active?'Ẩn ':'Hiện ')+p.name+' trên Telegram?'))return;
    await api('visible',{id:p.id,active:!p.active});picked.delete(p.id);await load();
  });
  document.querySelectorAll('.card').forEach((b,i)=>b.onclick=()=>{filter=i;catalog()});
  bind('#refresh',load);bind('#reset',()=>{picked.clear();rows()});
  $('#download').hidden=!manager();bind('#download',download);bind('#compose',()=>{if(!picked.size)return note('Chọn ít nhất một sản phẩm trước.');tab=2;draw()});
}
async function download(){
  const a=document.createElement('a');a.href=URL.createObjectURL(await api('export'));a.download='NhatLinh-ton-kho.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function upload(){
  page.innerHTML=heading('Nhập tồn kho','<button id="download">Tải bảng Excel hiện tại</button>')+
  '<div class="split"><section class="panel"><h2>1. Chọn nguồn dữ liệu</h2><p>Tải tệp .xlsx hoặc dán bảng từ Google Sheets có hàng tiêu đề. Chỉ nhập các sản phẩm đã có.</p><input id="file" type="file" accept=".xlsx"><textarea id="paste" rows="6" placeholder="product_id&#9;sku&#9;stock&#10;1&#9;MCB-32&#9;10"></textarea><button class="primary" id="preview">Xem trước thay đổi</button> <button id="select">Chỉ soạn tin từ danh sách</button><p>Để soạn tin mà không sửa kho, chỉ cần cột sku hoặc product_id. Bỏ các sản phẩm ẩn khỏi danh sách.</p></section><section class="panel"><h2>Quy tắc đối soát</h2><p>Ưu tiên product_id. Nếu chỉ dùng sku, mã phải duy nhất. Cột stock là tồn thực tế trước khi trừ phần đã giữ.</p><p>Ô trống giữ nguyên dữ liệu. Nhập 0 để đánh dấu hết hàng. Tên VAT chỉ hiển thị ở trang quản trị.</p><h2>AMIS Kế toán</h2><span class="pill">Chưa kết nối API</span><p>Điền misa_id để ghép mã trước khi chuyển nguồn. Sau lần nhập AMIS đầu tiên, bảng tính không thể ghi đè mặt hàng đó.</p></section></div><div id="review"></div>';
  $('#download').hidden=!manager();bind('#download',download);
  $('#preview').hidden=!manager();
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
    const draft=manager()&&item.status==='DRAFT'&&(!item.schedule_type||item.schedule_type==='FIXED_DATES'&&item.start_date===item.end_date&&!item.parse_mode);
    modal('<h2>'+esc(item.name)+'</h2><pre>'+esc(item.message_text)+'</pre><p>'+esc(item.start_date)+' · '+esc(item.send_time)+' (Việt Nam)</p>'+(draft?'<label><input id="private" type="checkbox"> Tất cả khách đã đồng ý nhận tin</label><select id="group"><option value="">Không gửi vào nhóm</option>'+data.groups.map(g=>'<option value="'+g.id+'">'+esc(g.title)+'</option>').join('')+'</select><button id="activate" class="primary">Xác nhận lên lịch</button> ':manager()&&item.status==='DRAFT'?'<p>Dùng Admin Bot để kích hoạt lịch nâng cao.</p>':'')+(manager()&&!['COMPLETED','CANCELLED'].includes(item.status)?'<button id="cancel">Hủy thông báo</button>':''));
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
  if(!manager())document.querySelectorAll('form input,#save').forEach(el=>el.disabled=true);
  bind('#save',async()=>{await api('contact',Object.fromEntries(new FormData($('form'))));await load();note('Đã lưu liên hệ.')});
}
const roleName={OWNER:'Super Admin',MANAGER:'Quản lý',STAFF:'Nhân viên'};
const manager=()=>data?.user.role!=='STAFF';
const owner=()=>data?.user.role==='OWNER';
const statuses={RUNNING:'Đang chạy',STARTING:'Đang khởi động',STOPPING:'Đang dừng',STOPPED:'Đã dừng',
  RETRY:'Đang thử lại',WAITING:'Chờ nhận quyền',OFFLINE:'Chưa sẵn sàng'};
let state;
function loginPage(){
  dialog.close();data=null;state=null;picked.clear();tab=0;filter=0;
  $('#hint').textContent='';$('#control').hidden=true;$('nav').hidden=true;
  $('#logout').hidden=true;$('#mode').textContent='Quản trị nội bộ';
  page.innerHTML='<section class="panel login"><h1>Đăng nhập</h1><p>Dùng tài khoản quản trị web của bạn.</p>'+
    '<form id="login"><label>ID Telegram<input name="id" inputmode="numeric" autocomplete="username" required></label>'+
    '<label>Mật khẩu<input type="password" name="password" autocomplete="current-password" required></label>'+
    '<details><summary>Ghép trình duyệt mới</summary><p>Mã do Super Admin cấp, dùng một lần trong 15 phút.</p>'+
    '<label>Tên thiết bị<input name="label" maxlength="90" placeholder="Máy văn phòng"></label>'+
    '<label>Mã ghép<input name="pair" type="password" autocomplete="off"></label></details>'+
    '<button class="primary">Đăng nhập</button></form></section>';
  $('#login').onsubmit=run(async e=>{
    e.preventDefault();await api('login',Object.fromEntries(new FormData(e.target)));
    await load();await health();
  });
}
bind('#logout',async()=>{await api('logout');loginPage()});
function roleOptions(role){
  return Object.entries(roleName).map(([v,label])=>'<option value="'+v+'" '+(v===role?'selected':'')+'>'+label+'</option>').join('');
}
function systemPage(){
  page.innerHTML=heading('Vận hành hệ thống','<button id="reload">Làm mới</button>')+
    '<section class="panel source"><h2>Nguồn chạy Telegram</h2><div id="sources">Đang kiểm tra…</div></section>'+
    '<div id="people"></div><div id="accounts"></div><div id="history"></div>';
  bind('#reload',systemPage);
  run(async()=>{
    await health();
    if(!manager()||data.demo)return;
    const members=await api('members');
    if(!$('#people'))return;
    $('#people').innerHTML='<section class="panel"><h2>Thành viên Telegram</h2><div class="scroll"><table>'+
      members.map((m,i)=>'<tr><td>'+esc(m.username)+'</td><td>'+esc(m.telegram_user_id)+'</td><td><button data-member="'+i+'">'+(m.is_active?'Khóa':'Mở khóa')+'</button></td></tr>').join('')+
      '</table></div><small>Hiển thị tối đa 100 tài khoản gần nhất.</small></section>';
    $('#people').onclick=run(async e=>{
      const m=members[e.target.dataset.member];
      if(!m||!confirm('Đổi trạng thái thành viên '+m.username+'?'))return;
      await api('member',{username:m.username,active:!m.is_active});systemPage();
    });
    if(!owner())return;
    const [list,events]=await Promise.all([api('operators'),api('events')]);
    if(!$('#accounts'))return;
    $('#accounts').innerHTML='<section class="panel"><h2>Tài khoản Web Admin</h2><p>Chính sách truy cập · '+esc(list.mode)+'</p>'+
      '<div class="buttons"><label>ID Telegram<input id="newId" inputmode="numeric"></label><select class="inline" id="newRole">'+roleOptions('STAFF')+'</select><button class="primary" data-action="create">Tạo tài khoản</button></div>'+
      '<div class="scroll"><table><tr><th>ID</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr>'+
      list.users.map(u=>'<tr data-id="'+u.id+'"><td>'+u.id+'</td><td><select class="inline" '+(u.id===data.user.id?'disabled':'')+'>'+roleOptions(u.role)+'</select></td><td>'+(u.active?'Hoạt động':'Đã khóa')+'</td><td>'+
      (u.id===data.user.id?'Tài khoản của bạn':'<button data-action="change">Lưu quyền</button> <button data-action="lock">'+(u.active?'Khóa':'Mở khóa')+'</button> <button data-action="reset">Đặt lại mật khẩu</button>')+
      (u.active?' <button data-action="pair">Cấp mã ghép</button>':'')+'</td></tr>').join('')+
      '</table></div></section><section class="panel"><h2>Trình duyệt đã ghép</h2><div class="scroll"><table>'+
      list.devices.map(d=>'<tr><td>'+d.operator_id+'</td><td>'+esc(d.label)+'</td><td>Hết hạn '+new Date(d.expires).toLocaleDateString('vi-VN')+'</td><td><button data-device="'+d.id+'">Thu hồi</button></td></tr>').join('')+'</table></div></section>';
    $('#accounts').onclick=run(async e=>{
      const {device,action}=e.target.dataset;
      if(device&&confirm('Thu hồi trình duyệt và phiên đăng nhập liên quan?')){
        await api('device',{id:device});systemPage();return;
      }
      if(!action)return;
      const tr=e.target.closest('tr'),id=Number(tr?.dataset.id||$('#newId').value);
      const u=list.users.find(x=>x.id===id);
      const role=action==='lock'?u.role:(tr?.querySelector('select')||$('#newRole')).value;
      if(!confirm(e.target.textContent+' cho ID '+id+'?'))return;
      const r=await api('account',{action:action==='lock'?'change':action,id,role,active:action==='lock'?!u.active:!!u?.active});
      if(r.pair)modal('<h2>Thông tin chỉ hiển thị lần này</h2><p>Chuyển riêng cho đúng người. Mã ghép có hiệu lực 15 phút.</p>'+
        (r.password?'Mật khẩu<pre>'+esc(r.password)+'</pre>':'')+'Mã ghép<pre>'+esc(r.pair)+'</pre>');
      systemPage();
    });
    $('#history').innerHTML='<section class="panel"><h2>Nhật ký gần đây</h2><div class="scroll"><table>'+
      events.map(x=>'<tr><td>'+new Date(x.created_at).toLocaleString('vi-VN')+'</td><td>'+esc(x.actor||'Hệ thống')+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.detail)+'</td></tr>').join('')+'</table></div></section>';
  })();
}
dialog.onclose=()=>$('#modal').replaceChildren();
async function health(){
  if(!data)return;
  const current=await api('status');
  if(!data)return;
  state=current;
  $('#health').textContent='Telegram · '+(statuses[state.status]||state.status)+' · '+state.selected;
  $('#toggle').textContent=state.desired?'Tạm dừng bot':'Khởi chạy bot';
  $('#toggle').disabled=state.status==='STOPPING';
  const box=$('#sources');
  if(!box)return;
  box.innerHTML='<p>Đã chọn <b>'+esc(state.selected)+'</b> · Đang giữ quyền <b>'+esc(state.active||'Không có')+'</b> · '+(state.desired?'Bật':'Tạm dừng')+'</p>'+
    '<div class="scroll"><table><tr><th>Máy</th><th>Trạng thái</th><th>Liên lạc gần nhất</th><th></th></tr>'+
    state.sources.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+(x.ready?esc(statuses[x.status]):'Chưa sẵn sàng')+'</td><td>'+new Date(x.seen).toLocaleString('vi-VN')+'</td><td>'+
      (x.name===state.selected?'Đã chọn':owner()&&x.ready?'<button data-switch="'+esc(x.name)+'">Chuyển sang máy này</button>':'')+'</td></tr>').join('')+
    '</table></div><small>Chỉ máy đã kết nối cùng cơ sở dữ liệu và đúng hai bot mới có thể nhận quyền. Chuyển máy giữ nguyên trạng thái bật/tắt.</small>';
  box.onclick=run(async e=>{
    const name=e.target.dataset.switch;
    if(!name||!confirm('Chuyển từ '+state.selected+' sang '+name+'? Máy mới phải chờ máy cũ nhả quyền.'))return;
    await api('switch',{name,generation:state.generation});await health();
  });
}
bind('#toggle',async()=>{
  if(!state||!confirm(state.desired?'Tạm dừng cả hai bot và lịch gửi?':'Khởi chạy hai bot và các lịch còn hiệu lực?'))return;
  $('#toggle').disabled=true;
  await api('control',{enabled:!state.desired,generation:state.generation});await health();
});
function poll(){health().catch(()=>{$('#health').textContent='Không kết nối được máy chủ';$('#toggle').disabled=true})}
load().then(poll).catch(e=>{if(!$('#login'))page.textContent=e.message});
setInterval(poll,5000);
