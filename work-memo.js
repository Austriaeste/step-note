'use strict';
window.StepNoteMemo = (() => {
  const MAX_TEXT = 200000, MAX_PLACE = 16000;
  const empty = () => ({format:'stepnote-memo/v1', text:'', updatedAt:0});
  function normalise(value) {
    if (value === undefined || value === null) return empty();
    if (value.format !== 'stepnote-memo/v1' || typeof value.text !== 'string') throw Error('作業メモの形式が不正です。');
    const text = value.text.replace(/\r\n?/g, '\n');
    if (text.length > MAX_TEXT) throw Error('作業メモは200,000文字までです。内容を分けてください。');
    return {format:'stepnote-memo/v1', text, updatedAt:Number.isSafeInteger(value.updatedAt) && value.updatedAt >= 0 && value.updatedAt <= 253402300799999 ? value.updatedAt : 0};
  }
  function paperText(value) {
    return value.split('\n').map(line=>{let column=0;return Array.from(line,ch=>{if(ch==='\t'){const count=4-column%4;column+=count;return ' '.repeat(count);}column++;return ch;}).join('');}).join('\n');
  }
  const pendingKey = doc => typeof doc?.projectId === 'string' ? 'stepnote.memo.pending:' + doc.projectId : null;
  function backup(doc) {
    const key=pendingKey(doc);if(!key)return true;
    try{localStorage.setItem(key,JSON.stringify(doc.workMemo));return true;}catch{return false;}
  }
  function saved(doc) {
    const key=pendingKey(doc);if(!key)return;
    try{const pending=JSON.parse(localStorage.getItem(key)||'null');if(pending?.text===doc.workMemo?.text&&pending?.updatedAt===doc.workMemo?.updatedAt)localStorage.removeItem(key);}catch{}
  }
  function clearPending(doc) {const key=pendingKey(doc);if(key)try{localStorage.removeItem(key);}catch{}}
  function recover(doc) {
    const key=pendingKey(doc);if(!key)return false;
    try{const value=localStorage.getItem(key);if(!value)return false;const pending=normalise(JSON.parse(value)),current=normalise(doc.workMemo);if(pending.updatedAt>current.updatedAt){doc.workMemo=pending;return true;}}catch{}
    return false;
  }
  const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8"/><path d="m16 3 5 5M10 14l-1 4 4-1L22 8a2.1 2.1 0 0 0-5-5Z"/></svg>';
  function install(hooks) {
    const $ = id => document.getElementById(id);
    const dock = document.createElement('section');
    dock.id = 'workMemoDock';
    dock.className = 'work-memo';
    dock.setAttribute('aria-label', '資料に保存する作業メモ');
    dock.innerHTML = `<div id="workMemoResize" class="memo-resize" role="separator" aria-orientation="horizontal" aria-label="作業メモの高さを調整" tabindex="0" hidden><span></span></div>
      <header class="memo-header">
        <button id="workMemoToggle" class="memo-toggle" aria-expanded="false" aria-controls="workMemoBody">${icon}<strong>作業メモ</strong><span id="workMemoBadge" class="memo-badge" hidden></span><span class="memo-chevron" aria-hidden="true">⌃</span></button>
        <span id="workMemoContext" class="memo-context">下書きや確認事項を、この資料に残せます</span>
        <div id="workMemoActions" class="memo-actions" hidden><button id="workMemoWrap" class="memo-wrap" aria-pressed="true" title="長い行を画面幅で折り返す">↵ 折り返し</button><button id="workMemoPlace" class="memo-place" disabled title="メモの文章を選択すると、紙面へ追加できます"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M14 3h7v7M21 3 10 14M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/></svg>選択部分を紙面へ</button></div>
      </header>
      <div id="workMemoBody" class="memo-body" hidden>
        <label class="sr-only" for="workMemoText">作業メモ。文章やSQL、VBAの下書きを入力できます</label>
        <textarea id="workMemoText" maxlength="200000" wrap="soft" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" placeholder="あとで確認すること、説明文の下書き、SQLやVBAのコードをここに。&#10;&#10;文章を選択すると、右上の「選択部分を紙面へ」から資料へ追加できます。" aria-describedby="workMemoHelp workMemoLimit"></textarea>
        <footer class="memo-footer"><span id="workMemoSave" class="memo-save" role="status"><i></i><span>資料と一緒に自動保存</span></span><span id="workMemoHelp" class="memo-help">文章を選択して紙面へ追加 · Tabで字下げ · Escで入力を終える</span><span id="workMemoPosition" class="memo-position">1行 · 1列</span><span id="workMemoLimit" class="memo-limit">0 / 200,000文字</span></footer>
      </div>`;
    document.querySelector('.editor-panel').append(dock);
    const text = $('workMemoText'), grip = $('workMemoResize');
    let docRef = null, state = {open:false,height:260,wrap:true,scrollTop:0,scrollLeft:0,start:0,end:0};
    let generation = 0, viewTimer = null, writeChain = Promise.resolve(), frame = null, interacted = false, placing = false, resizing = null, backupWarning = false;
    let lastValue = '', selection = {start:0,end:0};
    const key = () => docRef?.projectId ? 'memo-view:' + docRef.projectId : null;
    function limits() {
      const available = Math.max(0, document.querySelector('.editor-panel').clientHeight);
      return {min:Math.min(156,Math.max(112,available-150)), max:Math.max(112,Math.min(560,available-175))};
    }
    function clampHeight(value) {const l = limits(); return Math.round(Math.max(Math.min(l.min,l.max), Math.min(l.max, Number(value) || 260)));}
    function resized() {if(frame)cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{frame=null;window.dispatchEvent(new Event('resize'));});}
    function captureView() {
      state.scrollTop=text.scrollTop;state.scrollLeft=text.scrollLeft;
      state.start=text.selectionStart;state.end=text.selectionEnd;
    }
    function flushView() {
      clearTimeout(viewTimer);viewTimer=null;
      const id=key();if(!id)return writeChain;
      captureView();const saved=structuredClone(state);
      try{localStorage.setItem('stepnote.'+id,JSON.stringify(saved));}catch{}
      writeChain=writeChain.catch(()=>{}).then(()=>StepDB.put(id,saved)).catch(()=>{});
      return writeChain;
    }
    function saveView() {clearTimeout(viewTimer);viewTimer=setTimeout(flushView,250);}
    function selectedValue() {return text.value.slice(selection.start,selection.end);}
    function selectionChanged() {
      selection={start:text.selectionStart,end:text.selectionEnd};
      const prefix=text.value.slice(0,selection.end),line=prefix.split('\n').length,column=prefix.length-prefix.lastIndexOf('\n');
      $('workMemoPosition').textContent=line.toLocaleString('ja-JP')+'行 · '+column.toLocaleString('ja-JP')+'列';
      const n=selection.end-selection.start;
      $('workMemoPlace').disabled=placing||hooks.blocked()||!selectedValue().trim()||n>MAX_PLACE;
      $('workMemoPlace').title=n>MAX_PLACE?'1回に紙面へ追加できる文章は16,000文字までです。':n?'選択した文章を現在のページの続きへ追加します。メモにも残ります。':'メモの文章を選択すると、紙面へ追加できます';
      $('workMemoLimit').textContent=(n?n.toLocaleString('ja-JP')+'文字選択 ／ ':'')+text.value.length.toLocaleString('ja-JP')+'文字';
      $('workMemoLimit').title='作業メモは200,000文字、紙面への追加は1回16,000文字まで';
      $('workMemoBadge').hidden=!text.value.length;
      $('workMemoBadge').textContent=text.value.length.toLocaleString('ja-JP')+'字';
    }
    function saveStatus() {
      const value=$('saveStatus').textContent,failed=/失敗/.test(value),pending=/保存中/.test(value);
      $('workMemoSave').dataset.state=failed?'error':pending?'pending':'saved';
      $('workMemoSave').lastElementChild.textContent=failed?'保存に失敗 — 作業を保存してください':pending?'保存中…':'資料と一緒に端末内へ保存';
    }
    function applyView({focus=false}={}) {
      state.height=clampHeight(state.height);
      dock.classList.toggle('memo-open',state.open);dock.classList.toggle('memo-nowrap',!state.wrap);
      dock.style.setProperty('--memo-height',state.height+'px');
      $('workMemoToggle').setAttribute('aria-expanded',String(state.open));
      $('workMemoToggle').title=state.open?'作業メモを閉じる':'作業メモを開く';
      $('workMemoBody').hidden=!state.open;$('workMemoActions').hidden=!state.open;grip.hidden=!state.open;
      $('workMemoWrap').setAttribute('aria-pressed',String(state.wrap));
      text.wrap=state.wrap?'soft':'off';
      const l=limits();grip.setAttribute('aria-valuemin',String(Math.min(l.min,l.max)));grip.setAttribute('aria-valuemax',String(l.max));grip.setAttribute('aria-valuenow',String(state.height));
      $('workMemoContext').textContent=state.open?'この資料の下書き・確認事項':'下書きや確認事項を、この資料に残せます';
      $('workMemoContext').title=docRef?.title||'';
      selectionChanged();resized();
      if(focus)text.focus({preventScroll:true});
    }
    function update() {
      const doc=hooks.doc();
      if(docRef!==doc) {
        flushView();const token=++generation;docRef=doc;interacted=false;placing=false;backupWarning=false;
        const memo=normalise(doc.workMemo);lastValue=memo.text;
        // Setting a document value starts a fresh native text editing history.
        text.value=memo.text;text.setSelectionRange(0,0);selection={start:0,end:0};text.scrollTop=text.scrollLeft=0;
        state={open:!!memo.text,height:260,wrap:true,scrollTop:0,scrollLeft:0,start:0,end:0};
        applyView();
        function restoreView(saved){
          if(token!==generation||interacted||docRef!==hooks.doc())return;
          if(saved&&typeof saved==='object') {
            state={...state,open:saved.open===true,height:clampHeight(saved.height),wrap:saved.wrap!==false,scrollTop:Math.max(0,Number(saved.scrollTop)||0),scrollLeft:Math.max(0,Number(saved.scrollLeft)||0),start:Math.max(0,Math.min(text.value.length,Number(saved.start)||0)),end:Math.max(0,Math.min(text.value.length,Number(saved.end)||0))};
            applyView();text.setSelectionRange(state.start,Math.max(state.start,state.end));text.scrollTop=state.scrollTop;text.scrollLeft=state.scrollLeft;selectionChanged();
          }
        }
        const id=key();let local=null;
        try{local=JSON.parse(localStorage.getItem('stepnote.'+id)||'null');}catch{}
        if(local)restoreView(local);else if(id)writeChain.then(()=>StepDB.get(id)).then(restoreView).catch(()=>{});
      }
      text.readOnly=placing||hooks.blocked();
      $('workMemoToggle').disabled=placing||hooks.blocked();
      selectionChanged();saveStatus();
    }
    function commitText() {
      if(docRef!==hooks.doc())return;
      if(text.value.length>MAX_TEXT){text.value=lastValue;hooks.notify('作業メモは200,000文字までです。内容を分けてください。',true);return;}
      lastValue=text.value;docRef.workMemo={format:'stepnote-memo/v1',text:lastValue,updatedAt:Math.max(Date.now(),(docRef.workMemo?.updatedAt||0)+1)};
      if(!backup(docRef)&&!backupWarning){backupWarning=true;hooks.notify('メモの一時保存ができませんでした。入力後に上部が「端末内に保存済み」になるのを確認してください。',true);}
      interacted=true;hooks.changed();selectionChanged();saveView();
    }
    text.addEventListener('input',commitText);
    text.addEventListener('paste',event=>{
      const value=event.clipboardData?.getData('text/plain')||'';
      if(text.value.length-(text.selectionEnd-text.selectionStart)+value.replace(/\r\n?/g,'\n').length>MAX_TEXT){event.preventDefault();hooks.notify('貼り付けると200,000文字を超えます。内容を分けてください。',true);}
    });
    text.addEventListener('select',()=>{selectionChanged();saveView();});
    text.addEventListener('keyup',selectionChanged);
    text.addEventListener('pointerdown',()=>{interacted=true;});
    text.addEventListener('scroll',saveView,{passive:true});
    text.addEventListener('blur',()=>{selectionChanged();flushView();});
    function replaceRange(from,to,value) {
      text.focus({preventScroll:true});text.setSelectionRange(from,to);
      const before=text.value;
      // Chrome's native text editing command keeps Tab indentation in Ctrl+Z / Ctrl+Y history.
      const done=document.execCommand('insertText',false,value);
      if(!done){text.setRangeText(value,from,to,'end');commitText();}
      else if(text.value!==before&&lastValue!==text.value)commitText();
    }
    text.addEventListener('keydown',event=>{
      if(event.isComposing||event.keyCode===229)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();text.blur();$('workMemoToggle').focus({preventScroll:true});return;}
      if(event.key!=='Tab'||event.ctrlKey||event.metaKey||event.altKey||text.readOnly)return;
      event.preventDefault();event.stopPropagation();
      const start=text.selectionStart,end=text.selectionEnd,value=text.value;
      if(start===end&&!event.shiftKey){if(value.length+4>MAX_TEXT){hooks.notify('作業メモは200,000文字までです。',true);return;}replaceRange(start,end,'    ');return;}
      const from=start===0?0:value.lastIndexOf('\n',start-1)+1,effectiveEnd=end>start&&value[end-1]==='\n'?end-1:end;
      const found=value.indexOf('\n',effectiveEnd),to=found<0?value.length:found,block=value.slice(from,to);
      const next=block.split('\n').map(line=>event.shiftKey?line.replace(/^(?:\t| {1,4})/,''):'    '+line).join('\n');
      if(next===block)return;
      if(value.length-block.length+next.length>MAX_TEXT){hooks.notify('作業メモは200,000文字までです。',true);return;}
      replaceRange(from,to,next);
      if(start===end){const removed=block.length-next.length;text.setSelectionRange(Math.max(from,start-removed),Math.max(from,start-removed));}
      else text.setSelectionRange(from,from+next.length);
      selectionChanged();saveView();
    });
    $('workMemoToggle').addEventListener('click',()=>{
      interacted=true;captureView();state.open=!state.open;
      if(!state.open&&document.activeElement===text)text.blur();
      applyView({focus:state.open});flushView();
    });
    $('workMemoWrap').addEventListener('click',()=>{interacted=true;state.wrap=!state.wrap;applyView();flushView();});
    $('workMemoPlace').addEventListener('pointerdown',event=>event.preventDefault());
    $('workMemoPlace').addEventListener('click',async()=>{
      selectionChanged();const value=selectedValue();if(placing||hooks.blocked()||!value.trim())return;
      if(value.length>MAX_PLACE){hooks.notify('紙面への追加は1回16,000文字までです。範囲を小さく選んでください。',true);return;}
      const origin=docRef,token=generation;placing=true;update();
      try {
        await hooks.place(paperText(value),{origin,valid:()=>docRef===origin&&generation===token});
        if(token===generation)hooks.notify('選択した文章を紙面へ追加しました。メモにも残しています。「戻す」で配置を取り消せます。');
      } catch(error) {if(token===generation)hooks.notify(error.message||'文章を追加できませんでした。',true);}
      finally{if(token===generation){placing=false;update();}}
    });
    grip.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;event.preventDefault();interacted=true;
      resizing={id:event.pointerId,y:event.clientY,height:state.height};grip.setPointerCapture(event.pointerId);dock.classList.add('memo-resizing');
    });
    grip.addEventListener('pointermove',event=>{if(!resizing||resizing.id!==event.pointerId)return;state.height=clampHeight(resizing.height+resizing.y-event.clientY);applyView();});
    const finishResize=()=>{if(!resizing)return;resizing=null;dock.classList.remove('memo-resizing');flushView();};
    grip.addEventListener('pointerup',finishResize);grip.addEventListener('pointercancel',finishResize);grip.addEventListener('lostpointercapture',finishResize);
    grip.addEventListener('keydown',event=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();event.stopPropagation();interacted=true;const l=limits();state.height=clampHeight(event.key==='Home'?l.min:event.key==='End'?l.max:state.height+(event.key==='ArrowUp'?16:-16));applyView();flushView();
    });
    window.addEventListener('resize',()=>{if(!state.open)return;const h=clampHeight(state.height);if(h!==state.height){state.height=h;dock.style.setProperty('--memo-height',h+'px');grip.setAttribute('aria-valuenow',String(h));saveView();}});
    window.addEventListener('pagehide',flushView);document.addEventListener('visibilitychange',()=>{if(document.hidden)flushView();});
    new MutationObserver(saveStatus).observe($('saveStatus'),{childList:true,characterData:true,subtree:true});
    update();return{update,flush:flushView};
  }
  return {MAX_TEXT,MAX_PLACE,empty,normalise,paperText,backup,saved,clearPending,recover,install};
})();
