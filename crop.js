'use strict';
window.StepNoteCrop=(()=>{
  const $=id=>document.getElementById(id);let source=null,box=null,start=null,complete=null,epoch=0;
  function draw(){if(!source)return;const c=$('cropCanvas');c.width=source.width;c.height=source.height;const ctx=c.getContext('2d');ctx.drawImage(source,0,0);if(box){ctx.fillStyle='#18244070';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(source,box.x,box.y,box.w,box.h,box.x,box.y,box.w,box.h);ctx.strokeStyle='#6574ef';ctx.lineWidth=Math.max(2,c.width/450);ctx.strokeRect(box.x,box.y,box.w,box.h);}window.StepNoteInlineHost?.fit();$('cropApply').disabled=!box||box.w<8||box.h<8;$('cropStatus').textContent=box?`選択範囲：${Math.round(box.w)} × ${Math.round(box.h)}px`:'残したい範囲を、画像上でドラッグしてください。';}
  function point(e){const c=$('cropCanvas'),r=c.getBoundingClientRect();return{x:Math.max(0,Math.min(c.width,(e.clientX-r.left)*c.width/r.width)),y:Math.max(0,Math.min(c.height,(e.clientY-r.top)*c.height/r.height))};}
  $('cropCanvas').addEventListener('pointerdown',e=>{if(e.button!==0||!source)return;start=point(e);box=null;e.preventDefault();e.stopPropagation();$('cropCanvas').setPointerCapture(e.pointerId);});
  $('cropCanvas').addEventListener('pointermove',e=>{if(!start)return;const p=point(e);box={x:Math.round(Math.min(start.x,p.x)),y:Math.round(Math.min(start.y,p.y)),w:Math.round(Math.abs(p.x-start.x)),h:Math.round(Math.abs(p.y-start.y))};draw();});
  $('cropCanvas').addEventListener('pointerup',e=>{if(!start)return;const p=point(e);box={x:Math.round(Math.min(start.x,p.x)),y:Math.round(Math.min(start.y,p.y)),w:Math.round(Math.abs(p.x-start.x)),h:Math.round(Math.abs(p.y-start.y))};start=null;draw();});
  $('cropCanvas').addEventListener('pointercancel',()=>{start=null;});
  function finish(value){epoch++;window.StepNoteInlineHost?.finishCrop();const done=complete;complete=null;source=null;box=null;start=null;$('cropCanvas').width=0;$('cropCanvas').height=0;done?.(value);}
  $('cropCancel').addEventListener('click',()=>finish(null));$('cropApply').addEventListener('click',()=>{if(box?.w>=8&&box?.h>=8)finish({...box});});
  $('cropReset').addEventListener('click',()=>{box=null;draw();});$('cropDialog').addEventListener('cancel',e=>{e.preventDefault();finish(null);});
  async function open(canvas,options={}){if(complete)finish(null);const token=++epoch;source=canvas;box=null;start=null;const promise=new Promise(resolve=>{complete=resolve;});draw();try{const mounted=await window.StepNoteInlineHost?.openCrop({canvas:$('cropCanvas'),...options});if(token!==epoch)return promise;if(!mounted){finish(null);return promise;}draw();}catch{if(token===epoch)finish(null);}return promise;}
  return{open,cancel:()=>{if(complete)finish(null);},isOpen:()=>!!complete};
})();
