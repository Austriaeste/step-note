'use strict';
window.StepNoteIntakeUI={install(hooks){
  const $=id=>document.getElementById(id),I=StepNoteIntake,R=StepNoteRich;
  const template=document.createElement('template');template.innerHTML=`<input id="contentFiles" type="file" accept=".md,.markdown,.txt,.html,.htm,.mmd,.mermaid,.png,.jpg,.jpeg,.webp" multiple hidden><dialog id="intakeDialog" class="intake-dialog" aria-labelledby="intakeTitle"><header><div><span class="eyebrow">BRING YOUR CONTENT</span><h2 id="intakeTitle">文書・表を取り込む</h2><p>GeminiのMarkdown、Excelでコピーした表、HTMLや図のコードを貼り付けます。</p></div><button id="intakeClose" class="icon-button" aria-label="取り込みを閉じる">×</button></header><div class="intake-body"><section class="intake-source"><div class="intake-source-toolbar"><label>形式<select id="intakeFormat"><option value="auto">自動判別</option><option value="markdown">Markdown</option><option value="table">Excelの表（タブ区切り）</option><option value="html">HTML</option><option value="mermaid">Mermaidの図</option><option value="text">文章</option></select></label><button id="intakePickFile" class="secondary">ファイルから</button></div><label class="sr-only" for="intakeText">取り込む内容</label><textarea id="intakeText" maxlength="2097152" spellcheck="false" placeholder="ここへCtrl+Vで貼り付け\n\n# VPN接続の手順\n1. 設定を開きます。\n2. 接続先を選択します。\n\nExcelの範囲も、そのまま貼り付けられます。"></textarea><label class="intake-header-choice"><input id="intakeTableHeader" type="checkbox">タブ区切りの表の先頭行を見出しにする</label><p id="intakeAssetStatus" class="transfer-help"></p><button id="intakePreviewButton" class="secondary">プレビューを更新・図を描画</button></section><section class="intake-result"><div class="transfer-section-heading"><strong>取り込みプレビュー</strong><span id="intakeSummary"></span></div><div id="intakePreview" class="intake-preview"></div></section></div><div id="intakeStatus" class="transfer-status" role="status"></div><footer><label>配置先<select id="intakePlacement"><option value="current">現在のページへ追加</option><option value="new">新しいページへ追加</option></select></label><span class="transfer-help">文章・表は紙面で再編集できます。長い内容はページを分けます。</span><button id="intakeApply" class="primary" disabled>紙面へ追加</button></footer></dialog>`;document.body.append(template.content);
  let origin=null,ready=null,assets=new Map(),htmlBuffer='',generation=0,timer=null,working=false,fileTitle='';
  const dialog=$('intakeDialog');
  function status(message,error=false){$('intakeStatus').textContent=message;$('intakeStatus').classList.toggle('error',error);}
  function close(){generation++;clearTimeout(timer);ready=null;working=false;if(dialog.open)dialog.close();hooks.controls?.();}
  function reset(){ready=null;$('intakeApply').disabled=true;clearTimeout(timer);generation++;}
  function filename(value){try{return decodeURIComponent(String(value).replace(/[?#].*$/,'' )).split(/[\\/]/).at(-1)||'';}catch{return'';}}
  async function readImages(files,token=generation){const collected=new Map(assets);for(const file of files){if(!/^image\/(png|jpeg|webp)$/i.test(file.type)&&! /\.(png|jpe?g|webp)$/i.test(file.name))continue;if(file.size>25*1024*1024)throw Error('画像は1枚25MBまでです。');if(collected.has(file.name))throw Error('同じ名前の画像が複数あります。名前を分けてください。');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('画像を読み込めません。'));r.readAsDataURL(file);});if(token!==generation||!dialog.open)return;collected.set(file.name,data);}if(token!==generation||!dialog.open)return;assets=collected; $('intakeAssetStatus').textContent=assets.size?`参照できる画像：${assets.size}枚。本文ファイルと一緒に選んだ画像を使います。`:'画像は本文ファイルと一緒に選べます。外部サイトの画像は自動取得しません。';}
  async function prepare(result,token){
    const out=[],warnings=[...result.warnings];if(result.blocks.filter(b=>b.type==='mermaid').length>12)throw Error('図は一度に12個までです。');
    for(const b of result.blocks){
      if(token!==generation)throw new DOMException('中止','AbortError');
      if(b.type==='mermaid'){status('Mermaidの図を描画しています…');const rendered=await StepNoteIntakeDiagram.render(b.source);out.push({type:'image',src:rendered.src,alt:'Mermaidの図',mermaidSource:b.source});}
      else if(b.type==='image'){
        const name=filename(b.src),src=/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z\d+/=\r\n]+$/i.test(b.src)?b.src:assets.get(b.src)||assets.get(name);
        if(src)out.push({...b,src,name:name||b.alt||'画像'});else{out.push({type:'text',semantic:'quote',text:`［画像：${b.alt||name||'未指定'}］`});warnings.push(`画像「${b.alt||name||'未指定'}」は未取得です。「ファイルから」で画像も選ぶか、後からスクショを追加してください。`);}
      }else out.push(b);
    }
    return{...result,blocks:out,warnings:[...new Set(warnings)]};
  }
  function paint(result){
    const box=$('intakePreview');box.replaceChildren();for(const b of result.blocks){
      if(b.type==='text'){const n=document.createElement(b.semantic==='heading'?'h'+Math.max(1,Math.min(6,b.level||2)):b.semantic==='code'?'pre':b.semantic==='quote'?'blockquote':'p');R.dom(n,{text:b.text,runs:b.runs},b.text);box.append(n);}
      else if(b.type==='table'){const table=document.createElement('table');for(const [r,row]of b.cells.entries()){const tr=document.createElement('tr');for(const value of row){const td=document.createElement(b.header&&r===0?'th':'td');td.textContent=value;tr.append(td);}table.append(tr);}box.append(table);}
      else if(b.type==='image'){const img=document.createElement('img');img.src=b.src;img.alt=b.alt||'取り込む画像';box.append(img);}
      else{const n=document.createElement('pre');n.textContent=b.source;box.append(n);}
    }
    $('intakeSummary').textContent=`${result.blocks.length}個の文章・表・画像`;
  }
  async function preview(draw=true){
    reset();const token=generation;
    try{const parsed=I.parse($('intakeText').value,$('intakeFormat').value,htmlBuffer,{header:$('intakeTableHeader').checked});
      if(!draw&&parsed.blocks.some(b=>b.type==='mermaid')){paint(parsed);status('図を含みます。「プレビューを更新・図を描画」を押してください。');return;}
      working=true;const result=await prepare(parsed,token);if(token!==generation)return;ready=result;paint(result);$('intakeApply').disabled=false;status(result.warnings.join('\n')||'取り込む内容を確認して「紙面へ追加」を押してください。');
    }catch(e){if(token===generation&&e.name!=='AbortError')status(e.message,true);}finally{if(token===generation)working=false;}
  }
  function open({text='',html='',format='auto',images=[]}={}){
    if(hooks.blocked())return;document.activeElement?.blur?.();hooks.closeImageEdit();origin=hooks.doc();assets=new Map();fileTitle='';htmlBuffer=html;reset();$('intakeText').value=text;$('intakeFormat').value=format;$('intakePlacement').value='current';$('intakeTableHeader').checked=false;$('intakePreview').replaceChildren();$('intakeSummary').textContent='';status('');dialog.showModal();const token=generation;readImages(images,token).then(()=>{if(token===generation&&dialog.open&&(text||html))preview(false);}).catch(e=>{if(token===generation)status(e.message,true);});$('intakeText').focus();
  }
  $('importContent').addEventListener('click',()=>open());$('intakePickFile').addEventListener('click',()=>$('contentFiles').click());
  async function files(files){
    const texts=files.filter(f=>/\.(md|markdown|txt|html?|mmd|mermaid)$/i.test(f.name));if(texts.length!==1){hooks.notify('本文ファイルを1つ選んでください。画像は一緒に選べます。',true);return;}
    if(!dialog.open)open();if(!dialog.open)return;reset();const token=generation;try{
      if(texts[0].size>I.MAX)throw Error('本文ファイルは2MB以下にしてください。');assets=new Map();await readImages(files.filter(f=>f!==texts[0]),token);const value=await texts[0].text();if(!dialog.open||token!==generation)return;fileTitle=texts[0].name.replace(/\.[^.]+$/,'');htmlBuffer='';$('intakeText').value=value;$('intakeFormat').value=/\.html?$/i.test(texts[0].name)?'html':/\.(mmd|mermaid)$/i.test(texts[0].name)?'mermaid':/\.txt$/i.test(texts[0].name)?'auto':'markdown';await preview(true);
    }catch(e){if(token===generation)status(e.message,true);}
  }
  $('contentFiles').addEventListener('change',()=>{files([...$('contentFiles').files]);$('contentFiles').value='';});
  $('intakeText').addEventListener('paste',e=>{
    const text=e.clipboardData.getData('text/plain'),html=e.clipboardData.getData('text/html');htmlBuffer=html;
    if(html&&($('intakeFormat').value==='html'||$('intakeFormat').value==='auto'&&I.detect(text,html)==='html')){e.preventDefault();$('intakeText').value=text||html;reset();timer=setTimeout(()=>preview(false),50);}else{reset();timer=setTimeout(()=>preview(false),50);}
  });
  $('intakeText').addEventListener('input',()=>{htmlBuffer='';reset();timer=setTimeout(()=>preview(false),350);});
  for(const id of ['intakeFormat','intakeTableHeader'])$(id).addEventListener('change',()=>preview(false));
  $('intakePreviewButton').addEventListener('click',()=>preview(true));$('intakeClose').addEventListener('click',close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  $('intakeApply').addEventListener('click',async()=>{
    if(!ready||working)return;const parsed=ready,token=generation;working=true;$('intakeApply').disabled=true;status('紙面に配置しています…');
    try{if(origin!==hooks.doc())throw Error('資料が切り替わりました。取り込みを開き直してください。');await hooks.import(parsed.blocks,{origin,title:parsed.title||fileTitle,newPage:$('intakePlacement').value==='new',valid:()=>dialog.open&&token===generation});close();hooks.notify('文書・表を紙面へ追加しました。「戻す」で取り消せます。');}
    catch(e){if(token===generation&&e.name!=='AbortError'){status(e.message,true);$('intakeApply').disabled=false;}}finally{if(token===generation)working=false;}
  });
  function paste(e){
    const text=e.clipboardData.getData('text/plain'),html=e.clipboardData.getData('text/html'),format=I.detect(text,html);if(format==='text')return false;
    e.preventDefault();e.stopImmediatePropagation();
    if(format==='table'||/<table\b/i.test(html)&&format==='html'){
      try{const parsed=I.parse(text,'table',html);if(parsed.blocks.every(b=>b.type==='table')){hooks.import(parsed.blocks,{origin:hooks.doc()}).then(()=>hooks.notify('表として貼り付けました。セルをクリックして編集できます。')).catch(e=>hooks.notify(e.message,true));return true;}}catch(error){hooks.notify(error.message,true);return true;}
    }
    open({text,html,format,images:[...e.clipboardData.files]});return true;
  }
  return{open,files,paste,isOpen:()=>dialog.open,close,update:()=>{$('importContent').disabled=hooks.blocked();}};
}};
