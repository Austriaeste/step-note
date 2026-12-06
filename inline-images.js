'use strict';
window.StepNoteInlineImages={install(hooks){
  const $=id=>document.getElementById(id),imageDialog=$('imageEditorDialog'),cropDialog=$('cropDialog');
  const parking=document.createElement('div');parking.id='inlineImageParking';parking.hidden=true;document.body.append(parking);
  const viewport=document.createElement('div');viewport.className='inline-image-viewport';parking.append(viewport);
  let mode=null,targetId=null,currentCanvas=null,viewCrop=null;
  imageDialog.classList.add('inline-image-tools');cropDialog.classList.add('inline-crop-tools');
  $('pageBoard').before(imageDialog,cropDialog);$('dropZone').hidden=true;
  const toolFooter=imageDialog.querySelector('footer');toolFooter.querySelector('span').textContent='注釈は同じ素材を使う配置にも反映します。';$('doneImageEditor').textContent='注釈を終える';
  imageDialog.querySelector('header').hidden=true;imageDialog.querySelector('.zoom-control').hidden=true;
  const hint=$('toolHint');hint.classList.add('inline-tool-hint');toolFooter.prepend(hint);toolFooter.insertBefore($('exportImage'),$('doneImageEditor'));$('exportImage').textContent='素材PNGを保存';
  $('imageCanvas').addEventListener('pointerdown',e=>e.stopPropagation());$('cropCanvas').addEventListener('pointerdown',e=>e.stopPropagation());
  function target(){return targetId&&hooks.find(targetId);}
  function park(){if(currentCanvas){viewport.append(currentCanvas);parking.append(viewport);}}
  function fit(){
    if(!mode||!currentCanvas)return;const a=target(),node=a&&[...document.querySelectorAll('.paper-item')].find(n=>n.dataset.id===targetId);
    if(!a||!node)return;
    const crop=viewCrop==='placement'?{x:0,y:0,w:1,h:1}:a.el.crop||{x:0,y:0,w:1,h:1},w=Math.max(1,currentCanvas.width),h=Math.max(1,currentCanvas.height),scale=Math.min(node.clientWidth/(w*crop.w),node.clientHeight/(h*crop.h)),cw=w*crop.w*scale,ch=h*crop.h*scale;
    Object.assign(viewport.style,{left:(node.clientWidth-cw)/2+'px',top:(node.clientHeight-ch)/2+'px',width:cw+'px',height:ch+'px'});
    Object.assign(currentCanvas.style,{position:'absolute',left:-crop.x*w*scale+'px',top:-crop.y*h*scale+'px',width:w*scale+'px',height:h*scale+'px',maxWidth:'none',margin:'0',boxShadow:'none',borderRadius:'0',touchAction:'none'});
    node.append(viewport);node.classList.add('inline-image-active');
  }
  function end(){
    const old=targetId;park();document.querySelectorAll('.inline-image-active').forEach(n=>n.classList.remove('inline-image-active'));mode=null;targetId=null;currentCanvas=null;viewCrop=null;return old;
  }
  function closeAnnotation(){if(mode!=='annotation')return;end();if(imageDialog.open)imageDialog.close();}
  function cancel(){if(mode==='crop')StepNoteCrop.cancel();else closeAnnotation();}
  async function openAnnotation(stepId){
    cancel();const a=await hooks.ensure(stepId);if(!a)return false;mode='annotation';targetId=a.el.id;currentCanvas=$('imageCanvas');viewCrop='source';viewport.append(currentCanvas);imageDialog.show();fit();const node=[...document.querySelectorAll('.paper-item')].find(n=>n.dataset.id===targetId);node?.scrollIntoView({block:'nearest',inline:'nearest'});return true;
  }
  async function openCrop({canvas,scope='placement',stepId}={}){
    closeAnnotation();const a=stepId?await hooks.ensure(stepId):hooks.target();if(!a)return false;
    mode='crop';targetId=a.el.id;currentCanvas=canvas;viewCrop=scope;viewport.append(canvas);cropDialog.show();fit();const node=[...document.querySelectorAll('.paper-item')].find(n=>n.dataset.id===targetId);node?.scrollIntoView({block:'nearest',inline:'nearest'});return true;
  }
  function finishCrop(){if(mode==='crop')end();if(cropDialog.open)cropDialog.close();}
  function afterRender(){if(!mode)return;if(!target()){cancel();return;}fit();}
  function beforeSelection(id){if(mode&&id!==targetId)cancel();}
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mode&&!e.isComposing){e.preventDefault();e.stopImmediatePropagation();cancel();}},true);
  window.addEventListener('resize',fit);
  return{openAnnotation,openCrop,finishCrop,closeAnnotation,cancel,fit,beforeRender:park,afterRender,beforeSelection,target,validate:()=>{if(mode&&!target()?.step)cancel();},isOpen:()=>mode==='annotation',get active(){return!!mode;}};
}};
