'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const uid = () => crypto.randomUUID();
  const resource = path => new URL(path, location.href).href;
  const MAX_STEPS = 80, MAX_IMAGE_BYTES = 25 * 1024 * 1024;
  let doc = freshDocument(), tool = 'view', drag = null, selection = null, saveTimer = null;
  let saveChain = Promise.resolve(), toastTimer, images = new Map(), history = new Map();
  let pendingBusy = false;
  let renderEpoch = 0, previewVersion = 0, revision = 0, previewCache = null, pdfBusy = false;
  let workflow = null, fileBusy = false, documentEpoch = 0, resetting = false;
  let pageEditor=null, drawioImporter=null, projectGallery=null, heicUI=null, inlineImages=null, documentUI=null, sealUI=null, intakeUI=null, mailUI=null, memoUI=null;
  const textHistory=new Map(),textRedos=new Map(),imageRedos=new Map();let lastEditDomain='image',descriptionEdit=null,replacement=null,lastSourceChange=null;
  function freshDocument() {const pageLayout=StepNotePageModel.empty();pageLayout.knownSteps=[];pageLayout.pages.push(StepNotePageModel.page());return {format:'stepnote/v1',projectId:uid(),projectCreatedAt:Date.now(),pdfLayout:'free',title:'新しい操作手順書',author:'',steps:[],selectedId:null,pageLayout,workMemo:StepNoteMemo.empty()};}
  const current = () => doc.steps.find(s => s.id === doc.selectedId);
  const hasExportContent=()=>doc.pageLayout?doc.pageLayout.pages.some(p=>p.pdf||p.elements.length>0):!!doc.steps.length;
  const hasWork=()=>!!(doc.workMemo?.text?.length||doc.steps.length||doc.pageLayout?.pages?.some(p=>p.pdf||p.elements.length)||doc.pageLayout?.pages?.length>1||doc.author.trim()||(doc.title.trim()&&doc.title!=='新しい操作手順書'));
  function updatePdfLayoutOptions(){
    const free=!!doc.pageLayout;
    for(const o of $('pdfLayout').options)o.disabled=free?o.value!=='free':o.value==='free';
    if(free){doc.pdfLayout='free';$('pdfLayout').value='free';}
    else $('pdfLayout').value=['flow','compact','single'].includes(doc.pdfLayout)?doc.pdfLayout:'flow';
  }
  function toast(message, error = false) {
    clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.toggle('error', error); $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, error ? 8500 : 4500);
  }
  function cleanName(value, ext) { return (value || '操作手順書').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g,'').slice(0,100) + ext; }
  async function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const api = globalThis.chrome?.downloads;
    if (!api?.download || !api.onChanged || !api.search) {
      const a = document.createElement('a'); a.href = url; a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return {verified:false};
    }
    try {
      await new Promise((resolve, reject) => {
        let id, timer, settled = false;
        function finish(error) {
          if (settled) return;
          settled = true; clearTimeout(timer); api.onChanged.removeListener(changed);
          if (error) reject(error); else resolve();
        }
        function inspect(state, reason) {
          if (state === 'complete') finish();
          else if (state === 'interrupted') finish(new Error(reason === 'USER_CANCELED'
            ? '保存をキャンセルしました。現在の作業は残っています。'
            : '保存が中断されました。現在の作業は残っています。'));
        }
        function changed(delta) {
          if (delta.id === id) inspect(delta.state?.current, delta.error?.current);
        }
        api.onChanged.addListener(changed);
        timer = setTimeout(() => finish(new Error('保存の完了を確認できませんでした。現在の作業は残っています。Chromeのダウンロードを確認してください。')), 300000);
        (async () => {
          try {
            id = await api.download({url, filename:name, saveAs:true});
            if (!Number.isInteger(id)) throw new Error('保存をキャンセルしました。');
            const [item] = await api.search({id});
            if (item) inspect(item.state, item.error);
          } catch (error) {
            const cancelled = /cancel/i.test(error.message || '');
            finish(new Error(cancelled ? '保存をキャンセルしました。現在の作業は残っています。' : 'ファイルを保存できませんでした。現在の作業は残っています。'));
          }
        })();
      });
      return {verified:true};
    } finally { URL.revokeObjectURL(url); }
  }
  function scheduleSave() {
    if (resetting) return;
    revision++; previewCache = null; $('saveStatus').textContent = '保存中…'; clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 500);
  }
  function persist() {
    if (resetting) return saveChain;
    clearTimeout(saveTimer); saveTimer = null;
    const snapshot = structuredClone(doc), savedRevision = revision;
    saveChain = saveChain.catch(() => {}).then(() => StepDB.put('current', snapshot)).then(() => {
      StepNoteMemo.saved(snapshot);if (revision === savedRevision) $('saveStatus').textContent = '端末内に保存済み';
    }).catch(error => { $('saveStatus').textContent = '保存に失敗 — 作業を保存してください'; toast('端末内への保存に失敗しました。「作業を保存」でファイルへ書き出してください。', true); console.error(error); });
    return saveChain;
  }
  function loadImage(src) {
    if (!images.has(src)) {
      const p = new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('画像を読み込めませんでした。')); img.src = src; });
      images.set(src, p); if (images.size > 100) images.delete(images.keys().next().value);
    }
    return images.get(src);
  }
  function canvas(width, height) { const c = document.createElement('canvas'); c.width = width; c.height = height; return c; }
  function drawAnnotation(ctx, a, width, height) {
    const scale = Math.max(1.1, Math.min(width, height) / 500); ctx.save(); ctx.strokeStyle = a.color || '#ef4761'; ctx.fillStyle = a.color || '#ef4761'; ctx.lineWidth = 2.7 * scale; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (a.type === 'rect') ctx.strokeRect(a.x, a.y, a.w, a.h);
    if (a.type === 'mask') { ctx.fillStyle = '#202b3c'; ctx.fillRect(a.x, a.y, a.w, a.h); }
    if (a.type === 'arrow') {
      const angle = Math.atan2(a.y2 - a.y, a.x2 - a.x), length = 14 * scale;
      ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(a.x2,a.y2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(a.x2,a.y2); ctx.lineTo(a.x2-length*Math.cos(angle-.44),a.y2-length*Math.sin(angle-.44)); ctx.lineTo(a.x2-length*Math.cos(angle+.44),a.y2-length*Math.sin(angle+.44)); ctx.closePath(); ctx.fill();
    }
    if (a.type === 'number') {
      const r = 15 * scale; ctx.beginPath(); ctx.arc(a.x,a.y,r,0,Math.PI*2); ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * scale; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `700 ${17*scale}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(a.number),a.x,a.y+.5*scale);
    }
    ctx.restore();
  }
  async function renderAnnotated(step, masksOnly = false) {
    const img = await loadImage(step.image), c = canvas(img.naturalWidth,img.naturalHeight), ctx = c.getContext('2d'); ctx.drawImage(img,0,0);
    for (const a of step.annotations || []) if (!masksOnly || a.type === 'mask') drawAnnotation(ctx,a,c.width,c.height);
    await StepNoteText.source(step,c);return c;
  }
  window.StepNoteImage = {render:renderAnnotated};
  function imageState(step){return structuredClone({mermaidSource:step.mermaidSource||null,name:step.name,image:step.image,width:step.width,height:step.height,annotations:step.annotations,ocrText:step.ocrText,tokens:step.tokens,ocrItems:step.ocrItems||[],ocrScope:step.ocrScope||null,diagram:step.diagram||null,searchItems:step.searchItems??null});}
  function snapshot(step){const h=history.get(step.id)||[];h.push(imageState(step));if(h.length>20)h.shift();history.set(step.id,h);imageRedos.delete(step.id);lastEditDomain='image';lastSourceChange={kind:'image',id:step.id};}
  function updateControls() {
    memoUI?.update();documentUI?.update();sealUI?.update();intakeUI?.update();mailUI?.update();inlineImages?.validate();
    const step = current(); $('stepTitle').disabled = !step; $('stepDescription').disabled = !step;
    for (const id of ['deleteStep','duplicateStep','exportImage']) $(id).disabled = !step;
    $('undo').disabled=!step||(lastEditDomain==='description'?!canUndoText():!history.get(step.id)?.length);$('redo').disabled=!step||(lastEditDomain==='description'?!canRedoText():!imageRedos.get(step.id)?.length);$('replaceImage').disabled=!step||fileBusy||pdfBusy;$('showProjects').disabled=fileBusy||pdfBusy;$('showHeic').disabled=fileBusy||pdfBusy;$('undoDescription').disabled=!canUndoText();$('redoDescription').disabled=!canRedoText();
    $('preview').disabled = !hasExportContent() || pdfBusy || fileBusy; $('exportPdf').disabled = !hasExportContent() || pdfBusy || fileBusy;
    $('saveProject').disabled = pdfBusy || fileBusy; $('openProject').disabled = pdfBusy || fileBusy;
    $('exportHtml').disabled=!hasExportContent()||pdfBusy||fileBusy;
    $('exportMarkdown').disabled=!hasExportContent()||pdfBusy||fileBusy;
    $('previewExport').disabled=pdfBusy||fileBusy;
    $('exportMenu').toggleAttribute('disabled',pdfBusy||fileBusy||!hasExportContent());
    document.querySelectorAll('[data-tool]').forEach(b=>b.disabled=!step);
    updatePdfLayoutOptions();workflow?.update();pageEditor?.update();drawioImporter?.update();
  }
  function renderList() {
    const list = $('stepList'); list.replaceChildren(); $('stepCount').textContent=$('sidebarPages').classList.contains('active')?(doc.pageLayout?.pages.length||0):doc.steps.length;
    doc.steps.forEach((step, i) => {
      const li = document.createElement('li'); li.className = 'step-card' + (step.id === doc.selectedId ? ' active' : ''); li.draggable = true; li.tabIndex = 0; li.dataset.id = step.id;
      li.setAttribute('aria-label',`手順 ${i+1}: ${step.title}`); if (step.id === doc.selectedId) li.setAttribute('aria-current','step');
      const thumb = document.createElement('div'); thumb.className='step-thumb'; const img = document.createElement('img'); img.src=step.image; img.alt=''; thumb.append(img);
      const label = document.createElement('div'); label.className='step-card-title'; const n=document.createElement('b'); n.textContent=String(i+1).padStart(2,'0'); const t=document.createElement('span'); t.textContent=step.title || `手順 ${i+1}`; label.append(n,t); li.append(thumb,label);
      const place=document.createElement('button');place.className='place-on-page';place.textContent='＋ ページに置く';place.addEventListener('click',e=>{e.stopPropagation();pageEditor?.addStep(step.id);});li.append(place);
      li.addEventListener('click',()=>{selectStep(step.id);pageEditor?.selectAsset(step.id);}); li.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectStep(step.id);pageEditor?.selectAsset(step.id);}});
      li.addEventListener('dragstart',e=>{e.dataTransfer.setData('application/x-stepnote-id',step.id);e.dataTransfer.effectAllowed=pageEditor?.active?'copyMove':'move';li.classList.add('dragging');});
      li.addEventListener('dragend',()=>li.classList.remove('dragging'));
      li.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('application/x-stepnote-id')){e.preventDefault();li.classList.add('dragover');}});
      li.addEventListener('dragleave',()=>li.classList.remove('dragover'));
      li.addEventListener('drop',e=>{const id=e.dataTransfer.getData('application/x-stepnote-id');if(!id)return;e.preventDefault();e.stopPropagation();const from=doc.steps.findIndex(s=>s.id===id),to=doc.steps.findIndex(s=>s.id===step.id);if(from<0||from===to)return;const[moved]=doc.steps.splice(from,1);doc.steps.splice(to,0,moved);scheduleSave();renderList();fillDetails();});
      list.append(li);
    }); updateControls();
  }
  function fillDetails() {
    const step=current(); $('stepTitle').value=step?.title||''; $('stepDescription').value=step?.description||'';
    $('stepLabel').textContent=step?`素材 ${String(doc.steps.indexOf(step)+1).padStart(2,'0')}`:'素材 —'; updateControls();
  }
  async function paint() {
    if(!$('imageEditorDialog').open)return;const epoch=++renderEpoch,step=current();$('canvasContainer').hidden=!step;
    if(!step)return;
    try{
      const c=await renderAnnotated(step);if(!$('imageEditorDialog').open||epoch!==renderEpoch||current()?.id!==step.id)return;
      const target=$('imageCanvas'); target.width=c.width;target.height=c.height;target.getContext('2d').drawImage(c,0,0);
      const ctx=target.getContext('2d'),box=drag?dragBox(drag):selection;
      if(box){ctx.save();ctx.fillStyle='#465ce51a';ctx.fillRect(box.x,box.y,box.w,box.h);ctx.strokeStyle='#465ce5';ctx.lineWidth=Math.max(2,c.width/500);ctx.setLineDash([9,6]);ctx.strokeRect(box.x,box.y,box.w,box.h);ctx.restore();}
      if(drag?.tool==='arrow')drawAnnotation(ctx,{type:'arrow',x:drag.x,y:drag.y,x2:drag.x2,y2:drag.y2,color:$('annotationColor').value},c.width,c.height);
      if(inlineImages?.isOpen()){const a=inlineImages.target();if(a?.el.operation)StepNoteOperations.draw(target,doc,{...a.el,crop:null});}applyZoom(); $('imageName').textContent=step.name; $('imageSize').textContent=`${c.width} × ${c.height}`;
    }catch(e){toast(e.message,true);}
  }
  function applyZoom(){if(inlineImages?.active){inlineImages.fit();return;}const c=$('imageCanvas'),z=$('zoom').value;if(z==='fit'){c.style.width='100%';c.style.maxWidth=`${c.width}px`;}else{c.style.width=`${Math.round(c.width*Number(z))}px`;c.style.maxWidth='none';}}
  function setTool(value){tool=value;selection=null;drag=null;$('selectionActions').hidden=true;document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));$('imageCanvas').classList.toggle('drawing',tool!=='view');const hints={view:'画像の貼り付けは Ctrl＋V。注釈の取り消しは Ctrl＋Z。',crop:'残したい範囲をドラッグし、「切り抜く」を押してください。',arrow:'矢印の始点から終点へドラッグしてください。',rect:'強調したい範囲をドラッグしてください。',number:'クリックした場所に番号を追加します。',mask:'伏せたい範囲をドラッグしてください。'};$('toolHint').textContent=hints[tool];paint();}
  function selectStep(id){if(inlineImages?.isOpen()&&inlineImages.target()?.el.stepId!==id)inlineImages.cancel();doc.selectedId=id;setTool('view');renderList();fillDetails();scheduleSave();}
  async function prepareStep(src,name){const img=await loadImage(src);if(!img.naturalWidth||!img.naturalHeight)throw new Error('空の画像です。');let image=src,w=img.naturalWidth,h=img.naturalHeight;const scale=Math.min(1,4096/Math.max(w,h),Math.sqrt(12000000/(w*h)));if(scale<1||!/^data:image\/(png|jpeg|webp);base64,/i.test(src)){const c=canvas(Math.round(w*scale),Math.round(h*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);image=c.toDataURL('image/png');w=c.width;h=c.height;}return{id:uid(),name:String(name||'スクリーンショット').slice(0,250),title:'',description:'',image,width:w,height:h,annotations:[],ocrText:'',tokens:[],ocrItems:[],ocrScope:null};}
  async function addSources(sources, epoch=documentEpoch){let first=null;for(const source of sources){if(doc.steps.length>=MAX_STEPS){toast('1つの手順書は80手順までです。',true);break;}const step=await prepareStep(source.image,source.name);if(epoch!==documentEpoch)return null;if(doc.steps.reduce((n,s)=>n+s.image.length,0)+step.image.length>120*1024*1024){toast('画像の合計サイズが大きいため、別の手順書に分けてください。',true);break;}step.title=`手順 ${doc.steps.length+1}`;doc.steps.push(step);first??=step.id;}if(first){doc.selectedId=first;setTool('view');renderList();fillDetails();scheduleSave();}return first;}
  function readFile(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('ファイルを読み込めませんでした。'));r.readAsDataURL(file);});}
  async function imageFile(file){if(file.size>MAX_IMAGE_BYTES)throw Error('画像は1枚25MBまでです。');if(StepNoteHEIC.isHeic(file)){toast('HEICをJPEGへ変換しています…');const r=await StepNoteHEIC.convert(file);return{image:await readFile(r.blob),name:file.name.replace(/\.(heic|heif)$/i,'.jpg')};}if(!/^image\/(png|jpeg|webp)$/i.test(file.type)&&! /\.(png|jpe?g|webp)$/i.test(file.name))throw Error('PNG・JPEG・WebP・HEICの画像を選んでください。');return{image:await readFile(file),name:file.name};}
  async function importImages(files){if(!files.length)return;inlineImages?.cancel();if(fileBusy||document.getElementById('patternDialog')?.open||workflow?.isOpen()||StepNoteCrop.isOpen()||drawioImporter?.isOpen()||projectGallery?.isOpen()||heicUI?.isOpen())return;const epoch=documentEpoch,sources=[];fileBusy=true;updateControls();let rejected=0;try{for(const file of files){try{sources.push(await imageFile(file));}catch(e){rejected++;toast(e.message,true);}}if(epoch!==documentEpoch)return;const before=doc.steps.length;await addSources(sources,epoch);if(doc.steps.length>before)toast(`${doc.steps.length-before}枚の画像を追加しました。${rejected?' 読み込めなかった画像：'+rejected+'枚':''}`);}catch(e){toast(e.message,true);}finally{fileBusy=false;$('imageInput').value='';updateControls();}}
  function point(event){const c=$('imageCanvas'),r=c.getBoundingClientRect();return{x:Math.max(0,Math.min(c.width,(event.clientX-r.left)*c.width/r.width)),y:Math.max(0,Math.min(c.height,(event.clientY-r.top)*c.height/r.height))};}
  function dragBox(d){return{x:Math.round(Math.min(d.x,d.x2)),y:Math.round(Math.min(d.y,d.y2)),w:Math.round(Math.abs(d.x2-d.x)),h:Math.round(Math.abs(d.y2-d.y))};}
  $('imageCanvas').addEventListener('pointerdown',e=>{const step=current();if(!step||tool==='view'||e.button!==0)return;e.preventDefault();selection=null;$('selectionActions').hidden=true;const p=point(e);if(tool==='number'){snapshot(step);step.annotations.push({type:'number',...p,number:1+step.annotations.filter(a=>a.type==='number').length,color:$('annotationColor').value});scheduleSave();updateControls();paint();return;}drag={...p,x2:p.x,y2:p.y,tool,stepId:step.id};$('imageCanvas').setPointerCapture(e.pointerId);});
  $('imageCanvas').addEventListener('pointermove',e=>{if(!drag)return;const p=point(e);drag.x2=p.x;drag.y2=p.y;paint();});
  $('imageCanvas').addEventListener('pointerup',e=>{if(!drag)return;const d=drag,p=point(e);d.x2=p.x;d.y2=p.y;drag=null;const box=dragBox(d),step=current();if(!step||step.id!==d.stepId)return;
    if(d.tool==='arrow'){if(Math.hypot(d.x2-d.x,d.y2-d.y)>6){snapshot(step);step.annotations.push({type:'arrow',x:d.x,y:d.y,x2:d.x2,y2:d.y2,color:$('annotationColor').value});scheduleSave();}}
    else if(box.w>=8&&box.h>=8){if(d.tool==='crop'){selection=box;$('selectionActions').hidden=false;$('selectionLabel').textContent=`切り抜き範囲 ${box.w} × ${box.h}`;}
      else{snapshot(step);step.annotations.push({type:d.tool,...box,color:$('annotationColor').value});scheduleSave();}}
    updateControls();paint();});
  $('imageCanvas').addEventListener('pointercancel',()=>{drag=null;paint();});
  $('confirmSelection').addEventListener('click',async()=>{const step=current(),box=selection;if(!step||!box)return;try{const img=await loadImage(step.image);snapshot(step);const c=canvas(box.w,box.h);c.getContext('2d').drawImage(img,box.x,box.y,box.w,box.h,0,0,box.w,box.h);step.searchItems=[];step.image=c.toDataURL('image/png');step.width=box.w;step.height=box.h;step.annotations=step.annotations.map(a=>({...a,x:a.x-box.x,y:a.y-box.y,...(a.type==='arrow'?{x2:a.x2-box.x,y2:a.y2-box.y}:{})}));step.ocrText='';step.tokens=[];step.ocrItems=[];step.ocrScope=null;setTool('view');renderList();fillDetails();scheduleSave();toast('画像を切り抜きました。');}catch(e){toast(e.message,true);}});
  $('cancelSelection').addEventListener('click',()=>{selection=null;$('selectionActions').hidden=true;paint();});
  function undo(){const step=current(),h=step&&history.get(step.id);if(!h?.length)return;const r=imageRedos.get(step.id)||[];r.push(imageState(step));imageRedos.set(step.id,r);Object.assign(step,h.pop());selection=null;drag=null;$('selectionActions').hidden=true;scheduleSave();renderList();fillDetails();paint();}
  function redo(){const step=current(),r=step&&imageRedos.get(step.id);if(!r?.length)return;const h=history.get(step.id)||[];h.push(imageState(step));history.set(step.id,h);Object.assign(step,r.pop());selection=null;drag=null;$('selectionActions').hidden=true;scheduleSave();renderList();fillDetails();paint();}
  function undoCommand(){if(lastEditDomain==='description'&&canUndoText())undoText();else{lastEditDomain='image';undo();}}
  function redoCommand(){if(lastEditDomain==='description'&&canRedoText())redoText();else{lastEditDomain='image';redo();}}
  $('undo').addEventListener('click',undoCommand);$('redo').addEventListener('click',redoCommand);
  async function openSourceCrop(){
    const step=current();if(!step){toast('先に画像を追加・選択してください。');return;}
    const source=step.image,id=step.id;
    try{
      const preview=await renderAnnotated(step),box=await StepNoteCrop.open(preview,{scope:'source',stepId:step.id}),searchItems=preview.stepNoteText||[];preview.width=0;preview.height=0;
      if(!box)return;
      if(current()?.id!==id||step.image!==source)throw new Error('画像が変更されました。もう一度選択してください。');
      const img=await loadImage(source);snapshot(step);const c=canvas(box.w,box.h);c.getContext('2d').drawImage(img,box.x,box.y,box.w,box.h,0,0,box.w,box.h);
      step.searchItems=StepNoteText.cropped(searchItems,box);step.image=c.toDataURL('image/png');step.width=box.w;step.height=box.h;step.annotations=step.annotations.map(a=>({...a,x:a.x-box.x,y:a.y-box.y,...(a.type==='arrow'?{x2:a.x2-box.x,y2:a.y2-box.y}:{})}));
      step.ocrText='';step.tokens=[];step.ocrItems=[];step.ocrScope=null;setTool('view');renderList();fillDetails();scheduleSave();toast('画像を切り抜きました。');
    }catch(e){toast(e.message,true);}
  }
  function moveStep(delta){const step=current(),i=doc.steps.indexOf(step),target=i+delta;if(i<0||target<0||target>=doc.steps.length)return;[doc.steps[i],doc.steps[target]]=[doc.steps[target],doc.steps[i]];renderList();fillDetails();scheduleSave();}
  $('duplicateStep').addEventListener('click',()=>{const step=current();if(!step||doc.steps.length>=MAX_STEPS)return;const copy=structuredClone(step);copy.id=uid();copy.title+='（コピー）';doc.steps.splice(doc.steps.indexOf(step)+1,0,copy);selectStep(copy.id);});
  $('deleteStep').addEventListener('click',()=>{const step=current();if(!step||!confirm('この素材と、この素材を使っているすべての配置を削除します。素材の削除は取り消せません。よろしいですか？'))return;lastSourceChange=null;const i=doc.steps.indexOf(step);doc.steps.splice(i,1);if(doc.pageLayout){for(const p of doc.pageLayout.pages)p.elements=p.elements.filter(a=>a.stepId!==step.id);doc.pageLayout.knownSteps=(doc.pageLayout.knownSteps||[]).filter(id=>id!==step.id);}history.delete(step.id);doc.selectedId=doc.steps[Math.min(i,doc.steps.length-1)]?.id||null;renderList();fillDetails();paint();scheduleSave();});
  $('stepTitle').addEventListener('input',()=>{const step=current();if(step){step.title=$('stepTitle').value;renderList();scheduleSave();}});
  $('stepDescription').addEventListener('input',()=>{if(current()){current().description=$('stepDescription').value;scheduleSave();updateControls();}});
  $('documentTitle').addEventListener('input',()=>{doc.title=$('documentTitle').value;scheduleSave();updateControls();});$('documentAuthor').addEventListener('input',()=>{doc.author=$('documentAuthor').value;scheduleSave();});
  document.querySelectorAll('[data-tool]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.tool==='crop'){closeImageEditor();$('cropPageImage').click();}else{if(b.dataset.tool==='view')closeImageEditor();setTool(b.dataset.tool);if(b.dataset.tool==='view')toast('選択モードです。矢印や赤枠の追加を解除しました。');}}));$('zoom').addEventListener('change',applyZoom);
  $('addImages').addEventListener('click',()=>$('imageInput').click());$('quickDrawio').addEventListener('click',()=>$('importDrawio').click());$('imageInput').addEventListener('change',()=>importImages([...$('imageInput').files]));
  document.addEventListener('paste',e=>{if(e.defaultPrevented||document.querySelector('dialog[open]:not(.workspace-drawer)')||document.activeElement?.isContentEditable||['INPUT','TEXTAREA'].includes(document.activeElement?.tagName))return;const files=[...(e.clipboardData?.items||[])].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();importImages(files);}});
  $('dropZone').addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('dropZone').classList.add('drag-active');}});
  $('dropZone').addEventListener('dragleave',e=>{if(!$('dropZone').contains(e.relatedTarget))$('dropZone').classList.remove('drag-active');});
  $('dropZone').addEventListener('drop',e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();$('dropZone').classList.remove('drag-active');importImages([...e.dataTransfer.files]);});
  document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});document.addEventListener('drop',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
  async function exportProject({quiet=false}={}) {
    if (fileBusy || pdfBusy) return {ok:false,error:'保存中の処理が完了してから、もう一度お試しください。'};
    fileBusy = true; updateControls();
    try {
      const copy=StepNoteDocuments.prune(doc),blob=new Blob([JSON.stringify(copy)],{type:'application/json'});if(blob.size>160*1024*1024)throw Error('作業ファイルが160MBを超えます。資料を分けてください。');await StepDB.saveProject(copy,'saved');const result = await download(blob, cleanName(doc.title,'.stepnote'));
      if (!quiet) toast(result.verified ? '編集できる作業ファイルを保存しました。' : '作業ファイルの保存を開始しました。');
      return {ok:true,...result};
    } catch (error) {
      if (!quiet) toast(error.message,true);
      return {ok:false,error:error.message};
    } finally { fileBusy=false; updateControls(); }
  }
  $('saveProject').addEventListener('click',exportProject);
  $('openProject').addEventListener('click',()=>$('projectInput').click());
  function validateProject(input){if(input?.format!=='stepnote/v1'||!Array.isArray(input.steps)||input.steps.length>MAX_STEPS)throw new Error('StepNoteの作業ファイルを選んでください。');const output=freshDocument();if(typeof input.projectId==='string'&&/^[a-z\d-]{20,80}$/i.test(input.projectId))output.projectId=input.projectId;output.projectCreatedAt=Number.isFinite(input.projectCreatedAt)?input.projectCreatedAt:Date.now();const layoutIds=new Map();output.pdfAssets=StepNoteDocuments.sanitiseAssets(input.pdfAssets);output.pdfLayout=['flow','compact','single'].includes(input.pdfLayout)?input.pdfLayout:'flow';output.title=String(input.title||'操作手順書').slice(0,100);output.author=String(input.author||'').slice(0,80);output.workMemo=StepNoteMemo.normalise(input.workMemo);for(const s of input.steps){if(typeof s.image!=='string'||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(s.image)||s.image.length>36*1024*1024)throw new Error('作業ファイルの画像形式が不正です。');const id=uid();if(typeof s.id==='string')layoutIds.set(s.id,id);const annotations=(Array.isArray(s.annotations)?s.annotations:[]).slice(0,400).filter(a=>['arrow','rect','mask','number'].includes(a.type)).map(a=>{const n={type:a.type,color:/^#[a-f\d]{6}$/i.test(a.color)?a.color:'#ef4761'};for(const key of ['x','y','x2','y2','w','h','number'])if(Number.isFinite(a[key]))n[key]=Math.max(-50000,Math.min(50000,a[key]));if(!Number.isFinite(n.x)||!Number.isFinite(n.y))throw new Error('注釈の座標が不正です。');if(a.type==='arrow'&&(!Number.isFinite(n.x2)||!Number.isFinite(n.y2)))throw new Error('矢印の座標が不正です。');if(['rect','mask'].includes(a.type)&&(!(n.w>0)||!(n.h>0)))throw new Error('範囲の座標が不正です。');if(a.type==='number')n.number=Math.max(1,Math.min(999,Math.round(n.number||1)));return n;});output.steps.push({id,name:String(s.name||'画像').slice(0,250),title:String(s.title||'').slice(0,120),description:String(s.description||'').slice(0,16000),pageBreakBefore:s.pageBreakBefore===true,diagram:StepNoteDrawio.sanitise(s.diagram),mermaidSource:typeof s.mermaidSource==='string'?s.mermaidSource.slice(0,20000):null,searchItems:Array.isArray(s.searchItems)?StepNoteText.cleanItems(s.searchItems):null,image:s.image,width:Number(s.width)||1,height:Number(s.height)||1,annotations,ocrText:String(s.ocrText||'').slice(0,50000),ocrItems:sanitiseOcrItems(s.ocrItems),ocrScope:['region','full'].includes(s.ocrScope)?s.ocrScope:null,tokens:Array.isArray(s.tokens)?s.tokens.filter(x=>typeof x==='string').slice(0,60).map(x=>x.slice(0,100)):[]});}output.pageLayout=StepNotePageModel.sanitise(input.pageLayout,layoutIds,output.steps,output.pdfAssets);if(output.pageLayout)output.pdfLayout='free';output.selectedId=output.steps[0]?.id||null;return output;}
  function stripRetiredMetadata(value){value.workMemo=StepNoteMemo.normalise(value.workMemo);for(const p of value.pageLayout?.pages||[])for(const el of p.elements||[])delete el.aiDraft;for(const step of value.steps||[])delete step.__aiDraft;return value;}
  function applyDocument(value){StepNoteMemo.clearPending(value);intakeUI?.close();mailUI?.close();StepNoteDocuments.dispose();if($('imageEditorDialog').open)$('imageEditorDialog').close();lastSourceChange=null;pageEditor?.setActive(false);documentEpoch++;doc=stripRetiredMetadata(value);history.clear();imageRedos.clear();textHistory.clear();textRedos.clear();images.clear();$('documentTitle').value=doc.title;$('documentAuthor').value=doc.author;$('pdfLayout').value=['flow','compact','single'].includes(doc.pdfLayout)?doc.pdfLayout:'flow';setTool('view');renderList();fillDetails();scheduleSave();pageEditor?.setActive(true);}
  $('projectInput').addEventListener('change',async()=>{const file=$('projectInput').files[0];if(!file)return;try{if(file.size>160*1024*1024)throw new Error('160MB以下の作業ファイルを選んでください。');const parsed=validateProject(JSON.parse(await file.text()));for(const s of parsed.steps){const img=await loadImage(s.image);if(img.naturalWidth*img.naturalHeight>16000000)throw new Error('作業ファイルの画像サイズが大きすぎます。');s.width=img.naturalWidth;s.height=img.naturalHeight;}await StepNoteDocuments.validate(parsed);if(hasWork()&&!confirm('現在の手順書を閉じて、この作業ファイルを開きますか？\n必要な作業は先に「作業を保存」で保存してください。'))return;applyDocument(parsed);toast('作業ファイルを開きました。');}catch(e){toast(e.message||'作業ファイルを開けませんでした。',true);}finally{$('projectInput').value='';}});
  async function resetCurrentDocument(message,{archive=false}={}) {
    intakeUI?.close();mailUI?.close();resetting=true; documentEpoch++; 
    clearTimeout(saveTimer); saveTimer=null;
    try {
      await saveChain;
      const next=freshDocument();
      await StepDB.replaceCurrent(next,{archive:archive?structuredClone(doc):null});
      pageEditor?.setActive(false);StepNoteDocuments.dispose();doc=next; history.clear();imageRedos.clear();textHistory.clear();textRedos.clear();  images.clear(); revision++; previewCache=null; previewVersion++;
      $('previewPages').replaceChildren(); $('imageCanvas').width=0; $('imageCanvas').height=0;
      $('imageName').textContent=''; $('imageSize').textContent='';
      $('documentTitle').value=doc.title; $('documentAuthor').value=''; $('pdfLayout').value='flow';
      lastSourceChange=null;setTool('view');renderList();fillDetails();await pageEditor?.setActive(true);
      $('saveStatus').textContent='端末内に保存済み'; toast(message);
    } catch (error) {
      throw new Error('作業を片付けられませんでした。現在の作業は残っています。もう一度お試しください。');
    } finally { resetting=false; updateControls(); }
  }

  async function loadSample(){const epoch=documentEpoch;try{const sources=[];for(const name of ['sample-1.png','sample-2.png']){const b=await(await fetch(resource('assets/'+name))).blob();sources.push({image:await readFile(b),name});}if(epoch!==documentEpoch)return;await addSources(sources,epoch);if(epoch!==documentEpoch)return;doc.title='通知設定の変更手順';$('documentTitle').value=doc.title;doc.steps[0].title='設定画面を開く';doc.steps[0].description='画面左の「設定」をクリックします。';doc.steps[0].annotations=[{type:'rect',x:25,y:404,w:210,h:60,color:'#ef4761'},{type:'number',x:254,y:401,number:1,color:'#ef4761'}];doc.steps[1].title='通知をオンにして保存する';doc.steps[1].description='通知設定を確認して、「保存」をクリックします。';doc.steps[1].annotations=[{type:'rect',x:1150,y:708,w:212,h:86,color:'#ef4761'},{type:'number',x:1120,y:710,number:1,color:'#ef4761'}];renderList();fillDetails();paint();scheduleSave();toast('サンプルを読み込みました。対象を選ぶと操作が表示されます。');}catch(e){toast(e.message,true);}}
  document.addEventListener('click',e=>{if(e.target.closest('[data-start="sample"]'))loadSample();else if(e.target.closest('[data-start="image"]'))$('imageInput').click();else if(e.target.closest('[data-start="diagram"]'))$('importDrawio').click();});
  $('exportImage').addEventListener('click',async()=>{try{const step=current();if(!step)return;const c=await renderAnnotated(step);const b=await new Promise(resolve=>c.toBlob(resolve,'image/png'));await download(b,cleanName(step.title,'.png'));}catch(e){toast(e.message,true);}});
  async function getPages(){if(previewCache?.revision===revision)return previewCache;const snapshot=structuredClone(doc),r=revision;const pages=await StepNotePDF.pages(snapshot);const result={pages,doc:snapshot,revision:r};if(revision===r)previewCache=result;return result;}
  async function refreshPreview(){
    if(pdfBusy||fileBusy)return;pdfBusy=true;updateControls();$('pdfLayout').disabled=true;
    const version=++previewVersion;$('previewPages').textContent='プレビューを作成中…';
    const hints={free:'紙面上の画像・文章・付箋を出力します。取り込んだPDFは元の用紙サイズと文字・図形を保持します。',flow:'画像と説明を順番に並べ、余白に合わせて改ページします。1ページに複数の手順を配置できます。',compact:'画像を小さくして、より多くの手順を1ページに配置します。',single:'画像を大きく表示し、手順ごとにページを分けます。'};
    $('pdfLayoutHint').textContent=hints[doc.pdfLayout||'flow']||hints.flow;
    try{const result=await getPages();if(version===previewVersion)$('previewPages').replaceChildren(...result.pages);}
    catch(e){$('previewPages').textContent=e.message;toast(e.message,true);}
    finally{pdfBusy=false;$('pdfLayout').disabled=false;updateControls();}
  }
  async function preview(){if(pdfBusy||fileBusy)return;$('previewDialog').showModal();await refreshPreview();}
  $('pdfLayout').addEventListener('change',()=>{doc.pdfLayout=$('pdfLayout').value;scheduleSave();if($('previewDialog').open)refreshPreview();});
  async function exportPdf({quiet=false}={}) {
    if(pdfBusy||fileBusy||!hasExportContent()) return {ok:false,error:'画像を追加し、保存中の処理が完了してからお試しください。'};
    pdfBusy=true; updateControls(); $('exportPdf').textContent='PDFを作成中…'; $('previewExport').disabled=true;
    try {
      const result=await getPages();
      const bytes=await StepNotePDF.bytes(result.doc,result.pages);
      const saved=await download(new Blob([bytes],{type:'application/pdf'}),cleanName(result.doc.title,'.pdf'));
      if(!quiet) toast(saved.verified ? `${result.pages.length}ページのPDFを保存しました。` : `${result.pages.length}ページのPDFの保存を開始しました。`);
      return {ok:true,...saved};
    } catch(error) {
      if(!quiet)toast(error.message||'PDFを保存できませんでした。',true);
      return {ok:false,error:error.message||'PDFを保存できませんでした。'};
    } finally {
      pdfBusy=false; $('exportPdf').textContent='PDF'; $('previewExport').disabled=false; updateControls();
    }
  }
  $('preview').addEventListener('click',preview);$('exportPdf').addEventListener('click',()=>{$('exportMenu').open=false;exportPdf();});$('previewExport').addEventListener('click',exportPdf);$('closePreview').addEventListener('click',()=>{previewVersion++;$('previewDialog').close();});
  async function consumeCaptures(){if(intakeUI?.isOpen()||mailUI?.isOpen()||pageEditor?.busy||$('imageEditorDialog').open||pendingBusy||document.getElementById('patternDialog')?.open||workflow?.isOpen()||(StepNoteCrop.isOpen()||drawioImporter?.isOpen()||projectGallery?.isOpen()||heicUI?.isOpen()||$('replaceDialog').open)||resetting)return;pendingBusy=true;const epoch=documentEpoch;try{const captures=await StepDB.takeCaptures();if(epoch!==documentEpoch)return;if(captures.length)await addSources(captures,epoch);}catch(e){toast(e.message,true);}finally{pendingBusy=false;}}
  window.addEventListener('focus',consumeCaptures);window.addEventListener('pagehide',()=>{persist();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&saveTimer)persist();});
  document.addEventListener('keydown',e=>{if(intakeUI?.isOpen()||mailUI?.isOpen()||document.getElementById('tableDialog')?.open||document.getElementById('patternDialog')?.open||workflow?.isOpen()||(StepNoteCrop.isOpen()||drawioImporter?.isOpen()||projectGallery?.isOpen()||heicUI?.isOpen()||$('replaceDialog').open)){const typing=['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable;if((e.ctrlKey||e.metaKey)&&(e.key.toLowerCase()==='s'||!typing&&['z','y'].includes(e.key.toLowerCase())))e.preventDefault();return;}const input=['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();exportProject();}if(!input&&(e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();if(e.key.toLowerCase()==='y'||e.shiftKey)redoCommand();else undoCommand();}if(e.key==='Escape'&&!$('previewDialog').open)setTool('view');});
  if(globalThis.chrome?.runtime?.onMessage)chrome.runtime.onMessage.addListener(message=>{if(message.type==='stepnote-capture-ready')consumeCaptures();});
  async function init(){try{const saved=await StepDB.get('current');if(saved?.format==='stepnote/v1'){doc=stripRetiredMetadata(saved);doc.projectId ||= uid();doc.projectCreatedAt ||= Date.now();StepNoteMemo.recover(doc);$('saveStatus').textContent='端末内に保存済み';if(!doc.steps.some(s=>s.id===doc.selectedId))doc.selectedId=doc.steps[0]?.id||null;}$('documentTitle').value=doc.title;$('documentAuthor').value=doc.author;$('pdfLayout').value=['flow','compact','single'].includes(doc.pdfLayout)?doc.pdfLayout:'flow';renderList();fillDetails();await pageEditor?.setActive(true);await consumeCaptures();await paint();await persist();}catch(e){toast('前回の作業を読み込めませんでした。保存した作業ファイルを開いてください。',true);console.error(e);} }
  function sanitiseOcrItems(items) {
    if(!Array.isArray(items))return [];
    return items.slice(0,2000).filter(a=>a&&typeof a.text==='string'&&['x','y','w','h','confidence'].every(k=>Number.isFinite(a[k]))&&a.w>0&&a.h>0)
      .map(a=>({text:a.text.slice(0,200),x:Math.max(0,Math.min(50000,a.x)),y:Math.max(0,Math.min(50000,a.y)),w:Math.min(50000,a.w),h:Math.min(50000,a.h),confidence:Math.max(0,Math.min(100,a.confidence))}));
  }
  function canUndoText() {const step=current(),entries=step&&textHistory.get(step.id);return !!(entries?.length&&entries[entries.length-1].after===step.description);}
  function undoText() {
    if(!canUndoText())throw new Error('戻せる文章の変更がありません。');
    const step=current(),entry=textHistory.get(step.id).pop(),r=textRedos.get(step.id)||[];r.push(entry);textRedos.set(step.id,r);lastEditDomain='description';step.description=entry.before;$('stepDescription').value=entry.before;scheduleSave();updateControls();toast('前の説明文に戻しました。');
  }
  function canRedoText(){const step=current(),entries=step&&textRedos.get(step.id);return !!(entries?.length&&entries.at(-1).before===step.description);}
  function redoText(){if(!canRedoText())return;const step=current(),entry=textRedos.get(step.id).pop(),h=textHistory.get(step.id)||[];h.push(entry);textHistory.set(step.id,h);step.description=entry.after;lastEditDomain='description';$('stepDescription').value=step.description;scheduleSave();updateControls();}
  async function exportPortable(format,{quiet=false}={}) {
    if(fileBusy||pdfBusy||!hasExportContent())return {ok:false,error:'画像を追加し、保存中の処理が終わってからお試しください。'};
    fileBusy=true;updateControls();$('exportMenu').open=false;
    try{
      const snapshot=structuredClone(doc),result=await StepNoteExport[format](snapshot,renderAnnotated);
      const saved=await download(result.blob,result.name);if(!quiet)toast(saved.verified?'手順書を保存しました。':'手順書の保存を開始しました。');return {ok:true,...saved};
    }catch(error){if(!quiet)toast(error.message,true);return {ok:false,error:error.message};}
    finally{fileBusy=false;updateControls();}
  }
  $('exportHtml').addEventListener('click',()=>exportPortable('html'));
  $('exportMarkdown').addEventListener('click',()=>exportPortable('markdown'));
  document.addEventListener('click',event=>{if(!$('exportMenu').contains(event.target))$('exportMenu').open=false;});
  workflow=StepNoteWorkflow.install({
    document:()=>doc,
    blocked:()=>intakeUI?.isOpen()||mailUI?.isOpen()||pdfBusy||fileBusy||resetting||pageEditor?.busy||document.getElementById('patternDialog')?.open||drawioImporter?.isOpen()||projectGallery?.isOpen()||heicUI?.isOpen()||$('replaceDialog').open||documentUI?.isOpen(),
    hasContent:hasExportContent,
    reset:resetCurrentDocument,
    pdf:()=>exportPdf({quiet:true}),
    output:format=>format==='pdf'?exportPdf({quiet:true}):exportPortable(format,{quiet:true}),
    project:()=>exportProject({quiet:true}),
    notify:toast,
    update:updateControls
  });
  pageEditor=StepNotePageEditor.install({
    doc:()=>doc,notify:toast,extractPages,transferUpdate:()=>mailUI?.update(),version:()=>revision,prepareContentImage:prepareStep,pasteContent:e=>intakeUI?.paste(e),openContent:()=>intakeUI?.open(),restoreSources:()=>{renderList();fillDetails();},editSeal:id=>sealUI?.show(id),
    beforeSelection:id=>inlineImages?.beforeSelection(id),closeImageEdit:()=>inlineImages?.cancel(),imageEditing:()=>inlineImages?.isOpen(),inlineFit:()=>inlineImages?.fit(),beforePaperRender:()=>inlineImages?.beforeRender(),afterPaperRender:()=>inlineImages?.afterRender(),
    changed:()=>{lastSourceChange=null;if(doc.pageLayout)doc.pdfLayout='free';scheduleSave();renderList();},controls:updateControls,
    editImage:openImageEditor,externalHistory,externalUndo:()=>externalAction(false),externalRedo:()=>externalAction(true),
    editDiagram:id=>{selectStep(id);drawioImporter?.edit(current());},importImages:()=>$('imageInput').click(),importFiles:files=>{if(files.some(f=>/\.(md|markdown|txt|html?|mmd|mermaid)$/i.test(f.name)))intakeUI.files(files);else if(files.some(f=>f.type==='application/pdf'||/\.pdf$/i.test(f.name)))documentUI.files(files);else importImages(files);},
    selectSource:id=>{if(doc.selectedId===id)return;doc.selectedId=id;renderList();fillDetails();},
    syncTitle:()=>{$('documentTitle').value=doc.title;}
  });
  async function extractPages(ids,split=false){
    if(pdfBusy||fileBusy||!ids.length)return;pdfBusy=true;updateControls();try{document.activeElement?.blur?.();const copy=structuredClone(doc);copy.pageLayout.pages=copy.pageLayout.pages.filter(p=>ids.includes(p.id));const pages=await StepNotePDF.pages(copy),bytes=await StepNotePDF.bytes(copy,pages);let blob,name;if(split){const original=await PDFLib.PDFDocument.load(bytes),zip=new JSZip();for(let n=0;n<original.getPageCount();n++){const part=await PDFLib.PDFDocument.create(),[page]=await part.copyPages(original,[n]);part.addPage(page);zip.file(cleanName(doc.title,`_page-${String(n+1).padStart(3,'0')}.pdf`),await part.save());}blob=await zip.generateAsync({type:'blob',compression:'DEFLATE'});name=cleanName(doc.title,'_pages.zip');}else{blob=new Blob([bytes],{type:'application/pdf'});name=cleanName(doc.title,'_選択ページ.pdf');}await download(blob,name);toast(split?'選択したページを1枚ずつのPDFに分け、ZIPに保存しました。':'選択したページを1つのPDFに保存しました。');}catch(e){toast(e.message||'ページを保存できませんでした。',true);}finally{pdfBusy=false;updateControls();}
  }
  documentUI=StepNoteDocumentUI.install({doc:()=>doc,notify:toast,controls:updateControls,closeImageEdit:()=>inlineImages?.cancel(),decorate:(kind,value)=>pageEditor.decoration(kind,value),append:(data,origin)=>pageEditor.appendPdf(data,origin),blocked:()=>intakeUI?.isOpen()||mailUI?.isOpen()||pdfBusy||fileBusy||resetting||pageEditor?.busy||!!document.querySelector('dialog[open]:not(.workspace-drawer)')});
  sealUI=StepNoteSealUI.install({doc:()=>doc,target:()=>pageEditor.sealTarget(),apply:value=>pageEditor.applySeal(value),notify:toast,blocked:()=>intakeUI?.isOpen()||mailUI?.isOpen()||pdfBusy||fileBusy||resetting||!!document.querySelector('dialog[open]:not(.workspace-drawer)'),beforeOpen:()=>{inlineImages?.cancel();}});
  function externalHistory(){
    const change=lastSourceChange;if(!change)return{active:false};const step=doc.steps.find(s=>s.id===change.id);if(!step)return{active:false};
    if(change.kind==='image')return{active:true,canUndo:!!history.get(change.id)?.length,canRedo:!!imageRedos.get(change.id)?.length};
    const before=textHistory.get(change.id)?.at(-1),after=textRedos.get(change.id)?.at(-1);return{active:true,canUndo:!!before&&before.after===step.description,canRedo:!!after&&after.before===step.description};
  }
  function externalAction(forward){const keepTool=inlineImages?.isOpen()?tool:null,status=externalHistory(),change=lastSourceChange;if(!status.active||!(forward?status.canRedo:status.canUndo))return;const preserve=doc.selectedId===change.id&&['image','asset'].includes(document.body.dataset.selectionKind);selectStep(change.id);if(!preserve)pageEditor.selectAsset(change.id);if(change.kind==='image'){if(forward)redo();else undo();}else if(forward)redoText();else undoText();lastSourceChange=change;if(keepTool)setTool(keepTool);updateControls();}
  async function openImageEditor(id){const step=doc.steps.find(s=>s.id===id);if(!step||fileBusy||pdfBusy||document.querySelector('dialog[open]:not(.inline-image-tools):not(.inline-crop-tools):not(.workspace-drawer)'))return;inlineImages?.cancel();selectStep(id);$('imageEditorTarget').textContent=step.title||step.name;if(!await inlineImages.openAnnotation(id))return;lastEditDomain='image';setTool('arrow');updateControls();paint();}
  function closeImageEditor(){inlineImages?.closeAnnotation();}
  $('closeImageEditor').addEventListener('click',closeImageEditor);$('doneImageEditor').addEventListener('click',closeImageEditor);$('imageEditorDialog').addEventListener('close',()=>{pageEditor.update(true);updateControls();consumeCaptures();});
  inlineImages=StepNoteInlineImages.install({find:id=>pageEditor.findImage(id),ensure:id=>pageEditor.ensureImage(id),target:()=>pageEditor.inlineTarget()});window.StepNoteInlineHost=inlineImages;

  async function prepareDiagram(graph){
    const safe=StepNoteDrawio.sanitise(graph),rendered=await StepNoteDrawio.png(safe),step=await prepareStep(rendered.image,safe.name+'.png');
    const box=rendered.svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);step.searchItems=rendered.textRuns.map(t=>({text:t.text,x:(t.x-box[0])*step.width/box[2],y:(t.y-box[1]-t.size*.88)*step.height/box[3],width:t.width*step.width/box[2],height:t.size*1.25*step.height/box[3],size:t.size*step.height/box[3]}));step.title=safe.name;step.diagram=safe;return step;
  }
  drawioImporter=StepNoteDrawioUI.install({
    step:current,notify:toast,controls:updateControls,
    blocked:()=>intakeUI?.isOpen()||mailUI?.isOpen()||pdfBusy||fileBusy||resetting||pageEditor?.busy||document.getElementById('patternDialog')?.open||workflow?.isOpen()||StepNoteCrop.isOpen()||projectGallery?.isOpen()||heicUI?.isOpen()||$('replaceDialog').open||documentUI?.isOpen(),
    insert:async graphs=>{
      const epoch=documentEpoch;if(doc.steps.length+graphs.length>MAX_STEPS)throw Error('1つの手順書は80素材までです。');
      const prepared=[];for(const graph of graphs)prepared.push(await prepareDiagram(graph));
      if(epoch!==documentEpoch)throw Error('作業が切り替わりました。もう一度読み込んでください。');
      if([...doc.steps,...prepared].reduce((n,s)=>n+s.image.length,0)>120*1024*1024)throw Error('画像の合計サイズが大きいため、別の手順書に分けてください。');
      doc.steps.push(...prepared);if(doc.title==='新しい操作手順書'){doc.title=prepared[0].title;$('documentTitle').value=doc.title;}
      selectStep(prepared[0].id);if(pageEditor?.active)pageEditor.update(true);
    },
    replace:async(id,graph)=>{
      const epoch=documentEpoch,prepared=await prepareDiagram(graph),step=doc.steps.find(s=>s.id===id);if(!step||epoch!==documentEpoch)throw Error('更新する素材が見つかりません。');
      if(doc.steps.reduce((n,s)=>n+s.image.length,0)-step.image.length+prepared.image.length>120*1024*1024)throw Error('画像の合計サイズが大きすぎます。');
      snapshot(step);Object.assign(step,{image:prepared.image,width:prepared.width,height:prepared.height,diagram:prepared.diagram,mermaidSource:null,searchItems:prepared.searchItems,annotations:[],ocrText:'',ocrItems:[],ocrScope:null,tokens:[]});
      selectStep(step.id);
    }
  });
  $('stepDescription').addEventListener('focus',()=>{if(current())descriptionEdit={id:current().id,before:current().description};});
  $('stepDescription').addEventListener('blur',()=>{const edit=descriptionEdit;descriptionEdit=null;const step=current();if(!edit||!step||step.id!==edit.id||step.description===edit.before)return;const h=textHistory.get(step.id)||[];h.push({before:edit.before,after:step.description});if(h.length>20)h.shift();textHistory.set(step.id,h);textRedos.delete(step.id);lastEditDomain='description';lastSourceChange={kind:'description',id:step.id};updateControls();});
  $('undoDescription').addEventListener('click',()=>{if(canUndoText())undoText();});
  $('redoDescription').addEventListener('click',redoText);
  function openReplacement(){
    const step=current();if(!step)return;
    replacement={stepId:step.id,epoch:documentEpoch,version:revision,prepared:null};
    $('replaceBefore').src=step.image;$('replaceAfter').removeAttribute('src');$('replaceKeepAnnotations').checked=true;$('replaceFit').value='contain';$('replaceApply').disabled=true;$('replaceStatus').textContent='画像ファイルを選ぶか、Ctrl＋Vで貼り付けてください。';$('replaceDialog').showModal();
  }
  async function prepareReplacement(file){
    const r=replacement;if(!r||fileBusy||!file)return;fileBusy=true;updateControls();$('replaceApply').disabled=true;
    try{const source=await imageFile(file),prepared=await prepareStep(source.image,source.name);if(replacement!==r||r.epoch!==documentEpoch)return;r.prepared=prepared;$('replaceAfter').src=prepared.image;$('replaceStatus').textContent=`${prepared.name} · ${prepared.width} × ${prepared.height} · 元の配置枠を維持します。`;
    }catch(e){toast(e.message,true);}finally{fileBusy=false;$('replaceImageInput').value='';$('replaceApply').disabled=!replacement?.prepared;updateControls();}
  }
  $('replaceImage').addEventListener('click',openReplacement);
  $('replaceChoose').addEventListener('click',()=>$('replaceImageInput').click());
  $('replaceImageInput').addEventListener('change',()=>{if(!$('replaceDialog').open)openReplacement();prepareReplacement($('replaceImageInput').files[0]);});
  document.addEventListener('paste',e=>{if(!$('replaceDialog').open)return;const file=[...(e.clipboardData?.items||[])].find(i=>i.kind==='file'&&i.type.startsWith('image/'))?.getAsFile();if(file){e.preventDefault();e.stopImmediatePropagation();prepareReplacement(file);}},true);
  $('replaceCancel').addEventListener('click',()=>$('replaceDialog').close());$('replaceDialog').addEventListener('close',()=>{replacement=null;updateControls();});
  $('replaceApply').addEventListener('click',async()=>{
    const r=replacement,step=r&&doc.steps.find(s=>s.id===r.stepId);if(!step||!r.prepared||fileBusy)return;
    fileBusy=true;$('replaceApply').disabled=true;updateControls();
    try{
      const img=await loadImage(r.prepared.image),c=canvas(step.width,step.height),ctx=c.getContext('2d'),cover=$('replaceFit').value==='cover',scale=(cover?Math.max:Math.min)(c.width/img.naturalWidth,c.height/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
      ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,(c.width-w)/2,(c.height-h)/2,w,h);const image=c.toDataURL('image/png');c.width=c.height=0;
      if(replacement!==r||r.epoch!==documentEpoch||r.version!==revision)throw Error('作業内容が変わったため、差し替えを中止しました。画像を選び直してください。');
      if(image.length>35*1024*1024||doc.steps.reduce((n,s)=>n+(s.id===step.id?image.length:s.image.length),0)>120*1024*1024)throw Error('画像データが大きすぎます。画像のサイズを小さくしてください。');
      snapshot(step);Object.assign(step,{name:r.prepared.name,image,annotations:$('replaceKeepAnnotations').checked?structuredClone(step.annotations):[],diagram:null,mermaidSource:null,searchItems:null,ocrText:'',tokens:[],ocrItems:[],ocrScope:null});
      $('replaceDialog').close();selectStep(step.id);toast('配置・説明を保って画像を差し替えました。矢印や番号の位置を確認してください。');
    }catch(e){toast(e.message,true);}finally{fileBusy=false;$('replaceApply').disabled=!replacement?.prepared;updateControls();}
  });
  projectGallery=StepNoteProjects.install({step:current,notify:toast,controls:updateControls,hasWork,
    blocked:()=>intakeUI?.isOpen()||mailUI?.isOpen()||pdfBusy||fileBusy||resetting||pageEditor?.busy||document.getElementById('patternDialog')?.open||workflow?.isOpen()||drawioImporter?.isOpen()||heicUI?.isOpen()||$('replaceDialog').open||documentUI?.isOpen(),
    save:async()=>{await persist();return StepDB.saveProject(doc,'saved');},
    download:async value=>download(new Blob([JSON.stringify(value)],{type:'application/json'}),cleanName(value.title,'.stepnote')),
    open:async(value,duplicate)=>{if(value.projectId===doc.projectId&&!duplicate)return;const next=validateProject(value);await StepNoteDocuments.validate(next);if(hasWork())await StepDB.saveProject(doc,'saved');if(duplicate){next.projectId=uid();next.projectCreatedAt=Date.now();next.title=(next.title+'（コピー）').slice(0,100);await StepDB.saveProject(next,'saved');}applyDocument(next);}
  });
  heicUI=StepNoteHEICUI.install({download,notify:toast,controls:updateControls,
    blocked:()=>intakeUI?.isOpen()||mailUI?.isOpen()||pdfBusy||fileBusy||resetting||workflow?.isOpen()||drawioImporter?.isOpen()||projectGallery?.isOpen()||$('replaceDialog').open||documentUI?.isOpen(),
    add:async results=>{const epoch=documentEpoch,sources=[];for(const r of results)sources.push({image:await readFile(r.blob),name:r.name});if(epoch!==documentEpoch)throw Error('作業が切り替わりました。');if(doc.steps.length+sources.length>MAX_STEPS)throw Error('1つの資料は80素材までです。');await addSources(sources,epoch);}
  });
  intakeUI=StepNoteIntakeUI.install({controls:updateControls,doc:()=>doc,blocked:()=>pdfBusy||fileBusy||resetting||pageEditor?.busy||!!document.querySelector('dialog[open]:not(.workspace-drawer)'),closeImageEdit:()=>inlineImages?.cancel(),import:(blocks,options)=>pageEditor.importBlocks(blocks,options),notify:toast});
  mailUI=StepNoteMailUI.install({controls:updateControls,doc:()=>doc,scope:mode=>pageEditor.exportScope(mode),blocked:()=>pdfBusy||fileBusy||resetting||pageEditor?.busy||!!document.querySelector('dialog[open]:not(.workspace-drawer)'),hasContent:hasExportContent,closeImageEdit:()=>inlineImages?.cancel(),notify:toast,download});
  memoUI=StepNoteMemo.install({doc:()=>doc,changed:()=>{scheduleSave();workflow?.update();},blocked:()=>pdfBusy||fileBusy||resetting||pageEditor?.busy||!!document.querySelector('dialog[open]:not(.workspace-drawer)'),notify:toast,place:(value,options)=>pageEditor.importBlocks([{type:'text',semantic:'paragraph',text:value}],options)});
  init();
})();
