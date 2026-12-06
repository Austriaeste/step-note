'use strict';
window.StepNotePageModel=(()=>{
  const PW=210,PH=297,S=1240/210,PT=1240/595.28,FONT='"StepNote JP","Yu Gothic UI","Noto Sans CJK JP","Hiragino Sans",Meiryo,sans-serif';
  const id=()=>crypto.randomUUID(),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const empty=()=>({format:'stepnote-pages/v1',pageNumbers:true,snap:true,groupMove:false,pages:[]});
  const page=reference=>({id:id(),elements:[],...(reference&&size(reference).w>size(reference).h?{width:297,height:210}:{})});
  const font=el=>el?.mono?'\"StepNote Mono\",'+FONT:FONT;
  const size=p=>({w:Number(p?.width)||PW,h:Number(p?.height)||PH});
  const inset=el=>el.decoration==='note'?2:el.decoration==='stamp'?1.5:0;
  function text(value,x,y,w,h,fontSize=12,extra={}){return{id:id(),type:'text',text:String(value||''),x,y,w,h,fontSize,color:'#34435b',bold:false,align:'left',...extra};}
  function resolve(doc,el){
    if(el.binding==='documentTitle')return doc.title||'操作手順書';
    const step=el.stepId&&doc.steps.find(s=>s.id===el.stepId);
    if(el.binding==='stepTitle')return (step?.title||'手順')+(el.suffix||'');
    if(el.binding==='stepDescription')return step?.description||'';
    return el.text||'';
  }
  function wrap(ctx,value,width){const lines=[];for(const p of String(value||'').replace(/\r/g,'').split('\n')){if(!p){lines.push('');continue;}let line='';for(const ch of Array.from(p)){if(line&&ctx.measureText(line+ch).width>width){lines.push(line);line=ch;}else line+=ch;}if(line)lines.push(line);}return lines;}
  const measureContext=document.createElement('canvas').getContext('2d');
  function textStyle(ctx,el,factor=1){ctx.font=`${el.bold?'600':'400'} ${el.fontSize*PT*factor}px ${font(el)}`;ctx.fontKerning='none';}
  function measure(doc,el){
    const ctx=measureContext;textStyle(ctx,el);const value=resolve(doc,el),width=Math.max(1,el.w-inset(el)*2)*S;
    const rich=el.runs&&!el.binding?StepNoteRich.layout(ctx,el,value,width):null;
    textStyle(ctx,el);const lines=rich?rich.map(line=>line.text):wrap(ctx,value,width),line=el.fontSize*PT*1.5,metrics=ctx.measureText('Mg漢'),ascent=metrics.fontBoundingBoxAscent??el.fontSize*PT*.88,descent=metrics.fontBoundingBoxDescent??el.fontSize*PT*.12;
    return{lines,rich,line,baseline:(line-ascent-descent)/2+ascent,height:lines.length*line/S+inset(el)*2};
  }
  async function image(doc,el,{operation=true}={}){
    const step=doc.steps.find(s=>s.id===el.stepId);if(!step)throw new Error('配置した画像の元データがありません。');
    let source=await StepNoteImage.render(step);
    if(el.crop){const a=el.crop,c=StepNoteText.capture(document.createElement('canvas'));c.width=Math.max(1,Math.round(source.width*a.w));c.height=Math.max(1,Math.round(source.height*a.h));c.getContext('2d').drawImage(source,source.width*a.x,source.height*a.y,source.width*a.w,source.height*a.h,0,0,c.width,c.height);source.width=source.height=0;source=c;}
    return operation?StepNoteOperations.draw(source,doc,el):source;
  }
  async function automatic(doc,density='flow'){
    const copy=structuredClone(doc);delete copy.pageLayout;copy.pdfLayout=density==='compact'?'compact':'flow';
    const model=empty();if(!copy.steps.length){const p=page();p.elements.push(text('',13,14,184,14,18,{binding:'documentTitle',bold:true}));model.pages.push(p);return model;}
    const canvases=await StepNotePDF.pages(copy),textPages=new Map();
    for(let i=0;i<canvases.length;i++)for(const b of canvases[i].stepNoteLayout.blocks)if(b.type==='text'){if(!textPages.has(b.step))textPages.set(b.step,new Set());textPages.get(b.step).add(i);}
    for(let n=0;n<canvases.length;n++){
      const c=canvases[n],p=page(),meta=c.stepNoteLayout;
      p.elements.push(text('操作手順書',13.2,7.2,110,5,8,{color:'#8491a8'}));
      const title=text('',13.2,14.3,183.6,25,29/PT,{binding:'documentTitle',bold:true});title.h=Math.max(8,measure(copy,title).height+1);p.elements.push(title);
      for(const b of meta.blocks){const step=copy.steps[b.step-1];
        if(b.type==='heading'){
          p.elements.push(text(String(b.step).padStart(2,'0'),13.2,b.y/S,10,8,11,{bold:true,color:'#465ce5',stepId:step.id}));
          const t=text('',26.5,b.y/S,170,Math.max(8,b.height/S+2),copy.pdfLayout==='compact'?28/PT:30/PT,{binding:'stepTitle',stepId:step.id,bold:true,suffix:b.continuation?'（説明の続き）':''});t.h=Math.max(t.h,measure(copy,t).height+1);p.elements.push(t);
        }else if(b.type==='image')p.elements.push({id:id(),type:'image',stepId:step.id,x:b.x/S,y:b.y/S,w:b.width/S,h:b.height/S,lockRatio:true});
      }
      const groups=new Map();for(const b of meta.blocks.filter(b=>b.type==='text')){if(!groups.has(b.step))groups.set(b.step,[]);groups.get(b.step).push(b);}
      for(const [number,lines]of groups){const step=copy.steps[number-1],y=lines[0].y/S,body=text(lines.map(b=>b.text).join('\n'),13.2,y,183.6,(lines[lines.length-1].y+lines[lines.length-1].height-lines[0].y)/S+1,copy.pdfLayout==='compact'?24/PT:25/PT,{stepId:step.id,role:'description'});if(textPages.get(number).size===1)body.binding='stepDescription';body.h=Math.max(body.h,measure(copy,body).height+1);p.elements.push(text('操作の説明',13.2,Math.max(0,y-4.2),100,4,8,{color:'#8a97ad',stepId:step.id}),body);}
      for(const el of p.elements)if(el.stepId&&!el.groupId)el.groupId='step:'+el.stepId+':page:'+p.id;model.pages.push(p);c.width=0;c.height=0;
    }
    if(model.pages.length>80||model.pages.reduce((n,p)=>n+p.elements.length,0)>600)throw new Error('自由配置は80ページ・合計600個までです。手順を分けてからお試しください。');
    return model;
  }
  function sanitise(input,idMap,steps,assets=[]){
    if(!input||input.format!=='stepnote-pages/v1'||!Array.isArray(input.pages))return null;
    if(input.pages.length>80)throw new Error('ページは80ページまでです。');
    const model=empty();model.pageNumbers=input.pageNumbers!==false;model.snap=input.snap!==false;model.groupMove=input.groupMove===true;let count=0,cells=0;const elementIds=new Map();
    for(const p of input.pages)for(const a of p.elements||[])if(typeof a?.id==='string'){if(elementIds.has(a.id))throw Error('ページの配置IDが重複しています。');elementIds.set(a.id,id());}
    for(const p of input.pages){const out=page();if(p.width!==undefined||p.height!==undefined){if(![p.width,p.height].every(n=>Number.isFinite(n)&&n>=10&&n<=847))throw Error('用紙寸法が不正です。');out.width=p.width;out.height=p.height;}const dimensions=size(out);if(p.pdf){if(!assets.some(a=>a.id===p.pdf.assetId)||!Number.isInteger(p.pdf.index)||p.pdf.index<0||p.pdf.index>=1000)throw Error('PDFのページ参照が不正です。');out.pdf={assetId:p.pdf.assetId,index:p.pdf.index};}if(!Array.isArray(p.elements))continue;for(const a of p.elements){if(++count>600)throw new Error('配置できる画像・文章は合計600個までです。');if(!a||!['image','text','seal','table'].includes(a.type)||!['x','y','w','h'].every(k=>Number.isFinite(a[k])))throw new Error('ページの配置データが不正です。');const w=clamp(a.w,5,dimensions.w),h=clamp(a.h,3,dimensions.h),el={id:elementIds.get(a.id)||id(),type:a.type,x:clamp(a.x,0,dimensions.w-w),y:clamp(a.y,0,dimensions.h-h),w,h};if(typeof a.groupId==='string'&&a.groupId.length<180)el.groupId=a.groupId;
      if(a.type==='table'){Object.assign(el,StepNoteTable.normalise(a));cells+=el.rows*el.cols;if(cells>StepNoteTable.MAX_CELLS)throw Error('表は資料全体で6,000セルまでです。');}
      else if(a.type==='seal'){el.seal=StepNoteSeal.normalise(a.seal);el.lockRatio=true;el.w=el.h=Math.max(6,Math.min(40,w,h));}
      else if(a.type==='image'){el.stepId=idMap.get(a.stepId);if(!el.stepId||!steps.some(s=>s.id===el.stepId))continue;el.lockRatio=a.lockRatio!==false;if(a.operation)el.operation=StepNoteOperations.sanitise(a.operation,elementIds);if(a.crop&&['x','y','w','h'].every(k=>Number.isFinite(a.crop[k]))){const x=clamp(a.crop.x,0,.98),y=clamp(a.crop.y,0,.98);el.crop={x,y,w:clamp(a.crop.w,.02,1-x),h:clamp(a.crop.h,.02,1-y)};}}
      else{if(idMap.has(a.stepId))el.stepId=idMap.get(a.stepId);if(a.role==='description')el.role='description';el.text=String(a.text||'').slice(0,16000);const rich=StepNoteRich.normalise(a.runs,el.text);if(rich)el.runs=rich;el.mono=a.mono===true;if(['heading','paragraph','list','code','quote'].includes(a.semantic))el.semantic=a.semantic;if(el.semantic==='heading')el.headingLevel=clamp(Number(a.headingLevel)||2,1,6);el.fontSize=clamp(Number(a.fontSize)||12,6,48);el.color=/^#[a-f\d]{6}$/i.test(a.color)?a.color:'#34435b';el.bold=a.bold===true;if(['note','stamp'].includes(a.decoration)){el.decoration=a.decoration;el.background=/^#[a-f\d]{6}$/i.test(a.background)?a.background:(a.decoration==='note'?'#fff1a8':'#ffffff');}el.align=['left','center','right'].includes(a.align)?a.align:'left';if(a.binding==='documentTitle')el.binding=a.binding;else if(['stepTitle','stepDescription'].includes(a.binding)&&idMap.has(a.stepId)){el.binding=a.binding;el.stepId=idMap.get(a.stepId);el.suffix=String(a.suffix||'').slice(0,30);} }
      if(typeof a.flowId==='string'&&a.flowId.length<=80){el.flowId=a.flowId;el.continuation=a.continuation===true;}out.elements.push(el);
    }model.pages.push(out);}model.knownSteps=steps.map(s=>s.id);StepNoteOperations.sync({pageLayout:model,steps});return model;
  }
  async function render(doc){
    const model=doc.pageLayout,output=[];if(!model?.pages?.length)throw new Error('ページを追加してください。');await document.fonts.ready;StepNoteOperations.sync(doc);
    for(let n=0;n<model.pages.length;n++){
      const p=model.pages[n],dim=size(p),factor=p.pdf?Math.min(1,1800/(Math.max(dim.w,dim.h)*S)):1,s=S*factor,c=StepNoteText.capture(document.createElement('canvas'));c.width=Math.round(dim.w*s);c.height=Math.round(dim.h*s);const base=c.getContext('2d');base.fillStyle='#fff';base.fillRect(0,0,c.width,c.height);c.stepNoteLayout={steps:[],blocks:[]};
      let layer=c;if(p.pdf){await StepNoteDocuments.paint(base,doc,p,c.width,c.height);if(p.elements.length){layer=StepNoteText.capture(document.createElement('canvas'));layer.width=c.width;layer.height=c.height;c.stepNoteOverlay=layer;}}const ctx=layer.getContext('2d');ctx.textBaseline='top';
      for(const el of p.elements){
        if(el.type==='table'){StepNoteTable.draw(ctx,el,s,factor,p,n+1);c.stepNoteLayout.blocks.push({type:'table',x:el.x*s,y:el.y*s,width:el.w*s,height:el.h*s});}
        else if(el.type==='seal'){const im=await StepNoteSeal.image(el.seal);ctx.drawImage(im,el.x*s,el.y*s,el.w*s,el.h*s);c.stepNoteLayout.blocks.push({type:'image',x:el.x*s,y:el.y*s,width:el.w*s,height:el.h*s});}
        else if(el.type==='image'){
          const im=await image(doc,el),scale=Math.min(el.w*s/im.width,el.h*s/im.height),w=im.width*scale,h=im.height*scale;ctx.drawImage(im,el.x*s+(el.w*s-w)/2,el.y*s+(el.h*s-h)/2,w,h);im.width=0;im.height=0;c.stepNoteLayout.blocks.push({type:'image',x:el.x*s,y:el.y*s,width:el.w*s,height:el.h*s});
        }else{
          const m=measure(doc,el),pad=inset(el);if(m.height>el.h+.7)throw new Error(`${n+1}ページの文章が枠に収まりません。枠を広げるか、文字を小さくしてください。`);
          if(el.decoration){ctx.fillStyle=el.background||'#fff1a8';ctx.fillRect(el.x*s,el.y*s,el.w*s,el.h*s);if(el.decoration==='stamp'){ctx.strokeStyle=el.color||'#c34253';ctx.lineWidth=Math.max(1,.45*s);ctx.strokeRect((el.x+.3)*s,(el.y+.3)*s,(el.w-.6)*s,(el.h-.6)*s);}}
          textStyle(ctx,el,factor);ctx.fillStyle=el.color||'#34435b';ctx.textAlign=el.align||'left';const x=(el.x+(el.align==='center'?el.w/2:el.align==='right'?el.w-pad:pad))*s;
          ctx.textBaseline='alphabetic';m.lines.forEach((line,i)=>{const y=(el.y+pad)*s+(i*m.line+m.baseline)*factor;if(m.rich)StepNoteRich.draw(ctx,el,m.rich[i],x,y,factor,factor);else ctx.fillText(line,x,y);});ctx.textBaseline='top';c.stepNoteLayout.blocks.push({type:'text',x:el.x*s,y:el.y*s,width:el.w*s,height:m.height*s,text:resolve(doc,el)});
        }
      }
      if(model.pageNumbers&&!p.pdf){ctx.textAlign='right';ctx.fillStyle='#92a0b5';ctx.font=`400 ${17*factor}px ${FONT}`;ctx.fillText(`${n+1} / ${model.pages.length}`,(dim.w-13)*s,(dim.h-8)*s);}
      if(layer!==c){base.drawImage(layer,0,0);c.stepNoteText=layer.stepNoteText;}
      c.setAttribute('aria-label',`PDF ${n+1}ページ`);c.setAttribute('role','img');output.push(c);await new Promise(requestAnimationFrame);
    }return output;
  }
  return{PW,PH,S,PT,FONT,font,empty,page,size,inset,text,resolve,measure,image,automatic,sanitise,render};
})();
