'use strict';
window.StepNoteRich=(()=>{
  const flags=r=>({...(r.bold?{bold:true}:{}),...(r.italic?{italic:true}:{}),...(r.code?{code:true}:{}),...(safeLink(r.href)?{href:safeLink(r.href)}:{})});
  function safeLink(value){const s=String(value||'').trim();return /^(https?:\/\/|mailto:)/i.test(s)&&!/[\x00-\x20<>"']/u.test(s)?s.slice(0,2000):'';}
  function merge(input){const out=[];for(const r of input){if(!r.text)continue;const style=flags(r),last=out.at(-1);if(last&&JSON.stringify(flags(last))===JSON.stringify(style))last.text+=r.text;else out.push({text:String(r.text),...style});}return out;}
  function normalise(input,text){
    if(!Array.isArray(input)||input.length>4000)return null;
    const out=merge(input.filter(r=>r&&typeof r.text==='string'));
    if(out.map(r=>r.text).join('')!==text||!out.some(r=>r.bold||r.italic||r.code||r.href))return null;
    return out;
  }
  function runs(el,value=el.text||''){return normalise(el.binding?null:el.runs,value)||[{text:value}];}
  function edited(el,oldValue,newValue){
    if(!el.runs||el.binding)return;const old=runs(el,oldValue).flatMap(r=>Array.from(r.text,ch=>({text:ch,...flags(r)}))),next=Array.from(newValue);let a=0,b=0;
    while(a<old.length&&a<next.length&&old[a].text===next[a])a++;
    while(b<old.length-a&&b<next.length-a&&old[old.length-1-b].text===next[next.length-1-b])b++;
    const inherited=flags(old[a-1]||old[a]||{});delete inherited.href;
    const value=merge([...old.slice(0,a),...next.slice(a,next.length-b).map(text=>({text,...inherited})),...old.slice(old.length-b)]);
    const clean=normalise(value,newValue);if(clean)el.runs=clean;else delete el.runs;
  }
  function font(ctx,el,run={},scale=1){const M=StepNotePageModel;ctx.font=`${run.italic?'italic ':''}${el.bold||run.bold?'600':'400'} ${el.fontSize*M.PT*scale}px ${M.font(el)}`;ctx.fontKerning='none';}
  function layout(ctx,el,value,width,scale=1){
    const lines=[];let line=[],x=0,position=0,start=0;
    const finish=(end=position)=>{lines.push({runs:line,text:line.map(r=>r.text).join(''),width:x,start,end});line=[];x=0;start=end;};
    for(const run of runs(el,value)){
      for(const ch of Array.from(run.text)){
        if(ch==='\r'){position++;continue;}if(ch==='\n'){position++;finish();continue;}
        font(ctx,el,run,scale);let last=line.at(-1),same=last&&JSON.stringify(flags(last))===JSON.stringify(flags(run));
        const delta=same?ctx.measureText(last.text+ch).width-last.width:ctx.measureText(ch).width;
        if(x>0&&x+delta>width+.001){finish();last=null;same=false;}
        if(same){last.text+=ch;const w=ctx.measureText(last.text).width;x+=w-last.width;last.width=w;}
        else{const w=ctx.measureText(ch).width;line.push({text:ch,width:w,...flags(run)});x+=w;}position+=ch.length;
      }
    }
    finish();return lines;
  }
  function draw(ctx,el,line,x,y,scale=1,advance=1){
    ctx.save();ctx.textAlign='left';x-=el.align==='center'?line.width*advance/2:el.align==='right'?line.width*advance:0;
    for(const r of line.runs){font(ctx,el,r,scale);ctx.fillText(r.text,x,y);if(r.href){ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=Math.max(.6,scale);ctx.beginPath();ctx.moveTo(x,y+2*scale);ctx.lineTo(x+r.width*advance,y+2*scale);ctx.stroke();}x+=r.width*advance;}
    ctx.restore();
  }
  function dom(node,el,value){
    if(node.isContentEditable)return;const signature=JSON.stringify([value,el.runs]);if(node.dataset.richSignature===signature)return;node.dataset.richSignature=signature;node.replaceChildren();
    for(const r of runs(el,value)){const span=document.createElement('span');span.textContent=r.text;if(r.bold)span.style.fontWeight='600';if(r.italic)span.style.fontStyle='italic';if(r.href){span.style.textDecoration='underline';span.title=r.href;}node.append(span);}
  }
  function html(el,escape,value=el.text||'',{breaks=false}={}){
    return runs(el,value).map(r=>{let s=escape(r.text);if(breaks)s=s.replace(/\n/g,'<br>');if(r.code)s=`<code>${s}</code>`;if(r.italic)s=`<em>${s}</em>`;if(r.bold)s=`<strong>${s}</strong>`;if(r.href)s=`<a href="${escape(r.href)}">${s}</a>`;return s;}).join('');
  }
  function slice(el,start,end){let offset=0;return merge(runs(el).flatMap(r=>{const a=Math.max(0,start-offset),b=Math.min(r.text.length,end-offset);offset+=r.text.length;return b>a?[{...r,text:r.text.slice(a,b)}]:[];}));}
  return{safeLink,merge,normalise,runs,edited,font,layout,draw,dom,html,slice};
})();
