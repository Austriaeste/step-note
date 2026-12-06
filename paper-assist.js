'use strict';
window.StepNotePaperAssist={install(hooks){
  const $=id=>document.getElementById(id),M=StepNotePageModel,O=StepNoteOperations;
  function button(parent,id,label,action){const b=document.createElement('button');b.id=id;b.className='secondary';b.textContent=label;b.addEventListener('click',action);$(parent).append(b);return b;}
  let form=null,pointer=null,docRef=hooks.doc();
  const template=document.createElement('template');template.innerHTML=`<section id="paperAssistPanel" class="paper-assist-panel" hidden aria-label="操作場所と説明文"><p id="operationHint">画像の操作場所をクリック、またはドラッグで囲んでください。</p><div class="operation-fields"><label>項目名<input id="operationLabel" maxlength="100" placeholder="例：保存"></label><label>動作<select id="operationVerb"><option value="click">クリック</option><option value="select">選択</option><option value="input">入力</option><option value="on">オンにする</option><option value="check">確認</option></select></label><label>説明文<select id="operationMode"><option value="replace">この説明を書き換える</option><option value="keep">今の説明を保つ</option></select></label><button id="operationPick" class="secondary">場所を選び直す</button><button id="operationApply" class="primary">枠・番号と説明を反映</button><button id="operationRemove" class="danger-text">操作の枠を外す</button><button id="operationCancel" class="quiet">閉じる</button></div><p id="operationSentence" class="operation-sentence"></p></section><div id="paperAssistStatus" class="paper-assist-status" hidden><span id="paperAssistMessage" role="status"></span></div>`;
  $('selectionBar').after(template.content);
  button('contextTextActions','paperTargetFromText','操作場所を指定',begin);button('contextImageActions','paperTarget','操作場所を指定',begin);
  function status(text,error=false){$('paperAssistStatus').hidden=!text;$('paperAssistMessage').textContent=text;$('paperAssistStatus').classList.toggle('error',error);}
  function clearPointer(){pointer?.node.querySelector('.paper-operation-draft')?.remove();pointer=null;}
  function closeForm(){clearPointer();form?.preview?.remove();form=null;$('paperAssistPanel').hidden=true;$('pageBoard').classList.remove('operation-pick');}
  function preview(){if(!form)return;form.label=$('operationLabel').value;form.verb=$('operationVerb').value;form.mode=$('operationMode').value;$('operationSentence').textContent=form.mode==='keep'?'今の説明文を保持し、画像の操作場所だけ更新します。':O.sentence({...form,number:form.number||1});$('operationApply').disabled=!form.rect;}
  function begin(){
    const a=hooks.imageTarget();if(!a)return;document.activeElement?.blur?.();closeForm();hooks.select(a.el.id,a.p.id);const op=a.el.operation,body=hooks.caption(a),value=body?M.resolve(hooks.doc(),body):'',label=op?.label||value.match(/[「『]([^」』]+)[」』]/)?.[1]||'';
    form={id:a.el.id,rect:op?.rect?{...op.rect}:null,label,verb:op?.verb||'click',number:op?.number||O.entries(hooks.doc()).length+1,picking:!op,mode:op&&value!==op.generatedText?'keep':'replace'};
    $('operationLabel').value=label;$('operationVerb').value=form.verb;$('operationMode').value=form.mode;$('operationRemove').hidden=!op;$('paperAssistPanel').hidden=false;$('pageBoard').classList.toggle('operation-pick',form.picking);$('operationHint').textContent=form.picking?'画像の操作場所をクリック、またはドラッグで囲んでください。':'項目名・動作を直すと、枠・番号と説明をまとめて更新できます。';preview();status('');const node=[...document.querySelectorAll('.paper-item')].find(n=>n.dataset.id===a.el.id);node?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function contentRect(node,a){const r=node.getBoundingClientRect(),c=a.el.crop||{x:0,y:0,w:1,h:1},ratio=(a.step.width*c.w)/(a.step.height*c.h),scale=Math.min(r.width/(a.step.width*c.w),r.height/(a.step.height*c.h)),width=a.step.width*c.w*scale,height=width/ratio;return{left:r.left+(r.width-width)/2,top:r.top+(r.height-height)/2,width,height,c};}
  function point(e,r){return{x:r.c.x+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*r.c.w,y:r.c.y+Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*r.c.h};}
  function paint(){const p=pointer,r=p.bounds,box=p.node.getBoundingClientRect(),a=p.start,b=p.end,x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.abs(a.x-b.x),h=Math.abs(a.y-b.y);Object.assign(p.overlay.style,{left:(r.left-box.left+(x-r.c.x)/r.c.w*r.width)/box.width*100+'%',top:(r.top-box.top+(y-r.c.y)/r.c.h*r.height)/box.height*100+'%',width:w/r.c.w*r.width/box.width*100+'%',height:h/r.c.h*r.height/box.height*100+'%'});}
  $('pageBoard').addEventListener('pointerdown',e=>{
    if(!form?.picking||e.button!==0||e.target.closest('button'))return;const node=e.target.closest('.paper-item[data-type="image"]'),a=hooks.imageTarget();if(!node||node.dataset.id!==form.id||!a)return;
    e.preventDefault();e.stopImmediatePropagation();const r=contentRect(node,a);if(e.clientX<r.left||e.clientX>r.left+r.width||e.clientY<r.top||e.clientY>r.top+r.height){status('画像の内側を指定してください。');return;}
    clearPointer();form.preview?.remove();const overlay=document.createElement('div');overlay.className='paper-operation-draft';node.append(overlay);const start=point(e,r);pointer={node,overlay,bounds:r,start,end:start,startX:e.clientX,startY:e.clientY};paint();
  },true);
  document.addEventListener('pointermove',e=>{if(!pointer)return;pointer.end=point(e,pointer.bounds);paint();});
  document.addEventListener('pointerup',e=>{if(!pointer||!form)return;pointer.end=point(e,pointer.bounds);const p=pointer,c=p.bounds.c,moved=Math.hypot(e.clientX-p.startX,e.clientY-p.startY)>5;let w=moved?Math.max(.008,Math.abs(p.start.x-p.end.x)):Math.min(.16,c.w*.22),h=moved?Math.max(.008,Math.abs(p.start.y-p.end.y)):Math.min(.08,c.h*.14),x=moved?Math.min(p.start.x,p.end.x):p.end.x-w/2,y=moved?Math.min(p.start.y,p.end.y):p.end.y-h/2;x=Math.max(c.x,Math.min(c.x+c.w-w,x));y=Math.max(c.y,Math.min(c.y+c.h-h,y));form.rect=O.rect({x,y,w,h});pointer.start={x:form.rect.x,y:form.rect.y};pointer.end={x:form.rect.x+form.rect.w,y:form.rect.y+form.rect.h};paint();form.preview=pointer.overlay;pointer=null;form.picking=false;$('pageBoard').classList.remove('operation-pick');$('operationHint').textContent='場所を指定しました。項目名と動作を確認して反映できます。';preview();$('operationLabel').focus();});
  document.addEventListener('pointercancel',clearPointer);
  $('operationLabel').addEventListener('input',preview);$('operationVerb').addEventListener('change',preview);$('operationMode').addEventListener('change',preview);
  $('operationPick').addEventListener('click',()=>{if(form){form.picking=true;$('pageBoard').classList.add('operation-pick');$('operationHint').textContent='画像の操作場所をクリック、またはドラッグで囲んでください。';}});
  $('operationCancel').addEventListener('click',()=>{closeForm();status('');});
  $('operationApply').addEventListener('click',async()=>{if(!form?.rect)return;try{preview();await hooks.applyOperation({...form});closeForm();status('枠・番号と説明文を反映しました。「戻す」で取り消せます。');}catch(e){status(e.message,true);}});
  $('operationRemove').addEventListener('click',async()=>{if(!form)return;try{await hooks.removeOperation(form.id);closeForm();status('操作の枠を外しました。説明文は保持しています。');}catch(e){status(e.message,true);}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&form&&!e.isComposing){e.preventDefault();e.stopImmediatePropagation();closeForm();status('');}},true);
  function update(){
    if(hooks.doc()!==docRef){docRef=hooks.doc();closeForm();status('');}
    const image=hooks.imageTarget();$('paperTargetFromText').hidden=!image;$('paperTarget').hidden=!image;
    if(form&&image?.el.id!==form.id)closeForm();if(form)preview();
  }
  return{update,close:()=>{closeForm();status('');},get picking(){return!!form?.picking;}};
}};
