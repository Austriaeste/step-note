'use strict';
window.StepNoteIntakeLayout={build(doc,blocks,{pageId,newPage=false}={}){
  const M=StepNotePageModel,R=StepNoteRich,T=StepNoteTable,model=structuredClone(doc.pageLayout||M.empty()),ctx=document.createElement('canvas').getContext('2d');
  let index=Math.max(0,model.pages.findIndex(p=>p.id===pageId)),p=model.pages[index],y=18,first=null;
  if(!p){p=M.page();model.pages.push(p);index=model.pages.indexOf(p);}
  const bottom=()=>M.size(p).h-(model.pageNumbers===false?13:19),width=()=>M.size(p).w-26;
  function next(){if(model.pages.length>=80)throw Error('資料全体で80ページまでです。取り込む内容を分けてください。');p=M.page(p);model.pages.splice(++index,0,p);y=18;}
  if(p.pdf||newPage&&p.elements.length)next();else if(p.elements.length)y=Math.max(...p.elements.map(e=>e.y+e.h))+8;
  function add(el,gap=5){if(model.pages.reduce((n,p)=>n+p.elements.length,0)>=600)throw Error('配置は資料全体で600個までです。');p.elements.push(el);first ||= {id:el.id,pageId:p.id};y=el.y+el.h+gap;}
  for(const block of blocks){
    const flowId=crypto.randomUUID();let continuation=false;
    if(block.type==='text'){
      let remaining=block.text;if(!remaining.trim())continue;
      const level=Math.max(1,Math.min(6,block.level||2)),size=block.semantic==='heading'?[24,19,16,14,13,12][level-1]:block.semantic==='code'?10:11;
      while(remaining.length){
        const pad=block.semantic==='quote'||block.semantic==='code'?2:0,el=M.text(remaining,13,y,width(),5,size,{semantic:block.semantic||'paragraph',headingLevel:level,mono:!!block.mono,bold:block.semantic==='heading',flowId,continuation,...(pad?{decoration:'note',background:block.semantic==='code'?'#f0f3f8':'#edf2ff'}:{})});
        el.runs=R.normalise(block.runs,block.text);if(remaining!==block.text&&block.runs){const offset=block.text.length-remaining.length;el.runs=R.normalise(R.slice({...el,text:block.text,runs:block.runs},offset,block.text.length),remaining);}
        const lines=R.layout(ctx,el,remaining,(el.w-pad*2)*M.S),line=size*M.PT*1.5/M.S,available=bottom()-y-pad*2-1,max=Math.floor(available/line);
        if(max<1){next();continue;}
        let count=Math.min(max,lines.length),cut=lines[count-1].end||remaining.length;if(cut<remaining.length&&remaining[cut-1]==='\n'){if(count<2){next();continue;}cut=lines[--count-1].end;}let end=Math.min(16000,cut);
        // Avoid splitting a UTF-16 surrogate pair at the object length limit.
        if(end<remaining.length&&/[\uD800-\uDBFF]/.test(remaining[end-1]))end--;
        if(end<1)throw Error('文章を配置できません。用紙または文字サイズを見直してください。');
        el.text=remaining.slice(0,end);el.runs=R.normalise(R.slice({...el,text:remaining},0,end),el.text);if(!el.runs)delete el.runs;
        el.h=M.measure(doc,el).height+.6;add(el,block.semantic==='heading'?4:5);remaining=remaining.slice(end);continuation=true;if(remaining)next();
      }
    }else if(block.type==='table'){
      const cols=Math.max(...block.cells.map(r=>r.length));if(cols<1||cols>12)throw Error('表は1〜12列で取り込んでください。');
      const source=block.cells.map(row=>Array.from({length:cols},(_,c)=>String(row[c]??''))),header=block.header===true&&source.length>1,headerRow=header?source[0]:null;let offset=0;
      while(offset<source.length){
        if(bottom()-y<15)next();const repeated=continuation&&header?[headerRow]:[],maxRows=Math.min(30,Math.floor(240/cols));let chosen=null,take=0;
        for(let n=1;n<=maxRows-repeated.length&&offset+n<=source.length;n++){
          const cells=[...repeated,...source.slice(offset,offset+n)],config=T.normalise({rows:cells.length,cols,cells,header:header||block.header===true}),el={id:crypto.randomUUID(),type:'table',...config,x:13,y,w:width(),h:0,flowId,continuation};el.h=T.metrics(el).required;
          if(el.h>bottom()-y+.01)break;chosen=el;take=n;
        }
        if(chosen&&header&&!continuation&&source.length>1&&chosen.rows===1)chosen=null;
        if(!chosen){if(y>18.1){next();continue;}throw Error('表の1つの行がページに収まりません。長いセルの文章を分けてください。');}
        if(continuation&&header&&chosen.rows===1)throw Error('表の見出しが大きすぎます。');
        add(chosen);offset+=take;continuation=true;if(offset<source.length)next();
      }
    }else if(block.type==='image'&&block.step){
      const ratio=block.step.width/block.step.height,maxH=Math.min(110,M.size(p).h-48),w=Math.min(width(),maxH*ratio),h=w/ratio;if(y+h>bottom())next();
      add({id:crypto.randomUUID(),type:'image',stepId:block.step.id,x:13+(width()-w)/2,y,w,h,lockRatio:true,flowId});
      if(block.alt&&block.alt!=='画像'){const el=M.text(block.alt,13,y,width(),8,9,{color:'#7c8ca5'});el.h=M.measure(doc,el).height+.5;if(y+el.h>bottom())next();el.y=y;add(el);}
    }
  }
  const candidate={...doc,pageLayout:model};if(T.count(candidate)>T.MAX_CELLS)throw Error('表は資料全体で6,000セルまでです。');
  return{layout:model,first};
}};
