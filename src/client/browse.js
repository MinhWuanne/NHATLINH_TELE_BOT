import {catalogText,partNumber,productName,productRow} from './product-label.js';
import {createHash} from 'node:crypto';
import {Markup} from 'telegraf';
import {tr} from '../services/client-language.js';
import {families,profile} from '../shared/catalog-profile.js';
import {button,homeButton} from './screens.js';

const pairs=buttons=>Array.from({length:Math.ceil(buttons.length/2)},(_,i)=>buttons.slice(i*2,i*2+2));
const fieldNames={type:['Phân loại','Type'],size:['Dung lượng','Capacity'],brand:['Hãng','Brand'],stock:['Còn hàng','In stock']};
const fields=Object.keys(fieldNames);
// Stable across refreshes, even if a product disappears or moves in the sort order.
const token=(key,value)=>fields.indexOf(key)+createHash('sha256').update(String(value)).digest('base64url').slice(0,6);
const action=(path,mode='m',page=0)=>'nl:'+path+':'+mode+':'+page;
const screen=(text,rows)=>({text,keyboard:Markup.inlineKeyboard(rows)});
const shorten=(s,n)=>Array.from(s).length>n?Array.from(s).slice(0,n-1).join('')+'…':s;
const available=p=>Number(p.is_initialized)!==1?'⚪':Number(p.quantity_available)>0?'🟢':'🔴';

function navigation(ctx,path,mode,index,length,limit){
  if(length<=limit)return [];
  const nav=[];
  if(index)nav.push(button(tr(ctx,'‹ Trước','‹ Prev'),action(path,mode,index-1)));
  nav.push(button((index+1)+' / '+Math.ceil(length/limit),'client:noop'));
  if((index+1)*limit<length)nav.push(button(tr(ctx,'Sau ›','Next ›'),action(path,mode,index+1)));
  return [nav];
}

export function browse(ctx,products,data='nl::m:0',pageSize=5){
  const [,path,mode,raw]=data.split(':');
  const [kind,...tokens]=path.split('.');
  const name=k=>tr(ctx,...families[k]);
  const rows=products.map(product=>({product,...profile(product)}));
  const root=notice=>{
    const counts=new Map();
    for(const r of rows)counts.set(r.kind,(counts.get(r.kind)||0)+1);
    const buttons=Object.keys(families).filter(k=>counts.has(k))
      .map(k=>button(name(k)+' · '+counts.get(k),action(k)));
    return screen((notice?notice+'\n\n':'')+tr(ctx,'Danh mục','Categories')+' · '+rows.length+
      '\n'+tr(ctx,'Chọn nhóm hàng để lọc sản phẩm.','Choose a group to filter products.'),[
      ...pairs(buttons),[button(tr(ctx,'Danh mục gốc','Original categories'),'client:tree'),
      button(tr(ctx,'Tìm kiếm','Search'),'client:search')],homeButton(ctx)]);
  };
  if(!kind)return root();
  const expired=()=>root(tr(ctx,'Bộ lọc đã thay đổi. Mời chọn lại.','Filters changed. Please select again.'));
  let selection=rows.filter(r=>r.kind===kind);
  if(!selection.length||tokens.length>fields.length)return expired();
  const trail=[name(kind)],used=new Set();
  const label=k=>{
    if(k==='type'){
      if(['ssd','hdd','drive'].includes(kind))return tr(ctx,'Giao tiếp','Interface');
      if(kind==='ram')return tr(ctx,'Thế hệ','Generation');
      if(kind==='soft')return tr(ctx,'Dòng phần mềm','Product line');
    }
    return tr(ctx,...fieldNames[k]);
  };
  const display=(k,v)=>k==='type'?catalogText(ctx,v):v;
  const options=k=>{
    const map=new Map();
    for(const r of selection)if(r[k])map.set(r[k],(map.get(r[k])||0)+1);
    return [...map].sort(([a],[b])=>k==='size'?gb(a)-gb(b):String(a).localeCompare(String(b),'vi',{numeric:true}));
  };
  function gb(v){return parseFloat(v)*(v.endsWith('TB')?1000:1)}
  for(const t of tokens){
    const field=fields[Number(t[0])];
    if(!field||used.has(field))return expired();
    const matches=options(field).filter(([v])=>token(field,v)===t);
    if(matches.length!==1)return expired();
    const value=matches[0][0];
    used.add(field);
    trail.push(field==='stock'?label(field):display(field,value));
    selection=selection.filter(r=>r[field]===value);
  }
  const count=selection.length;
  const title=trail.join(' › ')+' · '+count;
  const back=target=>[button(tr(ctx,'« Quay lại','« Back'),target),...homeButton(ctx)];
  const add=(k,v)=>action(path+'.'+token(k,v));
  const current=limit=>Math.min(Math.max(0,Math.floor(Number(raw)||0)),Math.ceil(count/limit)-1);
  if(mode==='l'){
    const index=current(pageSize),offset=index*pageSize;
    const lines=[title,tr(ctx,'Chọn sản phẩm bên dưới.','Choose a product below.')];
    const picks=selection.slice(offset,offset+pageSize).map(({product:p},i)=>{
      const no=offset+i+1;
      lines.push('\n'+no+'. '+available(p)+' '+productRow(ctx,p));
      const code=partNumber(p)||p.model||productName(ctx,p);
      return button(no+' · '+shorten(code,17),'ni:'+p.id+':'+path+':'+index);
    });
    return screen(lines.join('\n'),[...pairs(picks),...navigation(ctx,path,mode,index,count,pageSize),back(action(path))]);
  }
  const field=fields.find(k=>k===mode);
  if(field&&!used.has(field)&&field!=='stock'){
    const list=options(field),limit=10;
    if(!list.length)return expired();
    const index=Math.min(current(limit),Math.ceil(list.length/limit)-1);
    const picks=list.slice(index*limit,(index+1)*limit).map(([v,n])=>button(shorten(display(field,v),16)+' · '+n,add(field,v)));
    return screen(title+'\n'+label(field),[...pairs(picks),...navigation(ctx,path,mode,index,list.length,limit),back(action(path))]);
  }
  const picks=[];
  for(const k of fields){
    if(used.has(k))continue;
    const choices=options(k);
    if(!choices.length)continue;
    if(k==='stock')picks.push(button('🟢 '+label(k)+' · '+choices[0][1],add(k,true)));
    else if(choices.length>1||choices[0][1]<count)picks.push(button(label(k),action(path,k)));
    else trail.push(String(display(k,choices[0][0])));
  }
  const parent=tokens.length?path.slice(0,path.lastIndexOf('.')):'';
  return screen(trail.join(' › ')+'\n'+count+tr(ctx,' sản phẩm',' products'),[
    ...pairs(picks),[button(tr(ctx,'Xem sản phẩm','Show products')+' · '+count,action(path,'l'))],
    ...(tokens.length?[[button(tr(ctx,'Xóa bộ lọc','Reset filters'),action(kind))]]:[]),back(action(parent))]);
}
