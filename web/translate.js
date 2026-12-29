import {intro} from './intro.js';

const pair={sourceLanguage:'vi',targetLanguage:'en'};
let engine;
function translator(status){
  if(!globalThis.Translator)throw Error('Mở bằng Chrome trên máy tính tại localhost hoặc HTTPS để dịch, hoặc sửa English thủ công.');
  if(!engine){
    engine=globalThis.Translator.create({...pair,monitor(m){
      m.addEventListener('downloadprogress',e=>status('Đang tải gói dịch Việt → Anh · '+Math.round(e.loaded*100)+'%'));
    }}).catch(error=>{engine=null;throw error});
  }
  return engine;
}

// Translate only prose. Do not pass identifiers, addresses and emoji through the model.
const keep=/(Nhật Linh Group|https?:\/\/\S+|[\w.+-]+@[\w.-]+|@[\w.]+|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*|(?<![\p{L}\d])(?:[A-Za-z0-9._+/-]*\d[A-Za-z0-9._+/-]*(?:[ \t]?(?:GB|GiB|TB|MB|MHz|GHz|W|V|mm|cm)\b)?|[A-Z]{2,}(?:[-_/][A-Z]+)*)(?![\p{L}\d]))/gu;

export async function translateBody(source,products,translate){
  const vi=intro(['[Tên sản phẩm]'],'vi').split('\n');
  const en=intro(['[Product name]'],'en').split('\n');
  const known=new Map(vi.map((line,i)=>[line,en[i]]));
  for(const [name,label] of products)known.set(name,label);
  const output=[];
  for(const line of source.split('\n')){
    if(known.has(line.trim())){
      output.push(line.replace(line.trim(),()=>known.get(line.trim())));
      continue;
    }
    const parts=line.split(keep);
    for(let i=0;i<parts.length;i+=2){
      const raw=parts[i],body=raw.trim();
      if(!/\p{L}/u.test(body))continue;
      const translated=(await translate(body)).trim();
      if(!translated)throw Error('Bản dịch trống. Hãy thử lại.');
      parts[i]=raw.replace(body,()=>translated);
    }
    output.push(parts.join(''));
  }
  return output.join('\n');
}

export function wireTranslation({msg,en,auto,again,status,preview,products,display}){
  let revision=0,timer,edited=false,lastSource=msg.value;
  const hint=text=>{status.textContent=text};
  function cancel(){
    clearTimeout(timer);
    again.textContent='Dịch lại';
    again.onclick=request;
    revision++;
  }
  function manual(){
    cancel();
    auto.checked=false;
    display(false);
    hint('Đang sửa tay. Bấm Dịch lại để thay bản English bằng bản dịch mới.');
  }
  async function run(){
    cancel();
    const id=revision,source=msg.value;
    const current=()=>id===revision&&msg.isConnected&&source===msg.value;
    const progress=text=>{if(current())hint(text)};
    if(!source.trim()){display(false);hint('Nhập nội dung tiếng Việt.');return}
    display(true);
    progress('Đang dịch…');
    try{
      const result=await translateBody(source,products,async text=>{
        if(!current())throw Error();
        const model=await translator(progress);
        if(!current())throw Error();
        return model.translate(text);
      });
      if(!current())return;
      en.value=result;
      lastSource=source;
      edited=false;
      preview.value='en';
      hint('Đã cập nhật bản tiếng Anh. Kiểm tra tên và thông số trước khi lưu.');
      display(false);
    }catch(error){
      if(!current())return;
      display(true);
      hint(error.name==='NotAllowedError'?'Bấm Dịch lại để tải gói dịch.':
        'Chưa dịch được. Bấm Dịch lại trong Chrome hoặc tắt tự dịch và kiểm tra bản English.');
    }
  }
  function request(){
    if(edited&&!confirm('Thay phần tiếng Anh bạn đã sửa bằng bản dịch mới?')){
      auto.checked=false;return;
    }
    auto.checked=true;
    run();
  }
  auto.onchange=()=>auto.checked?request():manual();
  again.onclick=request;
  en.oninput=()=>{edited=true;preview.value='en';manual()};
  msg.oninput=()=>{
    cancel();
    preview.value='vi';
    if(!auto.checked){display(false);hint('Tiếng Việt đã thay đổi. Kiểm tra lại bản English.');return}
    if(msg.value===lastSource&&!edited){display(false);hint('Bản tiếng Anh đã khớp với mẫu.');return}
    display(true);
    hint('Đang chờ bạn nhập xong…');
    timer=setTimeout(run,650);
  };
  if(!globalThis.Translator){
    auto.checked=false;
    hint('Trình duyệt chưa hỗ trợ dịch trên máy. Dùng Chrome trên máy tính tại localhost hoặc HTTPS, hoặc sửa English thủ công.');
  }else{
    hint('Dịch trên máy sau khi bạn ngừng nhập. Lần đầu có thể cần tải gói Việt → Anh.');
    globalThis.Translator.availability?.(pair)?.then(state=>{
      if(revision||!msg.isConnected)return;
      if(state==='unavailable'){
        auto.checked=false;
        hint('Chưa có gói dịch phù hợp trên thiết bị. Bạn có thể sửa English thủ công.');
      }else if(state==='downloadable'&&!engine){
        again.textContent='Tải gói dịch';
        again.onclick=()=>{
          again.textContent='Dịch lại';
          again.onclick=request;
          if(edited||msg.value!==lastSource){request();return}
          const id=revision;
          const progress=text=>{if(id===revision&&msg.isConnected)hint(text)};
          progress('Đang chuẩn bị gói dịch…');
          try{translator(progress).then(()=>progress('Đã sẵn sàng dịch trên máy.'),()=>progress('Không tải được gói dịch. Thử lại sau.'))}
          catch{progress('Không tải được gói dịch.')}
        };
      }
    }).catch(()=>{});
  }
}
