'use strict';
window.StepNoteOperations=(()=>{
  const verbs={click:'クリックします。',select:'選択します。',input:'入力します。',on:'オンにします。',check:'確認します。'};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function rect(value){if(!value||!['x','y','w','h'].every(k=>Number.isFinite(value[k])))throw Error('操作場所の座標が不正です。');const x=clamp(value.x,0,.995),y=clamp(value.y,0,.995);return{x,y,w:clamp(value.w,.005,1-x),h:clamp(value.h,.005,1-y)};}
  function sanitise(value,ids){if(!value)return null;return{rect:rect(value.rect),label:String(value.label||'').slice(0,100),verb:Object.hasOwn(verbs,value.verb)?value.verb:'click',captionId:ids?.get(value.captionId)||null,generatedText:String(value.generatedText||'').slice(0,4200),number:0};}
  function entries(doc){return(doc.pageLayout?.pages||[]).flatMap((p,index)=>p.elements.filter(e=>e.type==='image'&&e.operation).map(el=>({p,el,index}))).sort((a,b)=>a.index-b.index||a.el.y-b.el.y||a.el.x-b.el.x);}
  function sentence(op,n=op.number||1){const label=op.label.trim();return`${n}. ${label?'「'+label+'」を':'指定した箇所を'}${verbs[op.verb]||verbs.click}`;}
  function sync(doc){
    const texts=new Map((doc.pageLayout?.pages||[]).flatMap(p=>p.elements.filter(e=>e.type==='text').map(e=>[e.id,e])));
    entries(doc).forEach(({el},index)=>{const op=el.operation,n=index+1,t=texts.get(op.captionId),previous=op.generatedText||'',next=sentence(op,n);
      if(t&&!t.binding){if(t.text===previous||!t.text)t.text=next;else if(previous&&t.text.endsWith(previous))t.text=t.text.slice(0,-previous.length)+next;else if(previous&&/^\d+\. /.test(previous)){const prefix=previous.match(/^\d+\. /)[0];if(t.text.startsWith(prefix))t.text=n+'. '+t.text.slice(prefix.length);}}
      if(!t)op.captionId=null;op.number=n;op.generatedText=next;
    });
  }
  function draw(canvas,doc,el){
    const op=el.operation;if(!op)return canvas;const c=el.crop||{x:0,y:0,w:1,h:1},r=op.rect,w=canvas.width,h=canvas.height;
    const x=(r.x-c.x)/c.w*w,y=(r.y-c.y)/c.h*h,rw=r.w/c.w*w,rh=r.h/c.h*h;
    if(x+rw<=0||y+rh<=0||x>=w||y>=h)return canvas;
    const ctx=canvas.getContext('2d'),size=Math.max(12,Math.min(w,h)*.035),line=Math.max(2,Math.min(w,h)*.0045);
    ctx.save();ctx.strokeStyle='#465ce5';ctx.lineWidth=line;ctx.strokeRect(x,y,rw,rh);
    const bx=clamp(x,0,Math.max(0,w-size)),by=clamp(y-size*.7,0,Math.max(0,h-size));ctx.fillStyle='#465ce5';ctx.fillRect(bx,by,size,size);ctx.fillStyle='#fff';ctx.font=`600 ${size*.68}px "StepNote JP",sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(op.number||entries(doc).findIndex(a=>a.el.id===el.id)+1),bx+size/2,by+size/2);ctx.restore();return canvas;
  }
  return{verbs,rect,sanitise,entries,sentence,sync,draw};
})();
