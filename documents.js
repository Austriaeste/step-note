'use strict';
window.StepNoteDocuments=(()=>{
  const MM=25.4/72,MAX_FILE=25*1024*1024,MAX_TOTAL=50*1024*1024;
  let library;const readers=new Map(),previews=new Map();
  async function engine(){if(!library)library=import('./vendor/pdfjs/pdf.min.mjs').then(m=>{m.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs/pdf.worker.min.mjs',location.href).href;return m;});return library;}
  function decode(data){const raw=atob(data),out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out;}
  const stopped=signal=>{if(signal?.aborted)throw new DOMException('中止しました。','AbortError');};
  async function reader(asset){
    let item=readers.get(asset.id);if(item?.data===asset.data)return item.promise;
    const promise=engine().then(m=>m.getDocument({data:decode(asset.data),cMapUrl:new URL('vendor/pdfjs/cmaps/',location.href).href,cMapPacked:true,standardFontDataUrl:new URL('vendor/pdfjs/standard_fonts/',location.href).href,wasmUrl:new URL('vendor/pdfjs/wasm/',location.href).href,isEvalSupported:false,useSystemFonts:false,enableXfa:false,maxImageSize:16000000,stopAtErrors:true}).promise);
    item={data:asset.data,promise};readers.set(asset.id,item);promise.catch(()=>{if(readers.get(asset.id)===item)readers.delete(asset.id);});return promise;
  }
  function assetFor(doc,page){const a=doc.pdfAssets?.find(a=>a.id===page.pdf?.assetId);if(!a)throw Error('PDFの元データが見つかりません。');return a;}
  async function sourcePage(doc,page){return(await reader(assetFor(doc,page))).getPage(page.pdf.index+1);}
  function ranges(value,count){
    if(!String(value).trim())return Array.from({length:count},(_,i)=>i);
    const out=new Set();for(const part of String(value).replace(/、/g,',').split(',')){const m=part.trim().match(/^(\d+)(?:\s*[-〜～]\s*(\d+))?$/);if(!m)throw Error('ページは「1-3,5」のように指定してください。');const first=Number(m[1]),last=Number(m[2]||m[1]);if(first<1||last<first||last>count)throw Error(`ページは1〜${count}の範囲で指定してください。`);for(let i=first;i<=last;i++)out.add(i-1);}return[...out].sort((a,b)=>a-b);
  }
  async function prepare(file,signal){
    if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf')throw Error('PDFファイルを選んでください。');if(file.size>MAX_FILE)throw Error('PDFは1ファイル25MBまでです。');stopped(signal);
    const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('PDFを読み込めませんでした。'));r.readAsDataURL(file);});stopped(signal);
    const asset={id:crypto.randomUUID(),name:file.name.slice(0,250),data};
    try{const pdf=await reader(asset);stopped(signal);if(pdf.numPages>1000)throw Error('元PDFは1ファイル1000ページまでです。');return{asset,count:pdf.numPages,range:'',size:file.size};}
    catch(e){if(e.name==='PasswordException')throw Error('パスワード付きPDFは取り込めません。');if(e.name==='AbortError')throw e;throw Error('PDFを読み込めませんでした。'+(e.message||''));}
  }
  async function build(items,{signal}={}){
    const pages=[],assets=[];let total=0;for(const item of items){stopped(signal);const indices=ranges(item.range,item.count);if(pages.length+indices.length>80)throw Error('1回に取り込めるページは80ページまでです。');total+=item.size;if(total>MAX_TOTAL)throw Error('PDFの元データの合計は50MBまでです。');const pdf=await reader(item.asset);assets.push(item.asset);
      for(const index of indices){stopped(signal);const original=await pdf.getPage(index+1),v=original.getViewport({scale:1});if(Math.min(v.width,v.height)<28||Math.max(v.width,v.height)>2400)throw Error('PDFの用紙寸法は約10〜846mmの範囲に対応します。');pages.push({...StepNotePageModel.page(),width:v.width*MM,height:v.height*MM,pdf:{assetId:item.asset.id,index}});}
    }return{pages,assets};
  }
  function sanitiseAssets(value){
    if(value===undefined)return[];if(!Array.isArray(value)||value.length>80)throw Error('PDFの元データが不正です。');const ids=new Set();let total=0;
    return value.map(a=>{if(!a||typeof a.id!=='string'||!/^[\w-]{8,100}$/.test(a.id)||ids.has(a.id)||typeof a.data!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(a.data)||!a.data.startsWith('JVBERi0')||a.data.length>Math.ceil(MAX_FILE*4/3)+4)throw Error('PDFの元データが不正です。');ids.add(a.id);total+=Math.floor(a.data.length*3/4)-(a.data.endsWith('==')?2:a.data.endsWith('=')?1:0);if(total>MAX_TOTAL)throw Error('PDFの元データの合計は50MBまでです。');return{id:a.id,name:String(a.name||'資料.pdf').slice(0,250),data:a.data};});
  }
  async function validate(doc){for(const p of doc.pageLayout?.pages||[])if(p.pdf){const r=await reader(assetFor(doc,p));if(p.pdf.index>=r.numPages)throw Error('PDFのページ参照が不正です。');const v=(await r.getPage(p.pdf.index+1)).getViewport({scale:1});if(Math.abs(p.width-v.width*MM)>.1||Math.abs(p.height-v.height*MM)>.1)throw Error('PDFの用紙寸法が元データと一致しません。');}}
  async function preview(doc,page,width=1000){
    const asset=assetFor(doc,page),key=`${asset.id}:${page.pdf.index}:${width}`;if(previews.has(key))return previews.get(key);
    const promise=(async()=>{const original=await sourcePage(doc,page),v=original.getViewport({scale:1}),scale=Math.min(width/v.width,2200/Math.max(v.width,v.height)),viewport=original.getViewport({scale}),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));try{await original.render({canvasContext:canvas.getContext('2d'),viewport,annotationMode:1}).promise;return canvas.toDataURL('image/jpeg',.9);}finally{canvas.width=canvas.height=0;}})();previews.set(key,promise);promise.catch(()=>previews.delete(key));if(previews.size>60)previews.delete(previews.keys().next().value);return promise;
  }
  async function paint(ctx,doc,page,width,height){const src=await preview(doc,page,Math.min(1800,width)),im=new Image();await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(Error('PDFのプレビューを表示できませんでした。'));im.src=src;});ctx.drawImage(im,0,0,width,height);}
  function lazy(doc,root){
    const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);const node=e.target,page=doc.pageLayout.pages.find(p=>p.id===node.dataset.pdfPage);if(!page)return;preview(doc,page,node.classList.contains('pdf-thumbnail')?200:1200).then(src=>{if(node.isConnected){node.src=src;node.classList.add('loaded');}}).catch(err=>{if(node.isConnected){node.alt='PDFを表示できません：'+err.message;node.classList.add('failed');}});}}, {root,rootMargin:'350px'});return{observe:node=>observer.observe(node),disconnect:()=>observer.disconnect()};
  }
  function invert(t){const [a,b,c,d,e,f]=t,k=a*d-b*c;return[d/k,-b/k,-c/k,a/k,(c*f-d*e)/k,(b*e-a*f)/k];}
  async function bytes(doc,canvases){
    const pdf=await PDFLib.PDFDocument.create();pdf.setTitle(doc.title||'資料');pdf.setAuthor(doc.author||'');pdf.setCreator('StepNote 4.2');const native=new Map();let font=null;
    for(let n=0;n<canvases.length;n++){
      const canvas=canvases[n],model=doc.pageLayout?.pages[n],size=StepNotePageModel.size(model),width=size.w/MM,height=size.h/MM;
      if(model?.pdf){const asset=assetFor(doc,model);if(!native.has(asset.id))native.set(asset.id,await PDFLib.PDFDocument.load(decode(asset.data)));const [page]=await pdf.copyPages(native.get(asset.id),[model.pdf.index]);pdf.addPage(page);
        if(model.elements.length){const overlay=canvas.stepNoteOverlay,im=await pdf.embedPng(overlay.toDataURL('image/png')),v=(await sourcePage(doc,model)).getViewport({scale:1}),t=invert(v.transform),a=v.width*t[0],b=v.width*t[1],c=-v.height*t[2],d=-v.height*t[3],x=v.height*t[2]+t[4],y=v.height*t[3]+t[5],angle=Math.atan2(b,a)*180/Math.PI;
          page.drawImage(im,{x,y,width:Math.hypot(a,b),height:Math.hypot(c,d),rotate:PDFLib.degrees(angle)});
          if(overlay.stepNoteText?.length){if(!font)font=await StepNoteText.embed(pdf);page.pushOperators(PDFLib.pushGraphicsState(),PDFLib.concatTransformationMatrix(t[0],t[1],-t[2],-t[3],t[2]*v.height+t[4],t[3]*v.height+t[5]));await StepNoteText.layer(page,overlay,font,{width:v.width,height:v.height});page.pushOperators(PDFLib.popGraphicsState());}
        }
      }else{const page=pdf.addPage([width,height]),image=await pdf.embedJpg(canvas.toDataURL('image/jpeg',.96));page.drawImage(image,{x:0,y:0,width,height});if(canvas.stepNoteText?.length){if(!font)font=await StepNoteText.embed(pdf);await StepNoteText.layer(page,canvas,font,{width,height});}}
    }return pdf.save();
  }
  function prune(doc){const used=new Set(doc.pageLayout?.pages.filter(p=>p.pdf).map(p=>p.pdf.assetId));return{...doc,pdfAssets:(doc.pdfAssets||[]).filter(a=>used.has(a.id))};}
  function releaseUnused(doc){const used=new Set((doc.pageLayout?.pages||[]).filter(p=>p.pdf).map(p=>p.pdf.assetId));for(const[id,item]of readers)if(!used.has(id)){readers.delete(id);item.promise.then(pdf=>pdf.destroy()).catch(()=>{});}for(const key of previews.keys())if(!used.has(key.split(':')[0]))previews.delete(key);}
  function dispose(){for(const r of readers.values())r.promise.then(p=>p.destroy()).catch(()=>{});readers.clear();previews.clear();}
  return{MM,prepare,build,ranges,reader,preview,paint,lazy,bytes,validate,sanitiseAssets,prune,releaseUnused,dispose};
})();
