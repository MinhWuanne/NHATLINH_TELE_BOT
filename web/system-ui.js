const gb=n=>(n/1073741824).toLocaleString('vi-VN',{maximumFractionDigits:1});
const dt=n=>new Date(n).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
function duration(s){
  const min=Math.floor(s/60);
  return (min>=1440?Math.floor(min/1440)+' ngày ':'')+Math.floor(min/60)%24+' giờ '+min%60+' phút';
}
function meter(title,pct,detail){
  return '<div class="sysMeter"><small>'+title+'</small><strong>'+(pct==null?'—':pct+'%')+'</strong>'+
    (pct==null?'':'<progress max="100" value="'+pct+'" aria-label="'+title+'"></progress>')+
    '<small>'+detail+'</small></div>';
}
export function renderSystem({host,api,esc,note,owner,demo,health}){
  host.innerHTML='<section class="panel"><div class="sysRead" aria-live="polite">Đang đọc máy chủ…</div><div class="buttons sysActs"></div></section>';
  const view=host.firstChild.firstChild,actions=host.querySelector('.sysActs');
  if(owner)actions.innerHTML='<button class="primary" data-op="daily" hidden>Bật sao lưu tự động</button><button data-op="backup">Sao lưu ngay</button><button data-op="restart">Khởi động lại hai bot</button><button data-op="check-version">Kiểm tra cập nhật</button><button data-op="history">Xem nhật ký</button><button data-op="accounts">Quản lý thiết bị</button>';
  let active=false,busy=false,last;
  const disable=()=>actions.querySelectorAll('button').forEach(b=>{
    const op=b.dataset.op;
    if(op==='daily'){
      b.hidden=!last?.backup.canToggle;
      b.textContent=last?.backup.enabled?'Tắt sao lưu tự động':'Bật sao lưu tự động';
    }
    b.disabled=busy||!last||demo||(op==='daily'&&last.backup.busy)||(op==='backup'&&(!last.backup.enabled||last.backup.busy))||
      (op==='restart'&&!last.poll.client&&!last.poll.admin);
  });
  async function refresh(){
    if(!host.isConnected){clearInterval(timer);return}
    if(active||document.hidden)return;
    active=true;
    try{
      const x=await api('operations');
      if(!host.isConnected)return;
      last=x;
      const b=x.backup,local=x.origin.startsWith('http:');
      const storage=(title,arr)=>arr?meter(title,Math.round(100*arr[0]/arr[1]),gb(arr[0])+' / '+gb(arr[1])+' GB'):meter(title,null,'Chưa đọc được');
      const line=(title,value,good)=>'<div class="sysLine"><span>'+title+'</span><b class="'+(good?'sysOk':'sysMuted')+'">'+esc(value)+'</b></div>';
      function bot(name,key){
        const age=x.poll[key]?Math.max(0,Math.floor((x.time-x.poll[key])/1000)):null;
        return line(name,demo?'Mô phỏng':age===null?'Chưa có phản hồi':age<35?'Đang chạy · '+age+' giây trước':'Phản hồi cuối '+dt(x.poll[key]),age!==null&&age<35);
      }
      view.innerHTML='<div class="row"><h2>Máy chủ '+(demo?'· Bản thử':'')+'</h2><small>Cập nhật '+dt(x.time)+' · '+esc(x.release||'Bản cài cục bộ')+'</small></div>'+
        '<div class="sysMeters">'+meter('CPU',x.cpu,'Toàn máy')+storage('RAM',x.ram)+storage('Ổ ứng dụng',x.disk)+'</div>'+
        '<div class="sysGrid"><div>'+line('Web Admin',duration(x.app),true)+line('Máy chủ đã bật',duration(x.uptime),true)+
        line('MySQL',demo?'Dữ liệu mẫu':'Đã kết nối · '+x.db+' ms',!demo)+
        line('API MISA','Chưa tích hợp trực tiếp',false)+
        bot('Bot khách hàng','client')+bot('Bot quản trị','admin')+'</div><div>'+
        line('Phạm vi',local?'Chỉ máy chủ':'LAN · '+x.net,true)+line('Địa chỉ',x.origin,true)+
        line('Chạy qua tác vụ Windows',x.scheduled?'Có':'Chưa ghi nhận',x.scheduled)+
        line('Sao lưu lúc 02:00',b.busy?'Đang sao lưu':b.enabled?'Bật · giữ 14 bản':'Chưa cấu hình',b.enabled&&!b.error)+
        line('Bản gần nhất',b.last?dt(b.last.time)+' · '+Math.ceil(b.last.size/1024)+' KB':'Chưa có',b.last&&x.time-b.last.time<90000000)+'</div></div>'+
        (owner&&!demo?'<div class="officeSetup"><div><h3>Mạng trên máy chủ</h3>'+
          (x.interfaces.map(n=>'<p><b>'+esc(n.name)+'</b> · '+esc(n.address)+'<br><small>Dải mạng '+esc(n.subnet)+'</small></p>').join('')||'Chưa tìm thấy IPv4 nội bộ.')+
          '<small>Địa chỉ trên card mạng không tự mở quyền truy cập.</small></div>'+
          '<div><h3>Sao lưu dữ liệu</h3><p>'+esc(b.folder||'Chưa có thư mục hợp lệ')+'</p><small>'+
          (b.configured?'Lịch do NL_BACKUP_DIR quản lý.':b.canToggle?'Lưu trên máy chủ lúc 02:00 giờ Việt Nam. Giữ 14 bản gần nhất.':'Kiểm tra cấu hình MySQL cục bộ.')+
          '</small></div></div>':'')+
        (b.error?'<p class="danger">'+esc(b.error)+'</p>':'')+
        '<small>'+(local?'Đồng nghiệp chưa thể mở địa chỉ này từ máy khác.':'Chỉ cho phép mạng đã khai báo và trình duyệt đã ghép. Tách Wi-Fi khách trên router.')+' Trạng thái bot dựa trên phản hồi Telegram tại máy này.</small>';
    }catch{last=null;view.textContent='Không đọc được trạng thái. Kiểm tra kết nối Web Admin và MySQL.'}
    finally{active=false;disable()}
  }
  actions.onclick=async e=>{
    const op=e.target.dataset.op;
    if(!op||busy||demo)return;
    if(op==='history'||op==='accounts'){document.getElementById(op)?.scrollIntoView();return}
    if(op==='daily'){
      const daily=!last.backup.enabled;
      const info=daily?'Tạo bản sao đầu tiên và bật lịch 02:00 hằng ngày? Bản SQL nén chứa dữ liệu khách hàng, chưa mã hóa. Chỉ tiếp tục nếu thư mục này riêng tư.':'Tắt lịch tự động? Các bản đã lưu vẫn được giữ lại.';
      if(!confirm(info+'\n'+last.backup.folder))return;
      busy=true;disable();
      try{
        const result=await api('backup',{daily});
        note(result.enabled?'Đã tạo bản sao và bật lịch 02:00.':'Đã tắt lịch sao lưu.');
      }catch(err){note(err.message)}
      finally{busy=false;disable();await refresh()}
      return;
    }
    if(op==='check-version'){
      busy=true;disable();
      try{
        const v=await api(op);
        note((v.current?'Đã khớp GitHub · ':'Nhánh trên GitHub khác bản hiện tại · ')+v.revision);
      }catch(err){note(err.message)}
      finally{busy=false;disable()}
      return;
    }
    if(!confirm(op==='backup'?'Sao lưu MySQL vào thư mục đã cấu hình?':'Hai bot sẽ ngắt kết nối trong thời gian ngắn. Tiếp tục?'))return;
    busy=true;disable();
    try{
      await api(op);
      note(op==='backup'?'Đã lưu bản sao trên máy chủ.':'Đang khởi động lại hai bot.');
      await health();
    }catch(err){note(err.message)}
    finally{busy=false;await refresh()}
  };
  const timer=setInterval(refresh,10000);
  disable();refresh();
}
