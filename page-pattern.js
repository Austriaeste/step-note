'use strict';
window.StepNotePatternUI={install(hooks){
  const $=id=>document.getElementById(id),dialog=$('patternDialog');
  function count(){const n=dialog.querySelectorAll('[data-pattern-step]:checked').length;$('patternCount').textContent=`${n}枚を選択`;$('patternApply').disabled=!n;}
  function open(){
    if(hooks.blocked())return;const doc=hooks.doc(),page=hooks.page(),picked=hooks.selected(),defaults=new Set(picked.length?picked:page?.elements.filter(e=>e.type==='image').map(e=>e.stepId)||[]),list=$('patternSources');list.replaceChildren();
    $('patternStatus').textContent='';$('patternStatus').classList.remove('error');$('patternMode').value=page?'replace':'new';
    for(const step of doc.steps){const label=document.createElement('label');label.className='pattern-source';const check=document.createElement('input');check.type='checkbox';check.dataset.patternStep=step.id;check.checked=defaults.size?defaults.has(step.id):true;check.addEventListener('change',count);const image=document.createElement('img');image.src=step.image;image.alt='';const title=document.createElement('span');title.textContent=step.title||step.name;label.append(check,image,title);list.append(label);}
    dialog.showModal();count();
  }
  dialog.addEventListener('close',()=>hooks.controls());
  $('applyPagePattern').addEventListener('click',open);$('patternClose').addEventListener('click',()=>dialog.close());$('patternCancel').addEventListener('click',()=>dialog.close());
  $('patternAll').addEventListener('click',()=>{dialog.querySelectorAll('[data-pattern-step]').forEach(n=>n.checked=true);count();});$('patternNone').addEventListener('click',()=>{dialog.querySelectorAll('[data-pattern-step]').forEach(n=>n.checked=false);count();});
  $('patternApply').addEventListener('click',()=>{try{const ids=[...dialog.querySelectorAll('[data-pattern-step]:checked')].map(n=>n.dataset.patternStep);hooks.apply({type:dialog.querySelector('[name="pagePattern"]:checked').value,stepIds:ids,mode:$('patternMode').value});dialog.close();}catch(e){$('patternStatus').textContent=e.message;$('patternStatus').classList.add('error');}});
  return{isOpen:()=>dialog.open};
}};
