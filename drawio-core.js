'use strict';
window.StepNoteDrawio=(()=>{
 const MAX=12*1024*1024,MAX_NODES=250,MAX_EDGES=600;
 const num=(x,d=0)=>Number.isFinite(Number(x))?Math.max(-100000,Math.min(100000,Number(x))):d;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const point=(x,y)=>({x:num(x),y:num(y)});
 function plain(value){return String(value||'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<br\s*\/?\s*>|<\/(?:div|p|li|tr)>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(_,a)=>{if(a[0]==='#'){const n=a[1].toLowerCase()==='x'?parseInt(a.slice(2),16):parseInt(a.slice(1),10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}return({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[a.toLowerCase()]||'';}).replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,1600);}
 function style(raw){const out={};for(const token of String(raw||'').split(';')){const i=token.indexOf('=');if(i<0)out[token]='1';else out[token.slice(0,i)]=token.slice(i+1);}return out;}
 function infer(label,raw=''){
  const s=(label+' '+raw).toLowerCase();
  if(/firewall|fortigate|fortinet|paloalto|palo alto|ファイア|ファイヤ|(?:^|[\s_\-/])fw(?:[\s_\-/\d]|$)|sophos|net.?screen|\butm\b/.test(s))return'firewall';
  if(/load.?balanc|big.?ip|\bf5\b|ロードバランサ|\balb\b|\bnlb\b/.test(s))return'loadbalancer';
  if(/switch|スイッチ|(?:^|[^a-z])l[23][-_ ]?(?:sw|switch|[-_]?\d)|\bl[23]\b|(?:^|[^a-z])sw[-_\d]|catalyst|\bc9[23]\d\d/.test(s))return'switch';
  if(/router|ルータ|ルーター|\brtx\s?\d|\byamaha\b|(?:^|[\s_-])rt[-_\d]|\bisr\d/.test(s))return'router';
  if(/printer|プリンタ|複合機|apeos|bizhub/.test(s))return'printer';
  if(/access.?point|アクセスポイント|無線ap|wi-?fi|wifi|(?:^|[\s_\-/])ap(?:[-_\d\s]|$)/.test(s))return'ap';
  if(/laptop|notebook|ノートpc|ノートパソコン/.test(s))return'laptop';
  if(/storage|ストレージ|\bnas\b|\bsan\b|fileserver|file.?server|ファイルサーバ/.test(s))return'storage';
  if(/server|サーバ|\bad[1-9]\b|\bdc[1-9]\b|domain.?controller|esxi|vmware|hyper-v|database|データベース/.test(s))return'server';
  if(/workstation|desktop|端末|パソコン|クライアント|(?:^|[^a-z])pc(?:[^a-z]|$)|computer/.test(s))return'pc';
  if(/internet|インターネット|cloud|クラウド|\baws\b|azure|\bgcp\b|\bwan\b|閉域|回線|smartvpn|sd-?wan|vpn/.test(s))return'cloud';
  if(/subnet|vlan|サブネット|セグメント|\b\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}\b/.test(s))return'network';
  return'unknown';
 }
 function xml(value){if(value.length>MAX||/<!DOCTYPE|<!ENTITY/i.test(value))throw Error('対応していないXML、またはサイズが大きすぎるファイルです。');const d=new DOMParser().parseFromString(value,'application/xml');if(d.querySelector('parsererror'))throw Error('draw.ioのXMLを読み取れません。元のdraw.ioファイルを選んでください。');return d;}
 async function inflate(value){try{const bytes=Uint8Array.from(atob(value.replace(/\s/g,'')),c=>c.charCodeAt(0));const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let size=0,parts=[];while(true){const{done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX){await reader.cancel();throw Error('limit');}parts.push(value);}const all=new Uint8Array(size);let p=0;for(const a of parts){all.set(a,p);p+=a.length;}return decodeURIComponent(new TextDecoder('utf-8',{fatal:true}).decode(all));}catch(e){throw Error('圧縮されたページを展開できません。draw.ioで「圧縮」を外してXMLを書き出し、読み込んでください。');}}
 async function parse(value,name='ネットワーク図'){
  if(typeof value!=='string'||value.length>MAX)throw Error('12MB以下のdraw.io / XMLファイルを選んでください。');let d=xml(value.trim());
  if(d.documentElement.localName==='svg'){const content=d.documentElement.getAttribute('content');if(!content)throw Error('編集データが入っていないSVGです。.drawioファイルを選んでください。');d=xml(content);}
  let pages=[];if(d.documentElement.localName==='mxGraphModel')pages=[{el:d.documentElement,name}];else if(d.documentElement.localName==='mxfile'){
   const entries=[...d.documentElement.children].filter(e=>e.localName==='diagram');if(!entries.length||entries.length>20)throw Error('1～20ページのdraw.ioファイルに対応しています。');
   for(const [i,el]of entries.entries()){let model=[...el.children].find(e=>e.localName==='mxGraphModel');if(!model){let text=el.textContent.trim();if(text.startsWith('<'))model=xml(text).documentElement;else model=xml(await inflate(text)).documentElement;}if(model.localName!=='mxGraphModel')throw Error(`${i+1}ページの図の形式を読み取れません。`);pages.push({el:model,name:plain(el.getAttribute('name'))||`ページ ${i+1}`});}
  }else throw Error('draw.io / mxGraphModel形式のXMLファイルを選んでください。');
  const out=[];let skipped=0;for(const [i,p]of pages.entries()){try{out.push(graph(p.el,p.name||`${name} ${i+1}`));}catch(e){if(e.message==='図形がないページです。')skipped++;else throw e;}}if(!out.length)throw Error('図形がないファイルです。');if(skipped)for(const g of out)g.warnings.push(`空のページ${skipped}枚を除外しました。`);return out;
 }
 function graph(model,name){
  const root=[...model.children].find(e=>e.localName==='root');if(!root)throw Error('図のroot要素がありません。');const records=new Map(),warnings=[];
  for(const entry of root.children){const c=entry.localName==='mxCell'?entry:[...entry.children].find(e=>e.localName==='mxCell');if(!c)continue;const id=entry.getAttribute('id')||c.getAttribute('id');if(!id)continue;if(records.has(id))throw Error('同じIDの図形が含まれています。');const g=[...c.children].find(e=>e.localName==='mxGeometry');const data=Object.fromEntries([...entry.attributes].map(a=>[a.name,a.value]));const label=plain(entry===c?c.getAttribute('value'):(data.label||data.value||c.getAttribute('value')));const s=style(c.getAttribute('style'));records.set(id,{id,parent:c.getAttribute('parent'),edge:c.getAttribute('edge')==='1',vertex:c.getAttribute('vertex')==='1',label,s,raw:c.getAttribute('style')||'',data,g,x:num(g?.getAttribute('x')),y:num(g?.getAttribute('y')),w:num(g?.getAttribute('width'),120)||120,h:num(g?.getAttribute('height'),60)||60,relative:g?.getAttribute('relative')==='1',source:c.getAttribute('source'),target:c.getAttribute('target'),hidden:c.getAttribute('visible')==='0'});}
  if(records.size>2000)throw Error('図形が多すぎます。ページを分けてください。');
  const children=id=>[...records.values()].filter(c=>c.parent===id&&c.vertex);
  for(const r of records.values())r.port=r.vertex&&r.relative&&records.get(r.parent)?.vertex&&r.w<=40&&r.h<=40;
  for(const r of records.values())r.group=r.vertex&&!r.port&&(r.s.group==='1'||r.s.container==='1'||r.s.swimlane==='1'||r.s.shape==='swimlane'||children(r.id).some(c=>!c.port&&c.w>40&&c.h>32&&c.s.text!=='1'));
  function position(r,trail=new Set()) {if(r.pos)return r.pos;if(trail.has(r.id))throw Error('図形の入れ子が循環しています。');trail.add(r.id);const parent=records.get(r.parent);const p=parent?.vertex?position(parent,trail):{x:0,y:0};let x=r.x,y=r.y;if(r.relative&&parent?.vertex){x*=parent.w;y*=parent.h;}const off=[...(r.g?.children||[])].find(e=>e.localName==='mxPoint'&&e.getAttribute('as')==='offset');r.pos={x:p.x+x+num(off?.getAttribute('x')),y:p.y+y+num(off?.getAttribute('y'))};return r.pos;}
  function visible(r){const seen=new Set();while(r){if(r.hidden)return false;if(seen.has(r.id))throw Error('図形の入れ子が循環しています。');seen.add(r.id);r=records.get(r.parent);}return true;}
  const nodes=[];for(const r of records.values())if(r.vertex&&!r.port&&!records.get(r.parent)?.edge&&visible(r)){
   const p=position(r),parent=records.get(r.parent),isText=r.s.text==='1'||r.s.shape==='text'||r.s.strokeColor==='none'&&r.s.fillColor==='none'&&!r.s.shape&&r.w>2&&!r.group;
   const kind=r.group?'group':isText?'text':infer(r.label,r.raw+' '+Object.entries(r.data).filter(([k])=>!/^(id|label|value|link|tooltip)$/i.test(k)).map(([k,v])=>k+'='+v).join(' '));
   nodes.push({id:r.id,label:r.label,kind,autoKind:kind,parent:parent?.group?parent.id:null,x:p.x,y:p.y,w:Math.max(1,r.w),h:Math.max(1,r.h)});
  }
  const ids=new Set(nodes.map(n=>n.id)),edges=[];
  const terminal=id=>{const r=records.get(id);if(r?.port)return{node:ids.has(r.parent)?r.parent:null,label:r.label};return{node:ids.has(id)?id:null,label:''};};
  for(const r of records.values())if(r.edge&&visible(r)){
   const a=terminal(records.has(r.s.sourcePort)?r.s.sourcePort:r.source),b=terminal(records.has(r.s.targetPort)?r.s.targetPort:r.target),p=records.get(r.parent),offset=p?.vertex?position(p):{x:0,y:0};
   const pts=[];let start=null,end=null;for(const c of r.g?.children||[]){if(c.localName==='Array'&&c.getAttribute('as')==='points')for(const pt of c.children)pts.push(point(num(pt.getAttribute('x'))+offset.x,num(pt.getAttribute('y'))+offset.y));if(c.localName==='mxPoint'){const pt=point(num(c.getAttribute('x'))+offset.x,num(c.getAttribute('y'))+offset.y);if(c.getAttribute('as')==='sourcePoint')start=pt;if(c.getAttribute('as')==='targetPoint')end=pt;}}
   if(!a.label&&r.s.sourcePort&&!records.has(r.s.sourcePort))a.label=plain(r.s.sourcePort);if(!b.label&&r.s.targetPort&&!records.has(r.s.targetPort))b.label=plain(r.s.targetPort);
   const labels=[{text:r.label,at:.5}];if(a.label)labels.push({text:a.label,at:.15});if(b.label)labels.push({text:b.label,at:.85});
   for(const child of children(r.id))if(child.label&&visible(child))labels.push({text:child.label,at:Math.max(0,Math.min(1,(child.x+1)/2))});
   if(!a.node&&!start||!b.node&&!end){warnings.push(`接続「${r.label||r.id}」は接続先が指定されていないため、元ファイルの確認が必要です。`);}
   edges.push({id:r.id,source:a.node,target:b.node,start,end,points:pts,label:r.label,labels:labels.filter(l=>l.text),dashed:r.s.dashed==='1',color:/^#[a-f\d]{6}$/i.test(r.s.strokeColor)?r.s.strokeColor:'#7191b4',startArrow:!!r.s.startArrow&&r.s.startArrow!=='none',endArrow:!!r.s.endArrow&&r.s.endArrow!=='none'});
  }
  if(nodes.length>MAX_NODES||edges.length>MAX_EDGES)throw Error('1ページは図形250個、接続600本までです。');if(!nodes.length&&!edges.length)throw Error('図形がないページです。');return{format:'stepnote-network/v1',name:String(name).slice(0,120),nodes,edges,warnings,layout:'auto'};
 }
 function sanitise(input){
  if(!input)return null;if(input.format!=='stepnote-network/v1'||!Array.isArray(input.nodes)||!Array.isArray(input.edges)||input.nodes.length>MAX_NODES||input.edges.length>MAX_EDGES)throw Error('ネットワーク図の編集データが不正です。');
  const ids=new Set(),kinds=StepNoteNetworkIcons.kinds;
  const nodes=input.nodes.map(n=>{if(typeof n.id!=='string'||n.id.length>250||ids.has(n.id))throw Error('ネットワーク図のIDが不正です。');ids.add(n.id);return{id:n.id.slice(0,250),label:String(n.label||'').slice(0,1600),kind:kinds[n.kind]?n.kind:'unknown',autoKind:kinds[n.autoKind]?n.autoKind:'unknown',parent:typeof n.parent==='string'?n.parent.slice(0,250):null,x:num(n.x),y:num(n.y),w:Math.max(1,num(n.w,120)),h:Math.max(1,num(n.h,60))};});
  const edges=input.edges.map(e=>({id:String(e.id).slice(0,250),source:ids.has(e.source)?e.source:null,target:ids.has(e.target)?e.target:null,start:e.start?point(e.start.x,e.start.y):null,end:e.end?point(e.end.x,e.end.y):null,points:(Array.isArray(e.points)?e.points:[]).slice(0,200).map(p=>point(p.x,p.y)),label:String(e.label||'').slice(0,1600),labels:(Array.isArray(e.labels)?e.labels:[]).slice(0,30).map(l=>({text:String(l.text||'').slice(0,1600),at:Math.max(0,Math.min(1,num(l.at,.5)))})),color:/^#[a-f\d]{6}$/i.test(e.color)?e.color:'#7191b4',dashed:e.dashed===true,startArrow:e.startArrow===true,endArrow:e.endArrow===true}));
  const out={format:input.format,name:String(input.name||'ネットワーク図').slice(0,120),layout:input.layout==='original'?'original':'auto',positions:Object.fromEntries(Object.entries(input.positions||{}).filter(([id,p])=>ids.has(id)&&p&&Number.isFinite(p.x)&&Number.isFinite(p.y)).map(([id,p])=>[id,{x:num(p.x),y:num(p.y)}])),nodes,edges,warnings:(Array.isArray(input.warnings)?input.warnings:[]).slice(0,600).map(s=>String(s).slice(0,500))};
  const map=new Map(nodes.map(n=>[n.id,n]));for(const n of nodes){let p=n,seen=new Set();while(p){if(seen.has(p.id))throw Error('ネットワーク図の入れ子が循環しています。');seen.add(p.id);p=map.get(p.parent);}}return out;
 }
 const font='"Yu Gothic UI","Noto Sans CJK JP",Meiryo,sans-serif';
 function wrap(text,width,size){const ctx=document.createElement('canvas').getContext('2d');ctx.font=`${size}px ${font}`;const lines=[];for(const p of String(text).split('\n')){if(!p){lines.push('');continue;}let line='';for(const c of Array.from(p)){if(line&&ctx.measureText(line+c).width>width){lines.push(line);line=c;}else line+=c;}if(line)lines.push(line);}return lines;}
 function arrange(g){
  const map=new Map(g.nodes.map(n=>[n.id,{...n,lines:wrap(n.label,n.kind==='text'?Math.max(150,n.w):180,n.kind==='text'?14:14)}]));
  for(const n of map.values()){if(n.kind==='group'){n.w=Math.max(220,n.w);n.h=Math.max(150,n.h);}else if(n.kind==='text'){n.w=Math.max(150,n.w);n.h=n.lines.length*20+14;}else{n.w=190;n.h=96+n.lines.length*18;}}
  if(g.layout==='original'){
   for(const n of map.values()){const original=g.nodes.find(v=>v.id===n.id);if(!['group','text'].includes(n.kind)){n.x=original.x+original.w/2-n.w/2;n.y=original.y+original.h/2-44;} }
   return map;
  }
  function owner(id,parent){let n=map.get(id),seen=new Set();while(n&&n.parent!==parent&&map.has(n.parent)){if(seen.has(n.id))break;seen.add(n.id);n=map.get(n.parent);}return n?.parent===parent?n:null;}
  function level(parent=null,trail=new Set()){
   if(trail.has(parent))return;trail.add(parent);const items=[...map.values()].filter(n=>(map.has(n.parent)?n.parent:null)===parent);for(const n of items)if(n.kind==='group')level(n.id,new Set(trail));
   const adjacency=new Map(items.map(n=>[n.id,new Set()]));for(const e of g.edges){const a=owner(e.source,parent),b=owner(e.target,parent);if(a&&b&&a.id!==b.id){adjacency.get(a.id)?.add(b.id);adjacency.get(b.id)?.add(a.id);}}
   const priority={cloud:0,router:1,firewall:2,group:3,switch:4,loadbalancer:5,network:6,server:7,storage:8,ap:9,pc:10,laptop:10,printer:10,unknown:11,text:12},unseen=new Set(items.map(n=>n.id)),rows=new Map();let offset=0;
   while(unseen.size){const seed=items.filter(n=>unseen.has(n.id)).sort((a,b)=>(priority[a.kind]-priority[b.kind])||(a.x-b.x))[0];const queue=[[seed.id,0]];unseen.delete(seed.id);let max=0;while(queue.length){const[id,d]=queue.shift();max=Math.max(max,d);const row=d;if(!rows.has(row))rows.set(row,[]);rows.get(row).push(map.get(id));for(const next of adjacency.get(id)||[])if(unseen.delete(next))queue.push([next,d+1]);}offset=0;}
   if(parent===null&&items.filter(n=>n.kind==='group').length>1){const groupRows=[...rows].filter(([,ns])=>ns.some(n=>n.kind==='group')).map(([r])=>r),same=Math.min(...groupRows),groups=[];for(const ns of rows.values())for(let i=ns.length-1;i>=0;i--)if(ns[i].kind==='group')groups.push(ns.splice(i,1)[0]);if(!rows.has(same))rows.set(same,[]);rows.get(same).push(...groups);}
   let y=parent?58:50,maxW=0;for(const row of [...rows.keys()].sort((a,b)=>a-b)){const list=rows.get(row);if(!list.length)continue;list.sort((a,b)=>a.x-b.x||a.label.localeCompare(b.label));for(let i=0;i<list.length;i+=6){const line=list.slice(i,i+6);let x=parent?30:50;for(const n of line){n.x=x;n.y=y;x+=n.w+70;}maxW=Math.max(maxW,x-40);y+=Math.max(...line.map(n=>n.h))+100;}}
   for(const row of rows.values()){for(let i=0;i<row.length;i+=6){const line=row.slice(i,i+6),right=Math.max(...line.map(n=>n.x+n.w)),delta=(maxW+20-right)/2;for(const n of line)n.x+=Math.max(0,delta);}}
   if(parent){const p=map.get(parent);p.w=Math.max(260,maxW+30);p.h=Math.max(170,y-60);p.lines=wrap(p.label,p.w-30,16);}
  }
  level();function absolute(n,seen=new Set()){if(n.abs)return;if(seen.has(n.id))return;seen.add(n.id);const p=map.get(n.parent);if(p){absolute(p,seen);n.x+=p.x;n.y+=p.y;}n.abs=true;}for(const n of map.values())absolute(n);return map;
 }
 function intersect(a,b,n){const m=7,l=n.x-m,r=n.x+n.w+m,t=n.y-m,bot=n.y+n.h+m;if(a.x===b.x)return a.x>l&&a.x<r&&Math.max(a.y,b.y)>t&&Math.min(a.y,b.y)<bot;if(a.y===b.y)return a.y>t&&a.y<bot&&Math.max(a.x,b.x)>l&&Math.min(a.x,b.x)<r;return false;}
 function anchor(n,side){return side==='top'?{x:n.x+n.w/2,y:n.y}:side==='bottom'?{x:n.x+n.w/2,y:n.y+n.h}:side==='left'?{x:n.x,y:n.y+44}:{x:n.x+n.w,y:n.y+44};}
 function route(e,map,original,index){
  const a=map.get(e.source),b=map.get(e.target);if(!a&&!e.start||!b&&!e.end)return null;const ac=a?{x:a.x+a.w/2,y:a.y+a.h/2}:e.start,bc=b?{x:b.x+b.w/2,y:b.y+b.h/2}:e.end;
  if(original&&e.points.length)return[a?anchor(a,Math.abs(e.points[0].y-ac.y)>Math.abs(e.points[0].x-ac.x)?(e.points[0].y>ac.y?'bottom':'top'):(e.points[0].x>ac.x?'right':'left')):ac,...e.points,b?anchor(b,Math.abs(e.points.at(-1).y-bc.y)>Math.abs(e.points.at(-1).x-bc.x)?(e.points.at(-1).y>bc.y?'bottom':'top'):(e.points.at(-1).x>bc.x?'right':'left')):bc];
  const vertical=Math.abs(ac.y-bc.y)>80,down=bc.y>=ac.y,right=bc.x>=ac.x,s=a?anchor(a,vertical?(down?'bottom':'top'):(right?'right':'left')):ac,t=b?anchor(b,vertical?(down?'top':'bottom'):(right?'left':'right')):bc,lane=(index%5-2)*10;
  const candidates=vertical?[[s,{x:s.x,y:(s.y+t.y)/2+lane},{x:t.x,y:(s.y+t.y)/2+lane},t]]:[[s,{x:(s.x+t.x)/2+lane,y:s.y},{x:(s.x+t.x)/2+lane,y:t.y},t]];
  const obstacles=[...map.values()].filter(n=>n.id!==a?.id&&n.id!==b?.id&&!['group','text'].includes(n.kind));
  const left=Math.min(...[...map.values()].map(n=>n.x))-30-(index%6)*13,rightX=Math.max(...[...map.values()].map(n=>n.x+n.w))+30+(index%6)*13;
  for(const side of ['left','right']){const x=side==='left'?left:rightX,ss=a?anchor(a,side):ac,tt=b?anchor(b,side):bc;candidates.push([ss,{x,y:ss.y},{x,y:tt.y},tt]);}
  const score=pts=>{let v=0;for(let i=1;i<pts.length;i++){v+=Math.abs(pts[i].x-pts[i-1].x)+Math.abs(pts[i].y-pts[i-1].y);for(const n of obstacles)if(intersect(pts[i-1],pts[i],n))v+=100000;}return v;};candidates.sort((p,q)=>score(p)-score(q));return candidates[0];
 }
 function along(points,t){const lens=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));let left=lens.reduce((a,b)=>a+b,0)*t;for(let i=0;i<lens.length;i++){if(left<=lens[i]){const f=lens[i]?left/lens[i]:0;return{x:points[i].x+(points[i+1].x-points[i].x)*f,y:points[i].y+(points[i+1].y-points[i].y)*f};}left-=lens[i];}return points.at(-1);}
 function label(text,x,y,width,size,color='#304560',bold=false,center=false,runs=null){const lines=wrap(text,width,size),ctx=document.createElement('canvas').getContext('2d');ctx.font=`${bold?'600':'400'} ${size}px ${font}`;return lines.map((line,i)=>{const w=ctx.measureText(line).width;if(runs)runs.push({text:line,x:center?x-w/2:x,y:y+i*(size+5),width:w,size});return `<text x="${x}" y="${y+i*(size+5)}" font-size="${size}" fill="${color}" font-weight="${bold?600:400}"${center?' text-anchor="middle"':''}>${esc(line)}</text>`;}).join('');}
 async function render(input){
  await document.fonts.ready;const g=sanitise(input),map=arrange(g),parts=[],paths=[],labelRects=[],textRuns=[],allNodes=[...map.values()];for(const [id,p]of Object.entries(g.positions||{})){const n=map.get(id);if(n&&n.kind!=='group'){n.x=p.x;n.y=p.y;}}for(const n of [...allNodes].reverse())if(n.kind==='group'){const children=allNodes.filter(a=>a.parent===n.id);if(children.length){const right=Math.max(n.x+n.w,...children.map(a=>a.x+a.w+22)),bottom=Math.max(n.y+n.h,...children.map(a=>a.y+a.h+22));n.x=Math.min(n.x,...children.map(a=>a.x-22));n.y=Math.min(n.y,...children.map(a=>a.y-55));n.w=right-n.x;n.h=bottom-n.y;}}const emitLabel=(text,x,y,width,size,color='#304560',bold=false,center=false)=>label(text,x,y,width,size,color,bold,center,textRuns);
  for(const n of allNodes.filter(n=>n.kind==='group').sort((a,b)=>b.w*b.h-a.w*a.h)){parts.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="14" fill="#f5f8fc" stroke="#bdcde0" stroke-width="1.5" stroke-dasharray="7 5"/>`+emitLabel(n.label,n.x+18,n.y+28,n.w-36,16,'#617e9f',true));}
  for(const [i,e]of g.edges.entries()){
   const pts=route(e,map,g.layout==='original',i);if(!pts)continue;paths.push({id:e.id,points:pts});parts.push(`<polyline points="${pts.map(p=>`${p.x},${p.y}`).join(' ')}" fill="none" stroke="${e.color}" stroke-width="2.1" stroke-linejoin="round"${e.dashed?' stroke-dasharray="8 5"':''}${e.startArrow?' marker-start="url(#sn-arrow-start)"':''}${e.endArrow?' marker-end="url(#sn-arrow)"':''}/>`);
   for(const l of e.labels){const pos=along(pts,l.at),lines=wrap(l.text,220,12),w=Math.min(232,Math.max(...lines.map(s=>{const c=document.createElement('canvas').getContext('2d');c.font=`12px ${font}`;return c.measureText(s).width;}),42))+12,h=lines.length*17+10;let r={x:pos.x-w/2,y:pos.y-h/2,w,h};const occupied=[...allNodes.map(n=>n.kind==='group'?{...n,h:46}:n),...labelRects];const hit=rect=>occupied.some(n=>rect.x<n.x+n.w+5&&rect.x+rect.w>n.x-5&&rect.y<n.y+n.h+5&&rect.y+rect.h>n.y-5);if(hit(r)){for(const dy of [-24,24,-48,48,-78,78,-108,108,-138,138]){const c={...r,y:r.y+dy};if(!hit(c)){r=c;break;}}}labelRects.push(r);parts.push(`<rect x="${r.x}" y="${r.y}" width="${w}" height="${h}" rx="5" fill="white" stroke="#dce6f1"/>`+emitLabel(l.text,r.x+w/2,r.y+18,220,12,'#52708e',false,true));}
  }
  for(const n of allNodes.filter(n=>n.kind!=='group')){
   if(n.kind==='text'){parts.push(emitLabel(n.label,n.x,n.y+18,n.w,14,'#63768b'));continue;}
   parts.push(`<rect x="${n.x-3}" y="${n.y+85}" width="${n.w+6}" height="${n.h-81}" rx="5" fill="white"/>`+`<use href="#sn-net-${n.kind}" x="${n.x+(n.w-112)/2}" y="${n.y}" width="112" height="88"/>`+emitLabel(n.label,n.x+n.w/2,n.y+106,180,14,'#2c4059',true,true));
  }
  const points=[...allNodes.flatMap(n=>[{x:n.x,y:n.y},{x:n.x+n.w,y:n.y+n.h}]),...paths.flatMap(p=>p.points),...labelRects.flatMap(n=>[{x:n.x,y:n.y},{x:n.x+n.w,y:n.y+n.h}])];
  const minX=Math.min(0,...points.map(p=>p.x))-35,minY=Math.min(0,...points.map(p=>p.y))-30,w=Math.max(400,Math.max(...points.map(p=>p.x))-minX+35),h=Math.max(250,Math.max(...points.map(p=>p.y))-minY+35);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${Math.ceil(w)}" height="${Math.ceil(h)}" viewBox="${minX} ${minY} ${w} ${h}" font-family="Yu Gothic UI,Noto Sans CJK JP,Meiryo,sans-serif"><title>${esc(g.name)}</title><defs>${StepNoteNetworkIcons.symbols()}<marker id="sn-arrow" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 8 4 0 8Z" fill="#7191b4"/></marker><marker id="sn-arrow-start" markerWidth="9" markerHeight="8" refX="0" refY="4" orient="auto"><path d="M8 0 0 4 8 8Z" fill="#7191b4"/></marker></defs><rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="white"/>${parts.join('')}</svg>`;
  return{svg,width:w,height:h,origin:{x:minX,y:minY},textRuns,nodes:allNodes,paths,labelRects,warnings:[...g.warnings,...(paths.length<g.edges.length?[`接続先と座標が不足している線${g.edges.length-paths.length}本は表示できません。元ファイルを確認してください。`]:[])]};
 }
 function dataUrl(svg){const bytes=new TextEncoder().encode(svg);let str='';for(let i=0;i<bytes.length;i+=32768)str+=String.fromCharCode(...bytes.subarray(i,i+32768));return'data:image/svg+xml;base64,'+btoa(str);}
 async function png(g){const result=await render(g),im=new Image();im.src=dataUrl(result.svg);await im.decode();const scale=Math.min(2,4096/result.width,4096/result.height,Math.sqrt(12000000/(result.width*result.height)));const c=document.createElement('canvas');c.width=Math.ceil(result.width*scale);c.height=Math.ceil(result.height*scale);const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);return{...result,image:c.toDataURL('image/png'),width:c.width,height:c.height};}
 return{parse,sanitise,infer,render,png,dataUrl,plain};
})();
