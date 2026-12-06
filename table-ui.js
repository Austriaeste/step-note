'use strict';
window.StepNoteTableUI={install(hooks){
  const $=id=>document.getElementById(id),T=StepNoteTable,M=StepNotePageModel;
  let cell={id:null,r:0,c:0},origin=null,editingNode=null;
  const template=document.createElement('template');template.innerHTML=`<dialog id="tableDialog" class="table-dialog" aria-labelledby="tableDialogTitle"><header><div><span class="eyebrow">TABLE</span><h2 id="tableDialogTitle">表を挿入</h2><p>罫線付きの表を置き、セルへ直接入力できます。</p></div><button id="tableClose" class="icon-button" aria-label="閉じる">×</button></header><div class="table-dialog-body"><div class="table-dimensions"><label>行数<input id="tableRows" type="number" min="1" max="30" value="3"></label><span>×</span><label>列数<input id="tableCols" type="number" min="1" max="12" value="3"></label></div><label class="table-header-option"><input id="tableHeader" type="checkbox" checked>先頭行を見出しにする</label><p id="tableInsertStatus" role="status"></p><p>挿入後も行・列を追加・削除できます。移動は表の上のハンドルをドラッグします。</p></div><footer><button id="tableCancel" class="secondary">キャンセル</button><button id="tableInsert" class="primary">この表を配置</button></footer></dialog>`;document.body.append(template.content);
  const actions=document.createElement('div');actions.id='contextTableActions';actions.className='context-actions';actions.hidden=true;actions.innerHTML=`<button id="tableEdit" class="secondary">セルに入力</button><button id="tableAddRow" class="secondary">＋ 行</button><button id="tableAddCol" class="secondary">＋ 列</button><button id="tableDeleteRow" class="quiet">行を削除</button><button id="tableDeleteCol" class="quiet">列を削除</button><label class="quick-font">文字<input id="tableFont" type="number" min="6" max="36" step="1" aria-label="表の文字サイズ"><span>pt</span></label><label class="table-header-option"><input id="tableHasHeader" type="checkbox">見出し行</label><button id="tableFit" class="secondary">高さを合わせる</button><span id="tableCellStatus" class="live-text-status"></span>`;$('selectionBar').append(actions);
  function status(message,error=false){$('tableInsertStatus').textContent=message;$('tableInsertStatus').classList.toggle('error',error);}
  function open(){if(hooks.blocked())return;document.activeElement?.blur?.();hooks.closeImageEdit();origin=hooks.doc();status('');$('tableDialog').showModal();$('tableRows').focus();$('tableRows').select();}
  $('addTable').addEventListener('click',open);for(const id of ['tableClose','tableCancel'])$(id).addEventListener('click',()=>$('tableDialog').close());
  function check(){try{T.normalise({rows:Number($('tableRows').value),cols:Number($('tableCols').value)});status(`${$('tableRows').value}行 × ${$('tableCols').value}列`);$('tableInsert').disabled=false;}catch(e){status(e.message,true);$('tableInsert').disabled=true;}}
  for(const id of ['tableRows','tableCols'])$(id).addEventListener('input',check);
  $('tableInsert').addEventListener('click',async()=>{try{
    if(origin!==hooks.doc())throw Error('資料が切り替わりました。表の挿入を開き直してください。');
    const config=T.normalise({rows:Number($('tableRows').value),cols:Number($('tableCols').value),header:$('tableHeader').checked});
    if(T.count(origin)+config.rows*config.cols>T.MAX_CELLS)throw Error('表は資料全体で6,000セルまでです。');
    await hooks.insert(config);$('tableDialog').close();hooks.notify('表を配置しました。セルをクリックして入力できます。');
  }catch(e){status(e.message,true);}});
  function target(){const a=hooks.found();return a?.el.type==='table'?a:null;}
  function update(){const a=target();actions.hidden=!a;if(!a)return;if(cell.id!==a.el.id)cell={id:a.el.id,r:0,c:0};cell.r=Math.min(cell.r,a.el.rows-1);cell.c=Math.min(cell.c,a.el.cols-1);
    if(document.activeElement!==$('tableFont'))$('tableFont').value=Math.round(a.el.fontSize*10)/10;$('tableHasHeader').checked=a.el.header;$('tableDeleteRow').disabled=a.el.rows===1;$('tableDeleteCol').disabled=a.el.cols===1;
    const m=T.metrics(a.el),overflow=m.narrow||m.required>a.el.h+.35;$('tableCellStatus').textContent=`${cell.r+1}行${cell.c+1}列 · ${overflow?'枠に収まりません':'クリックで入力 · Tabで次のセル'}`;$('tableCellStatus').classList.toggle('overflow',overflow);
  }
  function style(node,el,paper){
    const grid=node.querySelector('.paper-table');if(!grid)return;const dim=M.size(hooks.pages().find(p=>p.id===paper.dataset.page)),scale=paper.getBoundingClientRect().width/(dim.w*M.S),m=T.metrics(el);
    Object.assign(grid.style,{width:el.w*M.S+'px',height:el.h*M.S+'px',transform:`scale(${scale})`});let y=0;
    for(let r=0;r<el.rows;r++){for(let c=0;c<el.cols;c++){
      const shell=grid.querySelector(`[data-row="${r}"][data-col="${c}"]`),text=shell?.querySelector('.table-cell-text');if(!shell||!text)continue;
      Object.assign(shell.style,{left:c*m.width*M.S+'px',top:y*M.S+'px',width:m.width*M.S+'px',height:m.heights[r]*M.S+'px',background:el.header&&r===0?el.headerFill:'#fff',boxShadow:`inset 0 0 0 ${.25*M.S}px ${el.borderColor}`});
      Object.assign(text.style,{left:el.padding*M.S+'px',top:el.padding*M.S+'px',width:Math.max(.2,m.width-2*el.padding)*M.S+'px',height:Math.max(.2,m.heights[r]-2*el.padding)*M.S+'px',fontSize:el.fontSize*M.PT+'px',fontWeight:el.header&&r===0?'600':'400',fontFamily:M.FONT,color:el.color});
      if(!text.isContentEditable)text.textContent=el.cells[r][c];
    }y+=m.heights[r];}node.dataset.overflow=String(m.narrow||m.required>el.h+.35);node.querySelector('.table-overflow').hidden=node.dataset.overflow!=='true';
  }
  function start(node,el,p,r,c){
    if(editingNode&&editingNode!==node)editingNode.blur();hooks.select(el.id,p.id);cell={id:el.id,r,c};
    if(!node.isContentEditable){hooks.record();node.contentEditable='plaintext-only';node.setAttribute('role','textbox');node.setAttribute('aria-multiline','true');}
    hooks.editing(true);editingNode=node;node.closest('.paper-item').classList.add('table-editing');node.focus({preventScroll:true});const sel=getSelection(),range=document.createRange();range.selectNodeContents(node);range.collapse(false);sel.removeAllRanges();sel.addRange(range);hooks.reveal(node);update();
  }
  function mount(node,el,p){
    const grid=document.createElement('div');grid.className='paper-table';grid.setAttribute('role','table');grid.setAttribute('aria-label',`${el.rows}行${el.cols}列の表`);node.append(grid);node.title='セルをクリックして入力 / 表の上のハンドルで移動';
    for(let r=0;r<el.rows;r++)for(let c=0;c<el.cols;c++){
      const shell=document.createElement('div');shell.className='table-cell';shell.dataset.row=r;shell.dataset.col=c;shell.setAttribute('role',el.header&&r===0?'columnheader':'cell');const text=document.createElement('div');text.className='table-cell-text';text.textContent=el.cells[r][c];text.setAttribute('aria-label',`${r+1}行${c+1}列の入力欄`);shell.append(text);grid.append(shell);
      shell.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.stopPropagation();if(!text.isContentEditable){e.preventDefault();start(text,el,p,r,c);}});
      text.addEventListener('beforeinput',e=>{
        if(e.inputType?.startsWith('insert')&&e.data){const selection=getSelection(),removed=selection&&text.contains(selection.anchorNode)?selection.toString().length:0;if(text.innerText.length-removed+e.data.length>T.MAX_TEXT){e.preventDefault();hooks.notify('1セルは4,000文字までです。文章を分けてください。',true);}}
      });
      text.addEventListener('paste',e=>{
        const value=e.clipboardData.getData('text/plain'),html=e.clipboardData.getData('text/html');
        if(value.includes('\t')||/<table\b/i.test(html)){
          e.preventDefault();e.stopImmediatePropagation();try{const parsed=StepNoteIntake.parse(value,'table',html),tables=parsed.blocks.filter(b=>b.type==='table');if(tables.length!==1||parsed.blocks.some(b=>b.type!=='table'))throw Error('表の範囲を選んでコピーしてください。');pasteCells(tables[0].cells);}catch(error){hooks.notify(error.message,true);}return;
        }
        const selection=getSelection(),removed=selection&&text.contains(selection.anchorNode)?selection.toString().length:0;if(text.innerText.length-removed+value.length>T.MAX_TEXT){e.preventDefault();hooks.notify('1セルは4,000文字までです。文章を分けて貼り付けてください。',true);}
      });
      text.addEventListener('input',()=>{
        const value=text.innerText.replace(/\r/g,'');if(value.length>T.MAX_TEXT){text.textContent=el.cells[r][c];hooks.notify('1セルは4,000文字までです。文章を別のセルか文章枠に分けてください。',true);return;}
        el.cells[r][c]=value;const m=T.metrics(el);el.h=Math.min(hooks.bottom(p)-el.y,Math.max(el.h,m.required));style(node,el,node.closest('.paper'));hooks.commit();update();
      });
      text.addEventListener('blur',()=>{if(!text.isContentEditable)return;text.removeAttribute('contenteditable');text.removeAttribute('role');text.removeAttribute('aria-multiline');editingNode=null;hooks.editing(false);node.classList.remove('table-editing');hooks.commit();update();});
      text.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Escape'||e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();e.stopPropagation();text.blur();node.focus({preventScroll:true});}else if(e.key==='Tab'){e.preventDefault();e.stopPropagation();const index=r*el.cols+c+(e.shiftKey?-1:1);text.blur();if(index<0||index>=el.rows*el.cols){node.focus({preventScroll:true});return;}const rr=Math.floor(index/el.cols),cc=index%el.cols,next=grid.querySelector(`[data-row="${rr}"][data-col="${cc}"] .table-cell-text`);start(next,el,p,rr,cc);}});
    }
    const grip=document.createElement('div');grip.className='table-move-handle';grip.textContent='⠿ 表を移動';grip.setAttribute('aria-label','表全体をドラッグで移動');node.append(grip);
    const warning=document.createElement('span');warning.className='table-overflow';warning.textContent='表が枠に収まりません · 幅・高さ・文字サイズを調整';node.append(warning);
  }
  function edit(){const a=target();if(!a)return;const node=document.querySelector(`.paper-item[data-id="${a.el.id}"] .table-cell[data-row="${cell.r}"][data-col="${cell.c}"] .table-cell-text`);if(node)start(node,a.el,a.p,cell.r,cell.c);}
  function pasteCells(matrix){
    const a=target();if(!a)return;const rows=Math.max(a.el.rows,cell.r+matrix.length),cols=Math.max(a.el.cols,cell.c+Math.max(...matrix.map(r=>r.length)));
    if(rows>30||cols>12||rows*cols>240||T.count(hooks.doc())-a.el.rows*a.el.cols+rows*cols>T.MAX_CELLS)throw Error('貼り付け先は30行・12列・240セルまでです。範囲を小さくするか紙面の余白へ貼り付けてください。');
    const cells=Array.from({length:rows},(_,r)=>Array.from({length:cols},(_,c)=>a.el.cells[r]?.[c]??''));for(let r=0;r<matrix.length;r++)for(let c=0;c<matrix[r].length;c++)cells[cell.r+r][cell.c+c]=matrix[r][c];
    const clean=T.normalise({...a.el,rows,cols,cells});document.activeElement?.blur?.();hooks.record();Object.assign(a.el,clean);a.el.h=Math.min(hooks.bottom(a.p)-a.el.y,Math.max(a.el.h,T.metrics(a.el).required));hooks.commit();hooks.render();hooks.notify('セルへまとめて貼り付けました。「戻す」で取り消せます。');
  }
  function change(action){const a=target();if(!a)return;document.activeElement?.blur?.();try{
    const next=structuredClone(a.el);action(next);Object.assign(next,T.normalise(next));
    if(T.count(hooks.doc())-a.el.rows*a.el.cols+next.rows*next.cols>T.MAX_CELLS)throw Error('表は資料全体で6,000セルまでです。');
    const m=T.metrics(next),required=m.required;if(m.narrow||required>hooks.bottom(a.p)-next.y+.35)throw Error('表がページに収まりません。幅を広げるか文字を小さくしてください。');next.h=Math.max(next.h,required);
    hooks.record();Object.assign(a.el,next);hooks.commit();hooks.render();
  }catch(e){hooks.notify(e.message,true);update();}}
  $('tableEdit').addEventListener('click',edit);
  $('tableAddRow').addEventListener('click',()=>change(e=>{e.cells.splice(cell.r+1,0,Array(e.cols).fill(''));e.rows++;}));
  $('tableAddCol').addEventListener('click',()=>change(e=>{e.cells.forEach(row=>row.splice(cell.c+1,0,''));e.cols++;}));
  $('tableDeleteRow').addEventListener('click',()=>{const a=target();if(!a||a.el.rows===1)return;if(a.el.cells[cell.r].some(v=>v)&&!confirm('選択中の行を文字ごと削除しますか？「戻す」で取り消せます。'))return;change(e=>{e.cells.splice(cell.r,1);e.rows--;});});
  $('tableDeleteCol').addEventListener('click',()=>{const a=target();if(!a||a.el.cols===1)return;if(a.el.cells.some(row=>row[cell.c])&&!confirm('選択中の列を文字ごと削除しますか？「戻す」で取り消せます。'))return;change(e=>{e.cells.forEach(row=>row.splice(cell.c,1));e.cols--;});});
  $('tableFont').addEventListener('change',()=>{const value=Number($('tableFont').value);if(value<6||value>36){hooks.notify('表の文字は6〜36ptで指定してください。',true);update();return;}change(e=>{e.fontSize=value;});});
  $('tableHasHeader').addEventListener('change',()=>change(e=>{e.header=$('tableHasHeader').checked;}));
  $('tableFit').addEventListener('click',()=>change(e=>{e.h=T.metrics(e).required;}));
  return{mount,style,update,edit,close:()=>{editingNode?.blur();if($('tableDialog').open)$('tableDialog').close();},isOpen:()=>$('tableDialog').open};
}};
