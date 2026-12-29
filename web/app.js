import {renderSystem} from './system-ui.js';
import {wireTranslation} from './translate.js';
import {channels,intro,compose} from './intro.js';
import {productName} from './product-label.js';
import {buildProductSearch} from './search.js';

let productQuery='',findProducts;
const $=s=>document.querySelector(s), page=$('#page'), dialog=$('dialog');
let invite=location.hash.startsWith('#invite=')?location.hash.slice(8):'';
const key=(invite?'':location.hash.slice(1))||sessionStorage.getItem('key')||'';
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
  return path==='export'||path==='chat-photo'?r.blob():r.json();
}
const run=fn=>async e=>{try{await fn(e)}catch(err){dialog.close();note(err.message)}};
const bind=(sel,fn)=>$(sel).onclick=run(fn);
function modal(html){$('#modal').innerHTML=html;dialog.showModal()}
bind('#close',()=>dialog.close());
async function load(){
  data=await api('data');
  findProducts=buildProductSearch(data.products,{admin:true});
  $('nav').hidden=false;$('#control').hidden=false;
  $('[data-tab="5"]').hidden=!manager();$('#logout').hidden=data.demo;$('#toggle').hidden=!manager();
  $('#mode').textContent=roleName[data.user.role]+' · '+data.user.id+' · '+'Kho '+data.warehouse+' · '+(data.demo?'Bản thử':'MySQL');
  $('#hint').textContent=data.demo?'Dữ liệu mẫu · Mọi thay đổi chỉ giữ trong phiên máy chủ. Không gửi tin thật.':'';
  draw();
}
function draw(){
  document.onpaste=null;
  document.querySelectorAll('nav button').forEach((b,i)=>b.classList.toggle('on',i===tab));
  [catalog,upload,notify,contacts,systemPage,inboxPage][tab]();
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>{if(data){tab=i;draw()}});
const stockState=p=>p.stock==null?3:p.stock>p.reserved?1:2;
const labels=['Tất cả sản phẩm','Còn hàng','Hết hàng','Chưa cập nhật'];
const heading=(name,actions='')=>'<div class="row"><h1>'+name+'</h1><div>'+actions+'</div></div>';
function catalog(){
  page.innerHTML=heading('Danh mục sản phẩm','<button id="refresh">Làm mới</button> <button class="primary" id="compose"></button>')+
    '<div class="cards">'+labels.map((v,i)=>'<button class="card '+(i===filter?'on':'')+'" data-filter="'+i+'">'+v+'<strong>'+data.products.filter(p=>!i||stockState(p)===i).length+'</strong></button>').join('')+
    '</div><section class="panel"><div class="buttons"><input type="search" id="search" placeholder="Tên, SKU, model, #ID, mã AMIS hoặc tên VAT…"><button id="download">Xuất Excel</button><button id="reset">Bỏ chọn</button></div><small role="status" id="matchCount"></small><div class="scroll"><table><thead><tr><th>Chọn</th><th>Sản phẩm</th><th>Khả dụng</th><th>Trạng thái</th><th>Nguồn nhập gần nhất</th><th>Telegram</th></tr></thead><tbody></tbody></table></div></section>';
  const count=()=>{
    $('#reset').textContent=picked.size?'Bỏ chọn':'Chọn tất cả';
    $('#reset').disabled=!picked.size&&!$('tbody input:enabled');
    $('#compose').textContent='Soạn thông báo ('+picked.size+')';};
  function rows(){
    productQuery=$('#search').value;
    const matches=findProducts(productQuery).filter(p=>!filter||filter===stockState(p));
    const near=matches.filter(p=>p.approximate).length;
    $('#matchCount').textContent=matches.length+' sản phẩm'+(near?' · '+near+' gần đúng, hãy kiểm tra lại mã hàng':!productQuery?' · Thử “winsvr” hoặc “SSD 1.92T”':'');
    $('tbody').innerHTML=matches.map(p=>
      '<tr><td><input aria-label="Chọn '+esc(p.name)+'" type="checkbox" value="'+p.id+'" '+(picked.has(p.id)?'checked ':'')+(!p.active?'disabled':'')+'></td><td><b>'+esc(p.name)+'</b>'+(p.approximate?' <span class="pill out">Gần đúng</span>':'')+'<br><small>#'+p.id+' · '+esc(p.sku)+(p.model?' · '+esc(p.model):'')+(p.vat_name?'<br>VAT · '+esc(p.vat_name):'')+(p.misa_id?'<br>AMIS · '+esc(p.misa_id):'')+'</small></td><td>'+(p.stock==null?'—':p.stock-p.reserved)+'</td><td><span class="pill '+['','ok','out',''][stockState(p)]+'">'+labels[stockState(p)]+'</span></td><td>'+({SHEET:'Bảng tính',MISA:'AMIS'}[p.source]||'Nội bộ')+(p.stamp?'<br><small>'+new Date(Number(p.stamp)).toLocaleString('vi-VN')+'</small>':'')+'</td><td><button data-edit="'+p.id+'">Sửa tên</button> <button data-samples="'+p.id+'">Ảnh mẫu</button> <button data-visible="'+p.id+'">'+(p.active?'Ẩn':'Hiện lại')+'</button></td></tr>').join('')||'<tr><td colspan="6">Không tìm thấy sản phẩm.</td></tr>';
    count();
  }
  $('#search').value=productQuery;
  rows();$('#search').oninput=rows;
  $('tbody').onchange=e=>{const id=+e.target.value;if(e.target.checked)picked.add(id);else picked.delete(id);count()};
  $('tbody').onclick=run(async e=>{
    const item=data.products.find(x=>x.id===+e.target.dataset.samples);
    if(item){
      const host=e.target;
      const {photos}=await api('samples',{id:item.id});
      if(!host.isConnected||dialog.open)return;
      modal('<h2>Ảnh mẫu · '+esc(item.name)+'</h2><p>Tối đa 10 ảnh. Khách xem theo thứ tự bên dưới.</p>'+ `
    <div class="photoDrop" id="drop" tabindex="0">
      <input hidden type="file" id="photoInput" multiple accept="image/jpeg,image/png,image/webp">
      <div><b id="photoTitle">Ảnh đính kèm</b>
        <small id="photoInfo" aria-live="polite">Dán bằng Ctrl+V hoặc kéo ảnh vào đây</small>
        <small>JPG, PNG, WebP · Tối đa 10 ảnh, mỗi ảnh 10 MB</small>
      </div>
      <div><button id="choosePhoto">Chọn ảnh</button> <button id="removePhoto" class="danger" hidden>Gỡ ảnh</button></div>
    </div>
    <div id="tray" class="photoTray" hidden></div>
        <button class="primary" id="saveSamples">Lưu ảnh mẫu</button>`);
      let saving=false;
      const save=$('#saveSamples');
      const gallery=photoPicker({album:true,initial:photos,enabled:()=>!saving,
        change:(_,busy)=>{save.disabled=busy||saving}});
      bind('#saveSamples',async()=>{
        if(saving||gallery.busy)return;
        if(photos.length&&!gallery.attached&&!confirm('Gỡ toàn bộ ảnh mẫu?'))return;
        saving=true;save.disabled=true;
        await api('save-samples',{id:item.id,photos:gallery.payload()});
        if(save.isConnected)dialog.close();
        note('Đã lưu ảnh mẫu.');
      });
      return;
    }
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
  bind('#refresh',load);bind('#reset',()=>{
    if(picked.size)picked.clear();
    else document.querySelectorAll('tbody input:enabled').forEach(el=>picked.add(Number(el.value)));
    rows();
  });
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
async function compressPicture(file,limit){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)
    throw Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 10 MB mỗi ảnh.');
  let bitmap;
  try{bitmap=await createImageBitmap(file)}
  catch{throw Error('Không đọc được ảnh. Hãy thử tệp khác.')}
  try{
    const {width:w,height:h}=bitmap;
    if(Math.max(w,h)>Math.min(w,h)*20)throw Error('Ảnh quá dài. Hãy cắt ảnh theo tỉ lệ tối đa 20:1.');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    for(const side of [1600,1200,960]){
      const ratio=Math.min(1,side/Math.max(w,h));
      canvas.width=Math.ceil(w*ratio);canvas.height=Math.ceil(h*ratio);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      for(const quality of [.88,.78,.68,.55]){
        const url=canvas.toDataURL('image/jpeg',quality);
        if(url.startsWith('data:image/jpeg;base64,')&&url.length*.75<=limit)return url;
      }
    }
    throw Error('Chưa nén được ảnh, hãy chọn ảnh nhỏ hơn.');
  }finally{bitmap.close()}
}

function photoPicker({album=false,initial=[],enabled,change}){
  const drop=$('#drop'),picker=$('#photoInput'),choose=$('#choosePhoto'),remove=$('#removePhoto');
  const tray=$('#tray'),info=$('#photoInfo'),title=$('#photoTitle');
  let images=initial.map(v=>"data:image/jpeg;base64,"+v),pending=0,revision=0,work=Promise.resolve();
  function render(){
    if(!drop.isConnected)return;
    const count=images.length;
    choose.disabled=!!pending||album&&count>=10;
    choose.textContent=count?(album?'Thêm ảnh':'Đổi ảnh'):'Chọn ảnh';
    remove.hidden=!count;
    remove.textContent=count>1?'Gỡ tất cả':'Gỡ ảnh';
    title.textContent=pending?'Đang nén ảnh…':count?(album?count+' / 10 ảnh':'Đã đính kèm ảnh'):'Ảnh đính kèm';
    info.textContent=count?'JPEG · '+Math.ceil(images.reduce((sum,url)=>sum+url.length,0)*.75/1024)+' KB sau nén':'Dán bằng Ctrl+V hoặc kéo ảnh vào đây';
    tray.hidden=!count;
    tray.innerHTML=images.map((url,i)=>'<div class="tile"><img src="'+url+'" alt="Ảnh '+(i+1)+'">'+
      (album?'<span>'+(i+1)+'</span><div>'+
        (i?'<button type="button" data-move="-1" data-index="'+i+'" aria-label="Đưa ảnh '+(i+1)+' lên trước">‹</button>':'')+
        '<button type="button" data-move="0" data-index="'+i+'" aria-label="Gỡ ảnh '+(i+1)+'">×</button>'+
        (i<count-1?'<button type="button" data-move="1" data-index="'+i+'" aria-label="Đưa ảnh '+(i+1)+' ra sau">›</button>':'')+'</div>':'')+'</div>').join('');
    change(images,!!pending);
  }
  function clear(){revision++;images=[];pending=0;render()}
  function add(files){
    if(!enabled())return;
    const batch=Array.from(files);
    if(!batch.length)return;
    if(album?images.length+pending+batch.length>10:batch.length!==1||pending)
      return note(album?'Tối đa 10 ảnh. Hãy chọn ít ảnh hơn.':'Mỗi tin chat chỉ gửi một ảnh.');
    const token=revision;
    pending+=batch.length;render();
    work=work.then(async()=>{
      for(const file of batch){
        if(token!==revision||!drop.isConnected)return;
        try{
          const url=await compressPicture(file,album?512*1024:1024*1024);
          if(token!==revision||!drop.isConnected)return;
          if(album)images.push(url);else images=[url];
        }catch(e){if(token===revision)note(e.message)}
        finally{if(token===revision){pending--;render()}}
      }
    });
  }
  tray.onclick=e=>{
    const b=e.target.closest('button');
    if(!b||!enabled())return;
    const i=Number(b.dataset.index),delta=Number(b.dataset.move);
    if(!delta)images.splice(i,1);
    else [images[i],images[i+delta]]=[images[i+delta],images[i]];
    render();
  };
  picker.onchange=()=>{add(picker.files);picker.value=''};
  choose.onclick=()=>{if(enabled())picker.click()};
  remove.onclick=()=>{if(enabled())clear()};
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')};
  drop.ondragleave=()=>drop.classList.remove('drag');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');add(e.dataTransfer.files)};
  document.onpaste=e=>{
    if(!drop.isConnected||(dialog.open&&!dialog.contains(drop))||!enabled())return;
    const files=Array.from(e.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'));
    if(files.length){e.preventDefault();add(files)}
  };
  render();
  return {clear,get busy(){return !!pending},get attached(){return !!images.length},
    payload:()=>images.map(url=>url.split(',')[1])};
}

function notify(){
  const items=data.products.filter(p=>picked.has(p.id)&&p.active);
  page.innerHTML=heading('Thông báo Telegram')+`<div class="split"><section class="panel">
    <h2>Soạn tin giới thiệu</h2>
    <label>Tên đợt giới thiệu<input id="name" maxlength="160" placeholder="Ví dụ: Hàng mới về tháng này"></label>
    <div class="photoDrop" id="drop" tabindex="0">
      <input hidden type="file" id="photoInput" multiple accept="image/jpeg,image/png,image/webp">
      <div><b id="photoTitle">Ảnh đính kèm</b>
        <small id="photoInfo" aria-live="polite">Dán bằng Ctrl+V hoặc kéo ảnh vào đây</small>
        <small>JPG, PNG, WebP · Tối đa 10 ảnh, mỗi ảnh 10 MB</small>
      </div>
      <div><button id="choosePhoto">Chọn ảnh</button> <button id="removePhoto" class="danger" hidden>Gỡ ảnh</button></div>
    </div>
    <div id="tray" class="photoTray" hidden></div>
    <label>Tiếng Việt<textarea id="message" rows="7"></textarea></label>
    <div class="translateBar">
      <label for="messageEn">English</label>
      <label class="autoLabel"><input id="autoEn" type="checkbox" checked> Tự dịch Việt → Anh</label>
      <button type="button" id="translateAgain">Dịch lại</button>
    </div>
    <small role="status" id="translationState"></small>
    <textarea id="messageEn" lang="en" rows="7" aria-describedby="translationState"></textarea>
    <small>Kiểm tra tên sản phẩm ở cả hai bản. Khách nhận tin theo ngôn ngữ trên bot. Nhóm nhận tiếng Việt.</small>
    <section class="quoteSection"><h3>Liên hệ nhận báo giá</h3>
    <small>Để trống để ẩn. Thông tin được nhớ cho tài khoản của bạn khi lưu nháp.</small>
    <div class="quoteFields">${channels.map(k=>'<label>'+k+'<input id="quote'+k+'" maxlength="160" value="'+esc(data.quoteContacts?.[k])+'"></label>').join('')}
    </div>
    <button id="rememberQuote">Ghi nhớ liên hệ</button></section>
    <div id="captionInfo"><small>Kiểm tra nội dung và ảnh, không ghi giá bán.</small><small id="charCount"></small></div>
    <div id="draftWarning" hidden role="status"></div>
    <label>Giờ gửi tại Việt Nam<input id="when" type="datetime-local"></label>
    <button class="primary" id="draft">Lưu bản nháp</button>
  </section><section class="panel"><h2>Khách sẽ thấy</h2>
    <label>Ngôn ngữ xem trước<select id="previewLang"><option value="vi">Tiếng Việt</option><option value="en">English</option></select></label>
    <div class="exampleChat"><div class="telegramCard"><b>Nhật Linh</b>
      <div id="albumPreview" class="album"></div><pre id="bubble"></pre>
    </div></div>
    <small>Đây là bản xem trước. Bạn sẽ chọn người nhận và xác nhận lịch sau khi lưu.</small>
  </section></div><section class="panel"><h2>Lịch thông báo gần đây</h2><div id="list"></div></section>`;
  const msg=$('#message'),en=$('#messageEn'),preview=$('#previewLang');
  const names=items.map(p=>p.name);
  const namesEn=items.map(p=>productName({state:{lang:'en'}},p));
  msg.value=intro(names.length?names:['[Tên sản phẩm]'],'vi');
  en.value=intro(namesEn.length?namesEn:['[Product name]'],'en');
  const contacts=()=>Object.fromEntries(channels.map(k=>[k,$('#quote'+k).value.trim()]));
  const save=$('#draft'),remember=$('#rememberQuote');
  let saving=false,hasPhotos=false,processing=false;
  function messages(){
    const quoteContacts=contacts();
    return {quoteContacts,message:compose(msg.value,quoteContacts,'vi'),messageEn:compose(en.value,quoteContacts,'en')};
  }
  let translating=false;
  function display(){
    const {message,messageEn}=messages();
    const vi=Array.from(message).length,english=Array.from(messageEn).length,limit=hasPhotos?1024:4096;
    const missing=message.includes('[Tên sản phẩm]')||messageEn.includes('[Product name]')||!msg.value.trim()||!en.value.trim();
    $('#bubble').textContent=preview.value==='en'?messageEn:message;
    $('#charCount').textContent='VI '+vi+' / '+limit+' · EN '+english+' / '+limit;
    const over=Math.max(vi,english)>limit;
    const warn=$('#draftWarning');
    warn.textContent=over?'Nội dung quá dài. Hãy rút gọn '+(vi>limit?'bản tiếng Việt':'bản tiếng Anh')+'.':
      !msg.value.trim()||msg.value.includes('[Tên sản phẩm]')?'Thay [Tên sản phẩm] bằng tên hàng trong ô tiếng Việt.':
      translating?'Chờ bản dịch hoặc tắt tự dịch để kiểm tra tiếng Anh thủ công.':
      missing?'Kiểm tra nội dung và tên sản phẩm trong ô English.':'';
    warn.hidden=!warn.textContent;
    save.disabled=processing||saving||translating||missing||over;
    remember.disabled=saving;
  }
  for(const k of channels)$('#quote'+k).oninput=display;
  preview.onchange=display;
  wireTranslation({msg,en,preview,auto:$('#autoEn'),again:$('#translateAgain'),status:$('#translationState'),
    products:names.map((name,i)=>[name,namesEn[i]]),
    display:busy=>{translating=busy;display()}});

  bind('#rememberQuote',async()=>{
    saving=true;display();
    try{
      const saved=await api('quote-contacts',{contacts:contacts()});
      if(remember.isConnected){data.quoteContacts=saved;note('Đã ghi nhớ liên hệ.')}
    }finally{saving=false;if(save.isConnected)display()}
  });
  const gallery=photoPicker({album:true,enabled:()=>!saving,change:(images,busy)=>{
    hasPhotos=!!images.length;processing=busy;
    $('#albumPreview').innerHTML=images.map((url,i)=>'<img '+(i?'':'id="photoPreview"')+' src="'+url+'" alt="Ảnh '+(i+1)+'">').join('');
    display();
  }});

  bind('#draft',async()=>{
    if(save.disabled)return;
    saving=true;display();
    try{
      await api('draft',{name:$('#name').value,...messages(),when:$('#when').value,photos:gallery.payload()});
      picked.clear();await load();note('Đã lưu nháp. Chưa gửi tin.');
    }finally{saving=false;if(save.isConnected)display()}
  });
  const statuses={DRAFT:'Bản nháp',SCHEDULED:'Đã lên lịch',RUNNING:'Đang chạy',PAUSED:'Tạm dừng',CANCELLED:'Đã hủy',COMPLETED:'Hoàn tất'};
  $('#list').innerHTML=data.campaigns.map(c=>'<div class="row"><div><b>'+esc(c.name)+'</b> '+(c.has_photo?'<span class="pill ok">'+c.photo_count+' ảnh</span>':'')+'<br><small>'+esc(c.start_date)+' · '+esc(c.send_time)+' · '+statuses[c.status]+'</small></div><button data-id="'+c.id+'">Xem chi tiết</button></div>').join('')||'<p>Chưa có thông báo.</p>';
  $('#list').onclick=run(async e=>{
    const item=data.campaigns.find(c=>c.id===+e.target.dataset.id);
    if(!item)return;
    const draft=manager()&&item.status==='DRAFT'&&(!item.schedule_type||item.schedule_type==='FIXED_DATES'&&item.start_date===item.end_date&&!item.parse_mode);
    const list=$('#list'),images=[];
    for(let slot=1;slot<=item.photo_count;slot++){
      const attachment=await api('photo',{id:item.id,slot});
      if(!list?.isConnected||dialog.open)return;
      images.push('<img class="savedPhoto" alt="Ảnh '+slot+'" src="data:image/jpeg;base64,'+esc(attachment.photo)+'">');
    }
    const image='<div class="album">'+images.join('')+'</div>';
    modal('<h2>'+esc(item.name)+'</h2>'+image+'<h3>Tiếng Việt</h3><pre>'+esc(item.message_text)+'</pre>'+(item.message_en?'<h3>English</h3><pre>'+esc(item.message_en)+'</pre>':'')+'<p>'+esc(item.start_date)+' · '+esc(item.send_time)+' (Việt Nam)</p>'+(draft?'<label><input id="private" type="checkbox"> Tất cả khách chưa tắt thông báo</label><select id="group"><option value="">Không gửi vào nhóm</option>'+data.groups.map(g=>'<option value="'+g.id+'">'+esc(g.title)+'</option>').join('')+'</select><button id="activate" class="primary">Xác nhận lên lịch</button> ':manager()&&item.status==='DRAFT'?'<p>Dùng Admin Bot để kích hoạt lịch nâng cao.</p>':'')+(manager()&&!['COMPLETED','CANCELLED'].includes(item.status)?'<button id="cancel">Hủy thông báo</button>':''));
    if(draft)bind('#activate',async()=>{
      const request={id:item.id,private:$('#private').checked,group:$('#group').value};
      const audience=data.demo?null:await api('audience',request);
      if(audience&&!audience.recipientCount)throw Error('Chưa có người nhận hợp lệ.');
      if(!dialog.open||!confirm(audience?'Xác nhận gửi đến '+audience.recipientCount+' người/nhóm, gồm '+audience.privateCount+' khách riêng?':'Xác nhận lịch thử?'))return;
      await api('activate',{...request,expectedCount:audience?.recipientCount});dialog.close();await load();note('Đã lên lịch.');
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
  productQuery='';findProducts=null;
  document.onpaste=null;
  dialog.close();data=null;state=null;picked.clear();tab=0;filter=0;
  $('#hint').textContent='';$('#control').hidden=true;$('nav').hidden=true;
  $('#logout').hidden=true;$('#mode').textContent='Quản trị nội bộ';
  page.innerHTML='<section class="panel login"><h1>Đăng nhập</h1><p>Dùng tài khoản quản trị web của bạn.</p>'+
    '<form id="login"><label>ID Telegram<input name="id" inputmode="numeric" autocomplete="username" required></label>'+
    '<label>Mật khẩu<input type="password" name="password" autocomplete="current-password" required></label>'+
    '<fieldset hidden disabled id="pairStep"><legend>Ghép trình duyệt mới</legend><p>Đã xác minh mật khẩu. Nhập mã một lần do Super Admin cấp trong 15 phút.</p>'+
    '<label>Tên thiết bị<input name="label" maxlength="90" placeholder="Máy văn phòng"></label>'+
    '<label>Mã ghép<input name="pair" type="password" required autocomplete="off"></label></fieldset>'+
    '<button class="primary">Đăng nhập</button></form></section>';
  if(invite){
    page.innerHTML='<section class="panel login"><h1>Nhận lời mời</h1><form id="join"><label>Tên máy<input name="label" required maxlength="90" placeholder="Laptop phòng kinh doanh"></label><label>Đặt mật khẩu<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><small>Tối thiểu 12 ký tự. Không chia sẻ mật khẩu.</small><p><button class="primary">Gửi yêu cầu duyệt máy</button></p></form></section>';
    $('#join').onsubmit=run(async e=>{
      e.preventDefault();
      const result=await api('login',{invite,...Object.fromEntries(new FormData(e.target))});
      invite='';
      page.innerHTML='<section class="panel login"><h1>Chờ duyệt máy</h1><p>Đọc mã này cho Super Admin trong 15 phút. Sau khi duyệt, đăng nhập bằng ID Telegram và mật khẩu vừa đặt trên trình duyệt này.</p><pre>'+esc(result.code)+'</pre><button class="primary" id="toLogin">Đến đăng nhập</button></section>';
      bind('#toLogin',loginPage);
    });
    return;
  }
  $('#login').onsubmit=run(async e=>{
    e.preventDefault();
    const result=await api('login',Object.fromEntries(new FormData(e.target)));
    if(result.needsPair){
      $('#pairStep').hidden=false;$('#pairStep').disabled=false;
      $('#login [name=id]').parentElement.hidden=true;
      $('#login [name=password]').parentElement.hidden=true;
      $('#login button').textContent='Ghép và đăng nhập';
      const back=document.createElement('button');back.type='button';back.textContent='Quay lại';back.onclick=loginPage;
      e.target.append(back);$('#pairStep [name=pair]').focus();return;
    }
    await load();await health();
  });
}
bind('#logout',async()=>{await api('logout');loginPage()});
function roleOptions(role){
  return Object.entries(roleName).map(([v,label])=>'<option value="'+v+'" '+(v===role?'selected':'')+'>'+label+'</option>').join('');
}
function systemPage(){
  page.innerHTML=heading('Vận hành hệ thống','<button id="reload">Làm mới</button>')+
    (manager()?'<div id="operations"></div>':'')+
    '<section class="panel source"><h2>Nguồn chạy Telegram</h2><div id="sources">Đang kiểm tra…</div></section>'+
    '<div id="people"></div><div id="accounts"></div><div id="history"></div>';
  bind('#reload',systemPage);
  if(manager())renderSystem({host:$('#operations'),api,esc,note,owner:owner(),demo:data.demo,health});
  run(async()=>{
    await health();
    if(!manager())return;
    if(!$('#people'))return;
    memberList();
    if(!owner()||data.demo)return;
    const [list,events]=await Promise.all([api('operators'),api('events')]);
    if(!$('#accounts'))return;
    $('#accounts').innerHTML='<section class="panel"><h2>Tài khoản Web Admin</h2><p>Chính sách truy cập · '+esc(list.mode)+'</p>'+
      '<div class="buttons"><label>ID Telegram<input id="newId" inputmode="numeric"></label><select class="inline" id="newRole">'+roleOptions('STAFF')+'</select><button class="primary" data-action="invite">Mời thành viên</button><button data-action="create">Tạo trực tiếp</button></div>'+
      '<p>Nhập ID Telegram của đồng nghiệp. Lời mời dùng một lần trong 24 giờ cho nhân viên hoặc quản lý. Bấm Làm mới để xem yêu cầu.</p>'+
      list.invites.map(v=>'<div class="row"><span>#'+v.operator_id+' · '+esc(roleName[v.role])+' · '+(v.label?esc(v.label)+' · '+esc(v.ip):'Chờ mở lời mời')+'</span><div>'+(v.label?'<button data-review="'+v.id+'" data-approve="1">Duyệt máy</button> ':'')+'<button data-review="'+v.id+'">Hủy lời mời</button></div></div>').join('')+
      '<div class="scroll"><table><tr><th>ID</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr>'+
      list.users.map(u=>'<tr data-id="'+u.id+'"><td>'+u.id+'</td><td><select class="inline" '+(u.id===data.user.id?'disabled':'')+'>'+roleOptions(u.role)+'</select></td><td>'+(u.active?'Hoạt động':'Đã khóa')+'</td><td>'+
      (u.id===data.user.id?'Tài khoản của bạn':'<button data-action="change">Lưu quyền</button> <button data-action="lock">'+(u.active?'Khóa':'Mở khóa')+'</button> <button data-action="reset">Đặt lại mật khẩu</button>')+
      (u.active?' <button data-action="pair">Cấp mã ghép</button>':'')+'</td></tr>').join('')+
      '</table></div></section><section class="panel"><h2>Trình duyệt đã ghép</h2><div class="scroll"><table>'+
      list.devices.map(d=>'<tr><td>'+d.operator_id+'</td><td>'+esc(d.label)+'</td><td>Hết hạn '+new Date(d.expires).toLocaleDateString('vi-VN')+'</td><td><button data-device="'+d.id+'">Thu hồi</button></td></tr>').join('')+'</table></div></section>';
    operatorList(list);
    $('#accounts').onclick=run(async e=>{
      const {device,action,review,approve}=e.target.dataset;
      if(review){
        const code=approve?prompt('Nhập mã 8 ký tự nhân viên đọc từ máy cần duyệt')?.trim().toUpperCase():'';
        if(approve?!code:!confirm('Hủy lời mời này?'))return;
        await api('review',{id:Number(review),approve:!!approve,code});systemPage();return;
      }
      if(device&&confirm('Thu hồi trình duyệt và phiên đăng nhập liên quan?')){
        await api('device',{id:device});systemPage();return;
      }
      if(!action)return;
      const tr=e.target.closest('tr'),id=Number(tr?.dataset.id||$('#newId').value);
      const u=list.users.find(x=>x.id===id);
      const role=action==='lock'?u.role:(tr?.querySelector('select')||$('#newRole')).value;
      if(action==='invite'){
        if(role==='OWNER')return note('Chỉ mời nhân viên hoặc quản lý.');
        if(!confirm('Tạo lời mời cho ID '+id+'? Lời mời cũ cùng ID sẽ hết hiệu lực.'))return;
        const r=await api('invite',{id,role});
        const link=location.origin+'/#invite='+r.token;
        systemPage();
        modal('<h2>Mời '+esc(roleName[role])+' · '+id+'</h2><p>Gửi riêng cho đồng nghiệp. Mở bằng trình duyệt chưa đăng nhập. '+(location.hostname==='127.0.0.1'?'Địa chỉ này chỉ mở được trên máy chủ.':'Chỉ dùng trong mạng công ty.')+'</p><input readonly id="inviteLink" value="'+esc(link)+'"><button id="copyInvite">Sao chép lời mời</button>');
        bind('#copyInvite',async()=>{await navigator.clipboard.writeText(link);$('#copyInvite').textContent='Đã sao chép'});
        return;
      }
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
function showPending(count){
  const badge=$('#pendingCount');
  badge.hidden=!count;
  badge.textContent=count?count+' chờ duyệt':'';
}
function showMissed(count){
  const badge=$('#missedCount');
  badge.hidden=!count;
  badge.textContent=count?count+' cần giúp':'';
}
async function health(){
  if(!data)return;
  const current=await api('status');
  if(!data)return;
  state=current;
  showMissed(current.missed);showPending(current.pending);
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
if(invite)loginPage();else load().then(poll).catch(e=>{if(!$('#login'))page.textContent=e.message});
setInterval(poll,5000);
let inboxVersion=0;
function inboxPage(){
  const version=++inboxVersion;
  let selected,last=null,busy=false,sending=false,threads=[],cursor;
  page.innerHTML=heading('Hộp thư Telegram','<small id="syncState" role="status"></small> <button id="sync">Làm mới</button>')+
    `<div class="inbox">
      <aside class="panel">
        <button type="button" id="newGuests" aria-pressed="false">Khách mới <span id="guestTotal">0</span></button>
        <label for="who">Tìm khách hàng</label>
        <input type="search" id="who" placeholder="Tên, @username, Telegram ID…">
        <select id="queue" aria-label="Lọc cuộc trò chuyện">
          <option value="">Tất cả</option><option value="new">Khách mới · Chờ duyệt</option><option value="guest">Chưa đăng nhập</option><option value="available">Có thể nhắn</option><option value="home">Vừa mở menu</option><option value="recent">Vừa tương tác</option>
          <option value="missed">Không có kết quả</option><option value="wait">Chờ phản hồi</option><option value="mine">Tôi phụ trách</option>
        </select>
        <div id="threads"></div>
      </aside>
      <p hidden id="chooseThread">Chọn khách trong danh sách để xem hội thoại.</p>
      <section class="panel" id="conversation">
        <div class="chatHead"><div><h2 id="person">Chọn cuộc trò chuyện</h2><small id="presence"></small></div>
          <button hidden id="release">Trả lại cho bot</button></div>
        <div id="guestCard" hidden>
          <div><b id="guestStatus"></b><div id="guestIdentity"></div><small id="guestDate"></small></div>
          <button class="primary" id="approveGuest">Duyệt và cấp tài khoản</button>
        </div>
        <div id="context" hidden></div>
        <small class="feedLegend">10 lượt tra cứu gần nhất trong 24 giờ và tin nhắn hỗ trợ</small>
        <div id="feed" role="log" aria-label="Nội dung hỗ trợ"></div>
        <p id="chatHint"></p>
        <form id="answer" hidden>
          <div class="photoDrop" id="drop">
            <input hidden type="file" id="photoInput" accept="image/jpeg,image/png,image/webp">
            <div id="tray" class="photoTray" hidden></div>
            <div><b id="photoTitle">Ảnh đính kèm</b><small id="photoInfo" aria-live="polite"></small></div>
            <div><button type="button" id="choosePhoto">Chọn ảnh</button> <button type="button" id="removePhoto" hidden>Gỡ ảnh</button></div>
          </div>
          <textarea maxlength="3500" rows="3" aria-label="Nội dung trả lời" placeholder="Nhập tin nhắn cho khách…"></textarea>
          <div class="chatHead"><small id="retention"></small><small id="chatCount"></small><button id="sendChat" class="primary">Gửi qua Telegram</button></div>
        </form>
      </section>
    </div>`;
  const current=()=>version===inboxVersion&&$('#threads');
  const input=$('#answer textarea'),send=$('#sendChat'),end=$('#release');
  const answer=$('#answer');
  function updateComposer(){
    if(!current())return;
    const limit=attachment.attached?1024:3500;
    const length=attachment.attached?Array.from(input.value.trim()).length:input.value.trim().length;
    $('#chatCount').textContent=length+' / '+limit;
    $('#chatCount').classList.toggle('danger',length>limit);
    send.disabled=sending||attachment.busy||length>limit||(!attachment.attached&&!length);
  }
  const attachment=photoPicker({enabled:()=>!sending&&!answer.hidden&&!!selected,
    change:()=>queueMicrotask(updateComposer)});
  input.oninput=updateComposer;
  $('#feed').onclick=run(async e=>{
    const button=e.target.closest('[data-photo]');
    if(!button||!selected||button.disabled)return;
    const id=selected.id;
    button.disabled=true;button.textContent='Đang tải ảnh…';
    try{
      const blob=await api('chat-photo',{id,messageId:Number(button.dataset.photo)});
      if(!current()||id!==selected?.id||dialog.open)return;
      const url=URL.createObjectURL(blob);
      dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
      modal('<img class="chatFull" alt="Ảnh trong hội thoại" src="'+esc(url)+'">');
    }finally{button.disabled=false;button.textContent='Xem ảnh'}
  });
  function transcript(messages,lookups){
    const timeline=[...lookups.map(item=>({...item,lookup:true})),...messages];
    return timeline.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)).map(m=>{
      const date=new Date(m.created_at).toLocaleString('vi-VN');
      if(!m.lookup)return '<div class="bubble '+(m.operator_id?'outgoing':'')+'">'+
        (m.has_photo?'<button class="openPhoto" data-photo="'+m.id+'">Xem ảnh</button>':'')+esc(m.body)+'<br><small>'+
        (m.operator_id?'NV '+esc(m.operator_id):'Khách')+' · '+date+
        ({SENDING:' · Đang xác minh',UNKNOWN:' · Chưa rõ kết quả',SENT:' · Đã gửi'}[m.delivery]||'')+'</small></div>';
      if(m.query_text===null)return '<div class="productEvent">Khách mở · '+esc(m.products[0])+' <small>'+date+'</small></div>';
      const answer=m.result_count===null?'Chào khách và mở menu':m.result_count===0?'Không tìm thấy sản phẩm':m.result_count+' kết quả';
      const products=m.products.length?'<details><summary>Xem '+m.products.length+' sản phẩm đã hiện</summary><ol>'+
        m.products.map(name=>'<li>'+esc(name)+'</li>').join('')+'</ol></details>':'';
      return '<div class="bubble">'+esc(m.query_text)+'<br><small>Khách · '+date+'</small></div>'+
        '<div class="bubble lookup '+(m.result_count===0?'missing':'')+'"><b>Bot</b> · '+answer+products+'</div>';
    }).join('');
  }
  const mine=t=>t.agent===data.user.id;
  const waiting=t=>t.delivery==='RECEIVED';
  const label=t=>t.guest?(t.signing_in?'Đang đăng nhập':mine(t)?'Tôi phụ trách':t.agent?'NV '+t.agent:
    waiting(t)?'Chờ phản hồi':t.pending?'Chờ duyệt':t.retry?'Cần gửi lại':'Chưa đăng nhập'):!t.signed_in?'Đã đăng xuất':mine(t)?'Tôi phụ trách':t.agent?'NV '+t.agent:
    t.missed?'Không có kết quả':waiting(t)?'Chờ phản hồi':t.recent&&t.activity==='HOME'?'Vừa mở menu':t.recent?'Vừa tương tác':t.available?'Có thể nhắn':'Lịch sử';
  function age(t){
    const s=t.seconds_ago;
    if(s===null||s===undefined)return '';
    if(s>=86400)return Math.floor(s/86400)+' ngày trước';
    return s<60?'Vừa xong':s<3600?Math.floor(s/60)+' phút trước':Math.floor(s/3600)+' giờ trước';
  }
  function renderList(){
    const q=$('#who').value.trim().toLowerCase(),filter=$('#queue').value;
    const queues={
      new:t=>!!t.pending||!!t.retry,guest:t=>t.guest,
      available:t=>t.available&&(!t.agent||mine(t)),
      home:t=>t.recent&&t.activity==='HOME'&&!t.agent,
      recent:t=>t.recent,missed:t=>t.missed,wait:waiting,mine
    };
    const visible=threads.filter(t=>[t.username,t.handle&&'@'+t.handle,t.telegram_id,t.member_name,t.keyword,t.product,t.sku].some(v=>String(v??'').toLowerCase().includes(q))&&
      (!filter||queues[filter](t)));
    const total=threads.filter(queues.new).length;
    $('#guestTotal').textContent=total;
    $('#newGuests').setAttribute('aria-pressed',String(filter==='new'));
    $('#conversation').hidden=!visible.some(t=>t.id===selected?.id);
    $('#chooseThread').hidden=!$('#conversation').hidden;
    $('#threads').innerHTML=visible.map(t=>
      '<button class="thread '+(t.id===selected?.id?'on':'')+'" data-thread="'+t.id+'">'+
      '<b>'+esc(t.username)+'</b><small>'+esc(age(t))+'</small>'+
      '<span class="pill '+(waiting(t)||t.missed?'out':t.recent||t.agent?'ok':'')+'">'+esc(label(t))+'</span>'+
      (waiting(t)&&t.agent?'<small class="newMsg">Tin mới</small>':'')+
      '<span class="threadPreview">'+esc(t.guest?(t.handle?'@'+t.handle+' · ':'')+t.telegram_id:t.missed?t.keyword:waiting(t)?t.preview||'Ảnh':t.keyword||t.preview||t.product)+'</span></button>').join('')||
      '<p>'+(threads.length?'Không có phiên phù hợp.':'Chưa có thành viên đăng nhập hoặc tin nhắn gần đây.')+'</p>';
  }
  $('#who').oninput=renderList;
  $('#queue').onchange=renderList;
  $('#newGuests').onclick=()=>{
    $('#who').value='';
    $('#queue').value=$('#queue').value==='new'?'':'new';
    renderList();
  };
  async function refresh(id=selected?.id){
    if(busy||sending||!current())return;
    busy=true;
    try{
      const r=await api('inbox',{id,cursor});
      if(!current())return;
      const t=r.selected,changed=selected?.id!==t?.id;
      if(changed){input.value='';attachment.clear()}
      else if(selected?.live_id!==t?.live_id&&(input.value||attachment.attached||attachment.busy)){
        input.value='';attachment.clear();
        note('Phiên đã thay đổi. Đã gỡ nội dung chưa gửi để tránh nhầm khách.');
      }
      selected=t;threads=r.threads;showMissed(threads.filter(item=>item.missed).length);renderList();
      $('#syncState').textContent='Cập nhật lúc '+new Date().toLocaleTimeString('vi-VN');
      $('#person').textContent=t?t.username+(t.lang==='en'?' · EN':' · VI'):'Chọn cuộc trò chuyện';
      const action={HOME:'Trang chủ',BROWSE:'Đang duyệt',SEARCH:'Tìm sản phẩm',PRODUCT:'Tra cứu sản phẩm',SUPPORT:'Nhắn hỗ trợ'};
      $('#presence').textContent=t?[label(t),action[t.activity],age(t)].filter(Boolean).join(' · '):'';
      showPending(threads.filter(x=>x.pending).length);
      $('#guestCard').hidden=!t?.guest;
      $('.feedLegend').textContent=t?.guest?'Tin nhắn trước khi đăng nhập':'10 lượt tra cứu gần nhất trong 24 giờ và tin nhắn hỗ trợ';
      if(t?.guest){
        $('#guestIdentity').textContent=(t.handle?'@'+t.handle+' · ':'')+'Telegram ID · '+t.telegram_id;
        $('#guestDate').textContent='Mở bot · '+new Date(t.started_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
        $('#guestStatus').textContent=t.pending?'Đang chờ duyệt':t.retry?'Chưa xác nhận được việc gửi mật khẩu':'Tài khoản · '+t.member_name;
        const approval=$('#approveGuest');
        approval.hidden=!(t.pending||t.retry)||!!t.signing_in||!!t.agent&&!mine(t);
        approval.textContent=t.retry?'Cấp mật khẩu mới và gửi lại':'Duyệt và cấp tài khoản';
      }
      $('#context').hidden=!t?.product&&!t?.missed;
      $('#context').classList.toggle('missing',!!t?.missed);
      $('#context').textContent=t?.missed?'Không có kết quả cho “'+t.keyword+'” · Bạn có thể gửi tin để hỗ trợ.':
        t?.product?'Sản phẩm gần nhất · '+t.product+(t.sku?' ('+t.sku+')':''):'';
      const feed=$('#feed'),bottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<45;
      cursor=r.cursor;
      if(r.messages){
        last=r.messages.at(-1)?.id??null;
        feed.innerHTML=transcript(r.messages,r.lookups||[])||
          '<p>'+(t?.guest?'Bạn có thể chào khách ngay, không cần đợi khách đăng nhập.':t?'Chưa có tra cứu hay tin hỗ trợ trong thời gian lưu.':'Chọn một khách để xem phiên và hỗ trợ.')+'</p>';
        if(changed||bottom)feed.scrollTop=feed.scrollHeight;
      }
      end.hidden=!t||!mine(t);
      end.textContent=t?.guest?'Kết thúc chat':'Trả lại cho bot';
      $('#answer').hidden=!t?.available||!!t.agent&&!mine(t);
      updateComposer();
      send.textContent=t&&mine(t)?'Gửi tin':'Nhắn bằng bot';
      $('#retention').textContent='Giữ tối đa 100 tin trong '+r.days+' ngày';
      $('#chatHint').textContent=!t?'':t.signing_in?'Khách đang đăng nhập. Hộp thư tạm ngừng nhận tin.':!t.available?'Chỉ đọc. Khách đã rời phiên hoặc chưa đăng nhập.':
        t.guest&&!t.agent?'Nhắn trực tiếp bằng bot. Khách chỉ có thể tra cứu sau khi đăng nhập.':
        t.guest&&mine(t)?'Khách có thể trả lời bằng chữ hoặc ảnh. Không yêu cầu khách gửi mật khẩu hoặc OTP.':
        mine(t)?'Bạn đang nhắn bằng bot. Khách có thể gửi chữ hoặc ảnh. Bot tra cứu lại khi khách gõ /start hoặc sau 15 phút không có tin nhắn.':
        t.agent?'Nhân viên '+t.agent+' đang hỗ trợ khách này.':
        'Khách nhận đúng nội dung bạn gửi từ bot, không cần bấm yêu cầu hỗ trợ. Tin đầu tiên tạm dừng tra cứu tự động.';
    }catch(error){
      if(current())$('#syncState').textContent='Chưa đồng bộ được. Đang thử lại…';
      throw error;
    }finally{busy=false}
  }
  $('#threads').onclick=run(async e=>{
    const id=Number(e.target.closest('[data-thread]')?.dataset.thread);
    if(!id||id===selected?.id||busy||sending)return;
    if((input.value||attachment.attached||attachment.busy)&&!confirm('Bỏ nội dung đang soạn và ảnh đính kèm?'))return;
    await refresh(id);
  });
  bind('#approveGuest',async()=>{
    const t=selected;
    if(!t?.guest||(!t.pending&&!t.retry)||busy||sending)return;
    const action=t.retry?'Tạo mật khẩu mới, vô hiệu mật khẩu cũ và gửi lại':'Duyệt và gửi tài khoản qua bot';
    const identity=t.username+(t.handle?' (@'+t.handle+')':'');
    if(!confirm(action+' cho '+identity+'?\nTelegram ID · '+t.telegram_id+'\nHãy xác minh đúng người trước khi tiếp tục.'))return;
    sending=true;
    $('#approveGuest').disabled=true;
    try{
      const result=await api('approve-guest',{id:t.id,confirmId:String(t.telegram_id),retry:!!t.retry});
      if(!current())return;
      // Keep the same customer selected when approval removes them from the pending queue.
      if($('#queue').value==='new')$('#queue').value='guest';
      note(data.demo?'Mô phỏng duyệt thành công. Không gửi tin thật.':result.delivered?
        'Đã gửi thông tin đăng nhập cho '+identity+'.':'Đã cấp tài khoản. Chưa xác nhận được việc gửi. Kiểm tra với khách trước khi cấp lại.');
    }finally{
      sending=false;
      if(current()){$('#approveGuest').disabled=false;await refresh(t.id)}
    }
  });
  async function submit(path){
    if(!selected||sending)return;
    if(busy)return note('Đang đồng bộ, vui lòng bấm lại sau giây lát.');
    const {id,live_id:liveId}=selected;
    if(path==='release'&&!confirm('Kết thúc hỗ trợ cho '+selected.username+'?'))return;
    if(path==='reply'&&send.disabled)return;
    sending=input.disabled=send.disabled=end.disabled=true;
    try{
      const result=await api(path,{id,liveId,last,...(path==='reply'?{body:input.value,photo:attachment.payload()[0]}:{})});
      input.value='';attachment.clear();
      if(path==='release')note(result.notified?'Đã trả lại cho bot.':'Đã trả lại cho bot. Chưa gửi được thông báo kết thúc.');
    }finally{
      sending=input.disabled=end.disabled=false;
      updateComposer();
      await refresh(id);
      if(current()&&path==='reply'){input.focus();$('#feed').scrollTop=$('#feed').scrollHeight}
    }
  }
  $('#answer').onsubmit=run(e=>{e.preventDefault();return submit('reply')});
  bind('#release',()=>submit('release'));
  bind('#sync',()=>{cursor=undefined;return refresh()});
  run(()=>refresh())();
  const timer=setInterval(()=>{
    if(!current()){clearInterval(timer);return}
    if(!document.hidden)refresh().catch(()=>{});
  },5000);
}
function listControls(host,admins,fetchRows,paint){
  const bar=document.createElement('div');
  bar.className='buttons';
  bar.innerHTML='<input type="search" placeholder="'+(admins?'Tìm ID quản trị':'Tìm tên đăng nhập, ID hoặc tên Telegram')+'"><select class="inline"><option value="">Mọi trạng thái</option><option value="1">Hoạt động</option><option value="0">Đã khóa</option></select>'+
    (admins?'<select class="inline"><option value="">Mọi vai trò</option>'+roleOptions('')+'</select>':'')+
    '<button aria-label="Trang trước">‹ Trước</button><small></small><button aria-label="Trang sau">Sau ›</button>';
  host.before(bar);
  const [prev,next]=bar.querySelectorAll('button'),[active,role]=bar.querySelectorAll('select');
  const input=bar.querySelector('input');
  let page=1,serial=0,delay;
  async function read(n=1){
    const ticket=++serial;
    const result=await fetchRows({page:n,active:active.value,role:role?.value,q:input.value.trim()});
    if(ticket!==serial||!bar.isConnected)return;
    page=result.page;
    const pages=Math.ceil(result.total/10)||1;
    prev.disabled=page<=1;next.disabled=page>=pages;
    bar.querySelector('small').textContent='Trang '+page+' / '+pages+' · '+result.total+' tài khoản';
    paint(result.rows);
  }
  input.oninput=()=>{clearTimeout(delay);delay=setTimeout(run(()=>read()),220)};
  bar.onchange=run(()=>read());prev.onclick=run(()=>read(page-1));next.onclick=run(()=>read(page+1));
  run(()=>read())();
  return ()=>read(page);
}
function operatorList(list){
  const host=$('#accounts .scroll');
  const rows=[...host.querySelectorAll('tr[data-id]')];
  listControls(host,true,async({page,active,role,q})=>{
    const found=list.users.filter(u=>(!active||String(u.active)===active)&&(!role||u.role===role)&&String(u.id).includes(q));
    return {rows:found.slice((page-1)*10,page*10),page,total:found.length};
  },found=>rows.forEach(r=>r.hidden=!found.some(u=>u.id===Number(r.dataset.id))));
}
function memberList(){
  const box=$('#people');
  box.innerHTML='<section class="panel"><h2>Thành viên Telegram</h2><div class="scroll"></div></section>';
  const host=box.querySelector('.scroll');
  let members=[];
  const refresh=listControls(host,false,d=>api('members',d),rows=>{
    members=rows;
    host.innerHTML='<table><tr><th>Tài khoản</th><th>ID Telegram</th><th>Trạng thái</th><th>Thao tác</th></tr>'+
      rows.map((m,i)=>'<tr><td>'+esc(m.username)+'</td><td>'+esc(m.telegram_user_id||'—')+'</td><td>'+(m.is_active?'Hoạt động':'Đã khóa')+'</td><td><button data-member="'+i+'">'+(m.is_active?'Khóa':'Mở khóa')+'</button> '+(owner()?'<button class="danger" data-delete="'+i+'">Xóa</button>':'')+'</td></tr>').join('')+'</table>'+(rows.length?'':'<p>Không có tài khoản phù hợp.</p>');
  });
  host.onclick=run(async e=>{
    const target=members[e.target.dataset.delete];
    if(target){
      const username=prompt('Xóa vĩnh viễn tài khoản, phiên, lịch sử truy cập, danh sách theo dõi và chat. Gõ '+target.username+' để xác nhận.');
      if(username===null)return;
      if(username!==target.username)throw Error('Tên xác nhận không khớp.');
      await api('delete-member',{id:target.id,username});await refresh();note('Đã xóa thành viên.');return;
    }
    const m=members[e.target.dataset.member];
    if(!m||!confirm('Đổi trạng thái của '+m.username+'?'))return;
    await api('member',{username:m.username,active:!m.is_active});await refresh();
  });
}
