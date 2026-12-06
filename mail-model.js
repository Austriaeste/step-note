'use strict';
window.StepNoteMail=(()=>{
  const M=()=>StepNotePageModel,R=()=>StepNoteRich;
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const name=value=>String(value||'StepNote').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)||'StepNote';
  const abort=signal=>{if(signal?.aborted)throw new DOMException('中止しました','AbortError');};
  const imageFrom=src=>new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('メール用画像を読み込めません。'));im.src=src;});
  const blob=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('画像を作成できません。')),'image/png'));
  async function build(doc,{width=640,signal,onProgress=()=>{}}={}){
    if(![480,640,800].includes(width))width=640;const pages=doc.pageLayout?.pages||[];
    if(pages.length>20)throw Error('メール用の変換は20ページまでです。必要なページを選んでください。');
    const count=pages.reduce((n,p)=>n+(p.pdf?1:p.elements.length),0);if(count>200)throw Error('メールには200個までの配置を選んでください。');
    const textSize=pages.reduce((n,p)=>n+p.elements.reduce((a,e)=>a+(e.type==='text'?M().resolve(doc,e).length:e.type==='table'?e.cells.flat().join('').length:0),0),0);if(textSize>160000)throw Error('メールにする本文は16万文字以下に分けてください。');
    await document.fonts.load('14px "StepNote JP"');await document.fonts.load('12px "StepNote Mono"');abort(signal);
    const result={width,items:[],assets:[],bytes:0,title:doc.title||'操作手順書'},items=result.items;let done=0,seenTitle=false;
    async function asset(canvas,alt,displayWidth){
      abort(signal);const scale=Math.min(1,displayWidth*2/canvas.width,2400/canvas.width,2400/canvas.height),out=document.createElement('canvas');out.width=Math.max(1,Math.round(canvas.width*scale));out.height=Math.max(1,Math.round(canvas.height*scale));const ctx=out.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height);ctx.drawImage(canvas,0,0,out.width,out.height);const data=out.toDataURL('image/png');result.bytes+=Math.ceil(data.split(',')[1].length*.75);if(result.bytes>24*1024*1024){out.width=out.height=0;throw Error('メール用画像の合計が24MBを超えます。ページや範囲を絞ってください。');}
      const a={id:result.assets.length+1,cid:'sn-'+crypto.randomUUID()+'@stepnote.invalid',src:data,width:out.width,height:out.height,displayWidth:Math.min(displayWidth,out.width),alt:String(alt||'画像').slice(0,250)};result.assets.push(a);out.width=out.height=0;return a;
    }
    function add(item){
      const prior=items.at(-1);
      if(prior&&item.flowId&&prior.flowId===item.flowId&&item.continuation&&prior.type===item.type){
        if(item.type==='text'&&prior.semantic===item.semantic){const old=prior.text;prior.runs=R().merge([...R().runs(prior,old),...R().runs(item,item.text)]);prior.text+=item.text;return;}
        if(item.type==='table'&&prior.cols===item.cols&&prior.header===item.header&&(!item.header||JSON.stringify(prior.cells[0])===JSON.stringify(item.cells[0]))){prior.cells.push(...item.cells.slice(item.header?1:0));prior.rows=prior.cells.length;return;}
      }items.push(item);
    }
    for(const p of pages){
      abort(signal);
      if(p.pdf){
        const single={...doc,pageLayout:{...doc.pageLayout,pages:[p]}},canvases=await M().render(single);
        try{const a=await asset(canvases[0],'取り込んだPDFページ',width);add({type:'image',asset:a});}finally{for(const c of canvases){if(c.stepNoteOverlay)c.stepNoteOverlay.width=c.stepNoteOverlay.height=0;c.width=c.height=0;}}
        onProgress(++done/Math.max(count,1));continue;
      }
      for(const el of [...p.elements].sort((a,b)=>a.y-b.y||a.x-b.x)){
        abort(signal);
        if(el.type==='text'){
          if(el.binding==='documentTitle'){if(seenTitle)continue;seenTitle=true;}
          const value=M().resolve(doc,el);if(!value.trim())continue;
          if(el.text==='操作手順書'&&el.fontSize<=8&&el.y<14)continue;
          add({...el,binding:undefined,text:value,runs:el.binding?undefined:el.runs,semantic:el.semantic||(el.binding==='documentTitle'?'heading':'paragraph')});
        }else if(el.type==='table')add({...structuredClone(el),cells:structuredClone(el.cells)});
        else if(el.type==='image'||el.type==='seal'){
          const canvas=el.type==='seal'?await StepNoteSeal.render(el.seal):await M().image(doc,el);
          try{const step=doc.steps.find(s=>s.id===el.stepId),a=await asset(canvas,el.type==='seal'?el.seal.name+'の印鑑':step?.title||step?.name||'画像',el.type==='seal'?Math.min(100,Math.max(40,el.w*96/25.4)):Math.min(width,canvas.width));add({type:'image',asset:a});}finally{canvas.width=canvas.height=0;}
        }
        onProgress(++done/Math.max(count,1));await new Promise(requestAnimationFrame);
      }
    }
    abort(signal);if(!items.length)throw Error('メールにする文章・表・画像がありません。');return result;
  }
  function text(plan,{images=true}={}){return plan.items.map(e=>e.type==='text'?e.text:e.type==='table'?e.cells.map(r=>r.join('\t')).join('\n'):images?`［画像${e.asset.id}：${e.asset.alt}］`:'').filter(Boolean).join('\n\n');}
  const fontStyle=e=>`font-family:${e.mono?'Consolas,monospace':'Yu Gothic UI,Meiryo,Arial,sans-serif'};font-size:${Math.max(10,Math.min(28,e.fontSize*96/72))}px;line-height:1.65;color:${escape(e.color||'#34435b')};font-weight:${e.bold?700:400};`;
  function body(plan,{images='data'}={}){
    const rows=plan.items.map(e=>{
      let value='';
      if(e.type==='text'){
        const tag=e.semantic==='heading'?'h'+Math.max(1,Math.min(6,e.headingLevel||2)):'p';value=`<${tag} style="margin:0;${fontStyle(e)}${e.semantic==='code'||e.semantic==='quote'?'background:#f1f4f8;padding:10px;':''}">${R().html(e,escape,e.text,{breaks:true})}</${tag}>`;
      }else if(e.type==='table'){
        value=`<table cellpadding="6" cellspacing="0" border="1" width="${plan.width}" style="width:${plan.width}px;border-collapse:collapse;table-layout:fixed;border:1px solid #99a8bd;font-family:Yu Gothic UI,Meiryo,Arial,sans-serif;font-size:14px;line-height:1.5">${e.cells.map((row,r)=>`<tr>${row.map(v=>`<${e.header&&r===0?'th':'td'} valign="top" width="${Math.floor(plan.width/e.cols)}" style="border:1px solid #99a8bd;padding:6px;text-align:left;word-break:break-all;${e.header&&r===0?'background:#e8edff;':''}">${escape(v).replace(/\n/g,'<br>')}</${e.header&&r===0?'th':'td'}>`).join('')}</tr>`).join('')}</table>`;
      }else{const a=e.asset;if(images==='markers')value=`<p style="margin:0;color:#77869d;font-size:12px">［画像${a.id}：${escape(a.alt)}］</p>`;else{const h=Math.round(a.displayWidth*a.height/a.width);value=`<img src="${images==='cid'?'cid:'+a.cid:a.src}" width="${Math.round(a.displayWidth)}" height="${h}" alt="${escape(a.alt)}" border="0" style="display:block;width:${Math.round(a.displayWidth)}px;height:${h}px;border:0">`;}}
      return `<tr><td valign="top" style="padding:0 0 14px 0">${value}</td></tr>`;
    }).join('');
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${plan.width}" style="width:${plan.width}px;border-collapse:collapse"><tbody>${rows}</tbody></table>`;
  }
  function html(plan,options){return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(plan.title)}</title></head><body style="margin:20px;background:#fff">${body(plan,options)}</body></html>`;}
  function preview(plan,target,onImage){
    target.replaceChildren();target.style.width=plan.width+'px';
    for(const e of plan.items){const box=document.createElement('section');box.className='mail-item';
      if(e.type==='text'){const n=document.createElement(e.semantic==='heading'?'h'+Math.max(1,Math.min(6,e.headingLevel||2)):e.semantic==='code'?'pre':e.semantic==='quote'?'blockquote':'p');n.style.cssText=fontStyle(e)+'margin:0;white-space:pre-wrap;overflow-wrap:anywhere;';R().dom(n,e,e.text);box.append(n);}
      else if(e.type==='table'){const t=document.createElement('table');t.className='mail-table';for(const [r,row]of e.cells.entries()){const tr=document.createElement('tr');for(const v of row){const td=document.createElement(e.header&&r===0?'th':'td');td.textContent=v;tr.append(td);}t.append(tr);}box.append(t);}
      else{const a=e.asset,im=document.createElement('img');im.src=a.src;im.alt=a.alt;im.style.width=a.displayWidth+'px';box.append(im);if(onImage){const b=document.createElement('button');b.className='mail-image-copy quiet';b.textContent=`画像${a.id}をコピー`;b.addEventListener('click',()=>onImage(a));box.append(b);}}
      target.append(box);
    }
  }
  const encode=value=>btoa(Array.from(new TextEncoder().encode(value),b=>String.fromCharCode(b)).join(''));
  const wrap64=value=>value.match(/.{1,76}/g)?.join('\r\n')||'';
  function subject(value){const chunks=[];let part='';for(const ch of String(value||'操作手順書').replace(/[\r\n\x00-\x1f]/g,' ').slice(0,160)){if(new TextEncoder().encode(part+ch).length>42){chunks.push(part);part='';}part+=ch;}if(part)chunks.push(part);return chunks.map(s=>'=?UTF-8?B?'+encode(s)+'?=').join('\r\n ');}
  function eml(plan,title=plan.title){
    const root='snr_'+crypto.randomUUID(),alternative='sna_'+crypto.randomUUID(),parts=[`Subject: ${subject(title)}`,'X-Unsent: 1','MIME-Version: 1.0',`Date: ${new Date().toUTCString()}`,`Content-Type: multipart/related; boundary="${root}"`,'',`--${root}`,`Content-Type: multipart/alternative; boundary="${alternative}"`,'',`--${alternative}`,'Content-Type: text/plain; charset="utf-8"','Content-Transfer-Encoding: base64','',wrap64(encode(text(plan))),`--${alternative}`,'Content-Type: text/html; charset="utf-8"','Content-Transfer-Encoding: base64','',wrap64(encode(`<!doctype html><html lang="ja"><head><meta charset="utf-8"></head><body>${body(plan,{images:'cid'})}</body></html>`)),`--${alternative}--`];
    for(const a of plan.assets)parts.push(`--${root}`,'Content-Type: image/png','Content-Transfer-Encoding: base64',`Content-ID: <${a.cid}>`,`Content-Disposition: inline; filename="image-${String(a.id).padStart(3,'0')}.png"`,'',wrap64(a.src.split(',')[1]));
    parts.push(`--${root}--`,'');return new Blob([parts.join('\r\n')],{type:'message/rfc822'});
  }
  function measured(plan){
    const ctx=document.createElement('canvas').getContext('2d'),scale=(96/72)/M().PT;let y=20;const entries=[];
    for(const e of plan.items){let h,lines,el;
      if(e.type==='image')h=e.asset.displayWidth*e.asset.height/e.asset.width;
      else if(e.type==='table'){el={...e,x:0,y:0,w:plan.width/M().S,h:0,fontSize:11*scale,padding:6/M().S};el.h=StepNoteTable.metrics(el).required;h=el.h*M().S;}
      else{const fontSize=Math.max(10,Math.min(28,e.fontSize*96/72)),fontScale=fontSize/(e.fontSize*M().PT);lines=R().layout(ctx,e,e.text,plan.width,fontScale);R().font(ctx,e,{},fontScale);const m=ctx.measureText('Mg漢'),line=fontSize*1.65,ascent=m.fontBoundingBoxAscent??fontSize*.88,descent=m.fontBoundingBoxDescent??fontSize*.12;el={fontScale,line,baseline:(line-ascent-descent)/2+ascent};h=lines.length*line;}
      entries.push({item:e,y,h,lines,el});y+=h+16;
    }return{height:Math.ceil(y+4),entries};
  }
  async function raster(plan,{signal}={}){
    const layout=measured(plan),scale=2;if(layout.height>12000||(plan.width+40)*layout.height*scale*scale>40000000)throw Error('画像にすると長すぎます。範囲を絞るか、画像ごとのコピー・メールファイル保存をご利用ください。');
    const c=document.createElement('canvas');c.width=(plan.width+40)*scale;c.height=layout.height*scale;const ctx=c.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.translate(20,0);ctx.textBaseline='alphabetic';
    try{for(const entry of layout.entries){abort(signal);const {item:e,y,h,lines,el}=entry;
      if(e.type==='image'){const im=await imageFrom(e.asset.src);ctx.drawImage(im,0,y,e.asset.displayWidth,h);}
      else if(e.type==='table')StepNoteTable.draw(ctx,{...el,y:y/M().S},M().S,1,{width:plan.width/M().S,height:layout.height/M().S},'');
      else{if(e.semantic==='code'||e.semantic==='quote'){ctx.fillStyle='#f1f4f8';ctx.fillRect(0,y,plan.width,h);}ctx.fillStyle=e.color||'#34435b';lines.forEach((line,i)=>R().draw(ctx,{...e,align:'left'},line,0,y+i*el.line+el.baseline,el.fontScale));}
    }return await blob(c);}finally{c.width=c.height=0;}
  }
  async function paperImage(doc){
    if(doc.pageLayout.pages.length!==1)throw Error('画像コピーは1ページ、または同じページ上の範囲を選んでください。');
    const p=doc.pageLayout.pages[0],pages=await M().render(doc),src=pages[0];
    try{let x=0,y=0,w=src.width,h=src.height;if(!p.pdf&&p.elements.length){const d=M().size(p),left=Math.max(0,Math.min(...p.elements.map(e=>e.x))-2),top=Math.max(0,Math.min(...p.elements.map(e=>e.y))-2),right=Math.min(d.w,Math.max(...p.elements.map(e=>e.x+e.w))+2),bottom=Math.min(d.h,Math.max(...p.elements.map(e=>e.y+e.h))+2);x=left/d.w*src.width;y=top/d.h*src.height;w=(right-left)/d.w*src.width;h=(bottom-top)/d.h*src.height;}
      const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(w));c.height=Math.max(1,Math.ceil(h));c.getContext('2d').drawImage(src,x,y,w,h,0,0,c.width,c.height);try{return await blob(c);}finally{c.width=c.height=0;}
    }finally{if(src.stepNoteOverlay)src.stepNoteOverlay.width=src.stepNoteOverlay.height=0;src.width=src.height=0;}
  }
  return{build,text,body,html,preview,eml,raster,paperImage,name};
})();
