'use strict';
window.StepNoteArrange=(()=>{
  const M=StepNotePageModel,GAP=7;
  const rect=items=>({x:Math.min(...items.map(e=>e.x)),y:Math.min(...items.map(e=>e.y)),right:Math.max(...items.map(e=>e.x+e.w)),bottom:Math.max(...items.map(e=>e.y+e.h))});
  const overlapsX=(a,b)=>a.x<b.right-.3&&a.right>b.x+.3;
  function units(page){
    const groups=new Map();for(const e of page.elements){const key=e.groupId||e.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);}
    return [...groups.values()].map(elements=>({elements,b:rect(elements)})).sort((a,b)=>a.b.y-b.b.y||a.b.x-b.b.x);
  }
  function header(unit){return unit.elements.every(e=>!e.stepId)&&(unit.elements.some(e=>e.binding==='documentTitle')||unit.b.y<33&&unit.b.bottom<55);}
  function pageTop(page){const h=units(page).filter(header);return Math.max(13,...h.map(u=>u.b.bottom+9));}
  function newPage(doc,reference){const p=M.page(reference),width=M.size(p).w-26,title=M.text('',13,15,width,15,17,{binding:'documentTitle',bold:true,color:'#263b55'});title.h=Math.max(12,M.measure(doc,title).height+1);p.elements.push(M.text('操作手順書',13,7,width,5,8,{color:'#8798b2'}),title);return p;}
  function check(model){if(model.pages.length>80)throw Error('ページは80ページまでです。文章を分けて調整してください。');if(model.pages.reduce((n,p)=>n+p.elements.length,0)>600)throw Error('配置は合計600個までです。文章を分けて調整してください。');}
  function expand(doc,unit){
    const old=new Map(unit.elements.map(e=>[e.id,{...e}])),ordered=[...unit.elements].sort((a,b)=>a.y-b.y||a.x-b.x),done=[];
    for(const e of ordered){
      if(e.type==='text')e.h=Math.max(e.h,M.measure(doc,e).height+1);else if(e.type==='table')e.h=Math.max(e.h,StepNoteTable.metrics(e).required);
      const o=old.get(e.id);for(const previous of done){const po=old.get(previous.id);if(o.y>=po.y+po.h-.5&&overlapsX({x:o.x,right:o.x+o.w},{x:po.x,right:po.x+po.w}))e.y=Math.max(e.y,previous.y+previous.h+Math.max(0,o.y-po.y-po.h));}
      done.push(e);
    }
    return{elements:unit.elements,b:rect(unit.elements)};
  }
  function fragments(doc,unit,capacity){
    if(unit.b.bottom-unit.b.y<=capacity+.01)return[unit];
    const pieces=[];
    for(const old of [...unit.elements].sort((a,b)=>a.y-b.y||a.x-b.x)){
      const e=structuredClone(old);
      if(e.type==='text'&&e.h>capacity){
        const m=M.measure(doc,e),line=m.line/M.S,count=Math.max(1,Math.floor((capacity-1-M.inset(e)*2)/line)-1);
        for(let offset=0;offset<m.lines.length;offset+=count){const source=StepNoteRich.layout(document.createElement('canvas').getContext('2d'),e,M.resolve(doc,e),(e.w-M.inset(e)*2)*M.S),from=source[offset]?.start||0,to=source[Math.min(source.length-1,offset+count-1)]?.end||M.resolve(doc,e).length,t={...e,id:offset?crypto.randomUUID():e.id,text:M.resolve(doc,e).slice(from,to),groupId:crypto.randomUUID(),flowId:e.flowId||e.id,continuation:offset>0||e.continuation};delete t.binding;delete t.suffix;const runs=StepNoteRich.normalise(StepNoteRich.slice({...e,text:M.resolve(doc,e)},from,to),t.text);if(runs)t.runs=runs;else delete t.runs;t.h=M.measure(doc,t).height+1;pieces.push({elements:[t],b:rect([t])});}
      }else{
        if(e.type==='table'&&e.h>capacity)throw Error('表がページに収まりません。表の文字・行数・幅を調整してください。');
        if(e.h>capacity){const scale=capacity/e.h,w=e.w*scale;e.x+=(e.w-w)/2;e.w=w;e.h=capacity;}
        e.groupId=crypto.randomUUID();pieces.push({elements:[e],b:rect([e])});
      }
    }
    return pieces;
  }
  function space(page,b,y,bottom){
    let next=Math.max(pageTop(page),y);
    for(let n=0;n<605;n++){
      const hits=page.elements.map(e=>({x:e.x,y:e.y,right:e.x+e.w,bottom:e.y+e.h})).filter(r=>overlapsX(b,r)&&next<r.bottom+GAP-.1&&next+(b.bottom-b.y)>r.y-GAP+.1);
      if(!hits.length)return next+(b.bottom-b.y)<=bottom+.01?next:null;
      const pushed=Math.max(...hits.map(r=>r.bottom+GAP));if(pushed<=next+.01)return null;next=pushed;if(next+(b.bottom-b.y)>bottom+.01)return null;
    }
    throw Error('配置を調整できませんでした。文章枠を分けてください。');
  }
  function pack(doc,model,entries){
    const pageBottom=p=>M.size(p).h-(model.pageNumbers===false?6:16);
    let minimum=0,splits=0,moved=0;
    for(const entry of entries){
      const reference=model.pages[entry.pageIndex],prototype=newPage(doc,reference),capacity=pageBottom(reference)-Math.max(pageTop(reference),pageTop(prototype));if(capacity<12)throw Error('見出しの高さを小さくしてから、配置を調整してください。');
      const parts=fragments(doc,entry.unit,capacity);splits+=parts.length-1;
      for(const part of parts){
        let index=Math.max(entry.pageIndex,minimum),placed=false;
        while(!placed){
          if(index>=80)throw Error('ページは80ページまでです。文章を分けて調整してください。');
          while(model.pages.length<=index)model.pages.push(newPage(doc,reference));
          const p=model.pages[index],preferred=index===entry.pageIndex?part.b.y:pageTop(p),y=part.b.right>M.size(p).w-5?null:space(p,part.b,preferred,pageBottom(p));
          if(y===null){index++;continue;}
          const delta=y-part.b.y;for(const e of part.elements){e.y+=delta;p.elements.push(e);}if(index!==entry.pageIndex||Math.abs(delta)>.1)moved++;minimum=index;placed=true;
        }
      }
    }
    check(model);return{layout:model,splits,moved};
  }
  function reflow(doc,{pageId,elementId}={}){
    if(!doc.pageLayout?.pages.length)throw Error('ページを追加してください。');
    const model=structuredClone(doc.pageLayout),start=Math.max(0,model.pages.findIndex(p=>p.id===pageId)),first=units(model.pages[start]),chosen=elementId&&first.find(u=>u.elements.some(e=>e.id===elementId));
    const entries=[];
    for(let index=start;index<model.pages.length;index++){
      const keep=[];
      for(const unit of units(model.pages[index])){
        const selected=chosen&&unit.elements.some(e=>chosen.elements.some(a=>a.id===e.id));
        const fixed=(!selected&&header(unit))||(index===start&&chosen&&!selected&&unit.b.y<chosen.b.y-.5);
        if(fixed)keep.push(...unit.elements);else entries.push({unit:expand(doc,unit),pageIndex:index});
      }
      model.pages[index].elements=keep;
    }
    if(!entries.length)throw Error('整える文章がありません。文章枠を選んでください。');
    return pack(doc,model,entries);
  }
  const fitted=(step,maxW,maxH)=>{const scale=Math.min(maxW/step.width,maxH/step.height);return{w:Math.max(5,step.width*scale),h:Math.max(3,step.height*scale)};};
  function single(doc,step,type,crop,page){
    const dimensions=M.size(page),width=dimensions.w-26,imageWidth=(width-7)*.59,bodyWidth=width-imageWidth-7;
    const groupId=crypto.randomUUID(),items=[],title=M.text('',13,0,width,12,13,{binding:'stepTitle',stepId:step.id,bold:true,groupId});title.h=Math.max(9,M.measure(doc,title).height+1);items.push(title);
    const y=title.h+5,side=type==='beside',size=fitted(step,side?imageWidth:width,Math.min(side?92:80,dimensions.h*.32)),image={id:crypto.randomUUID(),type:'image',stepId:step.id,x:side?13:13+(width-size.w)/2,y,w:size.w,h:size.h,lockRatio:true,groupId};if(crop)image.crop=structuredClone(crop);items.push(image);
    const body=M.text('',side?13+imageWidth+7:13,side?y:y+size.h+6,side?bodyWidth:width,side?26:15,11,{binding:'stepDescription',stepId:step.id,groupId});body.h=Math.max(body.h,M.measure(doc,body).height+1);items.push(body);return{elements:items,b:rect(items)};
  }
  function comparison(doc,steps,crops,page){
    const groupId=crypto.randomUUID(),items=[],width=(M.size(page).w-34)/2,labels=[];
    for(const [i,step]of steps.entries()){
      const x=13+i*(width+8),label=M.text(i?'操作後':'操作前',x,0,width,7,10,{bold:true,color:'#465ce5',groupId,stepId:step.id}),title=M.text('',x,10,width,10,11,{binding:'stepTitle',stepId:step.id,bold:true,groupId});title.h=Math.max(9,M.measure(doc,title).height+1);items.push(label,title);labels.push(title);
    }
    const y=Math.max(...labels.map(e=>e.y+e.h))+5,sizes=steps.map(s=>fitted(s,width,Math.min(85,M.size(page).h*.32))),captionY=y+Math.max(...sizes.map(s=>s.h))+6;
    for(const [i,step]of steps.entries()){
      const x=13+i*(width+8),size=sizes[i],im={id:crypto.randomUUID(),type:'image',stepId:step.id,x:x+(width-size.w)/2,y,w:size.w,h:size.h,lockRatio:true,groupId};if(crops.get(step.id))im.crop=structuredClone(crops.get(step.id));items.push(im);
      const body=M.text('',x,captionY,width,18,11,{binding:'stepDescription',stepId:step.id,groupId});body.h=Math.max(18,M.measure(doc,body).height+1);items.push(body);
    }
    return{elements:items,b:rect(items)};
  }
  function pattern(doc,{type,stepIds,pageId,mode='replace'}={}){
    if(!['below','beside','compare'].includes(type))throw Error('配置パターンを選んでください。');
    const steps=stepIds.map(id=>doc.steps.find(s=>s.id===id)).filter(Boolean);if(!steps.length)throw Error('配置する画像を選んでください。');if(type==='compare'&&steps.length!==2)throw Error('操作前・操作後は画像を2枚選んでください。');
    const model=structuredClone(doc.pageLayout||M.empty()),crops=new Map();let index=model.pages.findIndex(p=>p.id===pageId);
    if(mode==='new'||index<0){const reference=model.pages[index]||model.pages.at(-1);index=model.pages.length;model.pages.push(newPage(doc,reference));}
    const p=model.pages[index],ids=new Set(steps.map(s=>s.id));for(const e of p.elements)if(e.type==='image'&&e.crop&&!crops.has(e.stepId))crops.set(e.stepId,e.crop);
    if(mode==='replace')p.elements=p.elements.filter(e=>!ids.has(e.stepId));
    const groups=type==='compare'?[comparison(doc,steps,crops,p)]:steps.map(s=>single(doc,s,type,crops.get(s.id),p)),y=pageTop(p);
    for(const group of groups){for(const e of group.elements)e.y+=y;group.b=rect(group.elements);}
    const result=pack(doc,model,groups.map(unit=>({unit,pageIndex:index})));result.layout.knownSteps=[...new Set([...(model.knownSteps||[]),...stepIds])];result.focusId=groups[0].elements.find(e=>e.type==='image')?.id;return result;
  }
  return{reflow,pattern};
})();
