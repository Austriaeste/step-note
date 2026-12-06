'use strict';
window.StepNoteIntake=(()=>{
  const MAX=2*1024*1024,MAX_BLOCKS=600,R=StepNoteRich;
  const md=window.markdownit({html:false,breaks:true,linkify:false,typographer:false});
  function source(value){if(typeof value!=='string'||value.length>MAX)throw Error('取り込む文章は2MB以下にしてください。');return value.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');}
  function paragraph(runs,extra={}){runs=R.merge(runs);return{type:'text',text:runs.map(r=>r.text).join(''),runs,...extra};}
  function inline(tokens){
    const result=[];let bold=0,italic=0,href='';
    for(const t of tokens||[]){
      if(t.type==='strong_open')bold++;else if(t.type==='strong_close')bold=Math.max(0,bold-1);
      else if(t.type==='em_open')italic++;else if(t.type==='em_close')italic=Math.max(0,italic-1);
      else if(t.type==='link_open')href=R.safeLink(t.attrGet('href'));else if(t.type==='link_close')href='';
      else if(t.type==='image')result.push({image:t.attrGet('src'),alt:t.content||'画像'});
      else if(['text','code_inline','softbreak','hardbreak','html_inline'].includes(t.type))result.push({text:['softbreak','hardbreak'].includes(t.type)?'\n':t.content,...(bold?{bold:true}:{}),...(italic?{italic:true}:{}),...(href?{href}:{}),...(t.type==='code_inline'?{code:true}:{})});
    }return result;
  }
  function markdown(value){
    value=source(value);const tokens=md.parse(value,{}),blocks=[],lists=[];let semantic='paragraph',level=0,quote=0,itemPrefix='',firstInItem=false;
    for(let i=0;i<tokens.length;i++){
      const t=tokens[i];
      if(t.type==='table_open'){
        const cells=[];let row=null,cell='',header=false;
        for(i++;i<tokens.length&&tokens[i].type!=='table_close';i++){
          const a=tokens[i];if(a.type==='thead_open')header=true;
          if(a.type==='tr_open'){row=[];cells.push(row);}else if(a.type==='inline')cell=inline(a.children).map(r=>r.text??`[画像：${r.alt}]`).join('');
          else if(a.type==='th_close'||a.type==='td_close'){row.push(cell);cell='';}
        }if(cells.length)blocks.push({type:'table',cells,header});continue;
      }
      if(t.type==='bullet_list_open'||t.type==='ordered_list_open'){lists.push({ordered:t.type==='ordered_list_open',next:Number(t.attrGet('start'))||1});continue;}
      if(t.type==='bullet_list_close'||t.type==='ordered_list_close'){lists.pop();continue;}
      if(t.type==='list_item_open'){const list=lists.at(-1);itemPrefix='  '.repeat(Math.max(0,lists.length-1))+(list?.ordered?`${list.next++}. `:'• ');firstInItem=true;continue;}
      if(t.type==='list_item_close'){itemPrefix='';continue;}
      if(t.type==='blockquote_open'){quote++;continue;}if(t.type==='blockquote_close'){quote--;continue;}
      if(t.type==='heading_open'){semantic='heading';level=Number(t.tag.slice(1));continue;}
      if(t.type==='paragraph_open'){semantic=lists.length?'list':quote?'quote':'paragraph';continue;}
      if(t.type==='inline'){
        let runs=[];const prefix=firstInItem?itemPrefix:'';if(prefix)runs.push({text:prefix});firstInItem=false;
        const flush=()=>{if(runs.length){blocks.push(paragraph(runs,{semantic,level,prefix}));runs=[];}};
        for(const r of inline(t.children)){if(r.image){flush();blocks.push({type:'image',src:r.image,alt:r.alt});}else runs.push(r);}flush();
      }
      if(t.type==='fence'||t.type==='code_block'){
        const lang=t.info?.trim().split(/\s/)[0].toLowerCase(),text=t.content.replace(/\n$/,'').replace(/\t/g,'    ');
        blocks.push(lang==='mermaid'?{type:'mermaid',source:text}:{...paragraph([{text}],{semantic:'code'}),mono:true});
      }
      if(t.type==='hr')blocks.push(paragraph([{text:'────────────'}],{semantic:'paragraph'}));
      if(blocks.length>MAX_BLOCKS)throw Error('文章の区切りが多すぎます。600個以内に分けて取り込んでください。');
    }
    return{blocks,warnings:[],title:blocks.find(b=>b.semantic==='heading')?.text||''};
  }
  // Parsing takes place in an inert template. Imported markup is never mounted or executed.
  function html(value){
    value=source(value);const template=document.createElement('template');template.innerHTML=value;
    const blocks=[],warnings=[],skip=new Set(['HEAD','TITLE','SCRIPT','STYLE','IFRAME','OBJECT','EMBED','LINK','META','FORM','INPUT','BUTTON','SVG','MATH','NOSCRIPT','TEMPLATE']);
    const blockTags=new Set(['HTML','BODY','P','DIV','SECTION','ARTICLE','HEADER','FOOTER','MAIN','H1','H2','H3','H4','H5','H6','UL','OL','LI','TABLE','PRE','BLOCKQUOTE','HR']);
    function rich(node,style={}){
      if(node.nodeType===Node.TEXT_NODE)return[{text:node.textContent.replace(/[\t\r\n ]+/g,' '),...style}];if(node.nodeType!==Node.ELEMENT_NODE||skip.has(node.tagName))return[];
      if(node.tagName==='BR')return[{text:'\n',...style}];if(node.tagName==='IMG')return[{image:node.getAttribute('src')||'',alt:node.getAttribute('alt')||'画像'}];
      const next={...style};if(['B','STRONG'].includes(node.tagName))next.bold=true;if(['I','EM'].includes(node.tagName))next.italic=true;if(node.tagName==='CODE')next.code=true;if(node.tagName==='A'){const href=R.safeLink(node.getAttribute('href'));if(href)next.href=href;}
      return [...node.childNodes].flatMap(n=>rich(n,next));
    }
    function textOfCell(node){return rich(node).map(r=>r.text??`[画像：${r.alt}]`).join('').trim();}
    function table(node){
      const occupied=[],matrix=[],headers=[];let count=0;
      const trs=[...node.querySelectorAll('tr')].filter(tr=>tr.closest('table')===node);
      if(trs.length>1000)throw Error('一度に取り込める表は1,000行までです。');
      trs.forEach((tr,r)=>{matrix[r]||=[];occupied[r]||=[];let c=0;headers[r]=false;
        for(const cell of [...tr.children].filter(n=>['TD','TH'].includes(n.tagName))){while(occupied[r][c])c++;const rs=Math.max(1,Math.min(1000,Number(cell.getAttribute('rowspan'))||1)),cs=Math.max(1,Math.min(13,Number(cell.getAttribute('colspan'))||1));if(c+cs>12||r+rs>1000)throw Error('表は12列以下の範囲を選んでください。');
          if(cell.querySelector('table'))warnings.push('入れ子の表はセル内の文章として取り込みました。');
          const text=textOfCell(cell);if(text.length>StepNoteTable.MAX_TEXT)throw Error('1セルは4,000文字までです。');if(cell.tagName==='TH')headers[r]=true;
          for(let y=r;y<r+rs;y++){matrix[y]||=[];occupied[y]||=[];for(let x=c;x<c+cs;x++){if(occupied[y][x])throw Error('表の結合セルが重なっています。範囲を選び直してください。');matrix[y][x]=y===r&&x===c?text:'';occupied[y][x]=true;count++;}}
          if(rs>1||cs>1)warnings.push('結合セルを通常のセルへ展開しました。');c+=cs;
        }
      });
      const cols=Math.max(0,...matrix.map(r=>r.length));if(!cols)return;
      if(count>StepNoteTable.MAX_CELLS)throw Error('取り込む表は合計6,000セルまでです。');
      blocks.push({type:'table',header:headers[0]===true,cells:matrix.map(row=>Array.from({length:cols},(_,i)=>row[i]||''))});
    }
    function addRich(nodes,extra={}){
      let run=[];function flush(){if(run.some(r=>r.text.trim()))blocks.push(paragraph(run,extra));run=[];}
      for(const n of nodes)for(const r of rich(n)){if(r.image){flush();blocks.push({type:'image',src:r.image,alt:r.alt});}else run.push(r);}flush();
    }
    function walk(container,depth=0){
      let pending=[];const flush=()=>{if(pending.length)addRich(pending,{semantic:'paragraph'});pending=[];};
      for(const n of container.childNodes){if(n.nodeType!==Node.ELEMENT_NODE){pending.push(n);continue;}if(skip.has(n.tagName))continue;
        if(!blockTags.has(n.tagName)){pending.push(n);continue;}flush();
        if(n.tagName==='TABLE'){table(n);continue;}
        if(n.tagName==='PRE'){blocks.push(paragraph([{text:n.textContent.replace(/\r/g,'').replace(/\t/g,'    ')}],{semantic:'code',mono:true}));continue;}
        if(/^H[1-6]$/.test(n.tagName)){addRich([n],{semantic:'heading',level:Number(n.tagName[1])});continue;}
        if(n.tagName==='UL'||n.tagName==='OL'){
          let number=Number(n.getAttribute('start'))||1;for(const li of n.children){if(li.tagName!=='LI')continue;const prefix='  '.repeat(Math.min(depth,6))+(n.tagName==='OL'?`${number++}. `:'• '),items=[...li.childNodes].filter(c=>!['UL','OL'].includes(c.tagName)),runs=[{text:prefix},...items.flatMap(c=>rich(c))];blocks.push(paragraph(runs.filter(r=>!r.image),{semantic:'list',prefix}));for(const nested of [...li.children].filter(c=>['UL','OL'].includes(c.tagName)))walk({childNodes:[nested]},depth+1);}continue;
        }
        if(n.tagName==='BLOCKQUOTE'){addRich([n],{semantic:'quote'});continue;}
        if([...n.children].some(c=>blockTags.has(c.tagName)))walk(n,depth);else addRich([n],{semantic:'paragraph'});
      }flush();
    }
    walk(template.content);if(blocks.length>MAX_BLOCKS)throw Error('取り込む区切りは600個以内にしてください。');
    if(/<(?:script|iframe|object|embed)\b/i.test(value))warnings.push('スクリプトや埋め込みアプリは取り込みません。');
    return{blocks,warnings:[...new Set(warnings)],title:blocks.find(b=>b.semantic==='heading')?.text||''};
  }
  function tsv(value){
    value=source(value);const rows=[];let row=[],cell='',quoted=false,atStart=true;
    for(let i=0;i<value.length;i++){
      const ch=value[i];if(quoted){if(ch==='"'&&value[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quoted=false;else cell+=ch;continue;}
      if(ch==='"'&&atStart){quoted=true;atStart=false;}else if(ch==='\t'){row.push(cell);cell='';atStart=true;}else if(ch==='\n'){row.push(cell);rows.push(row);row=[];cell='';atStart=true;}else{cell+=ch;atStart=false;}
    }
    if(quoted)throw Error('引用符で囲まれたセルの終わりを読み取れません。Excelから範囲をコピーし直してください。');
    if(cell||row.length||!rows.length){row.push(cell);rows.push(row);}const cols=Math.max(...rows.map(r=>r.length));
    if(cols>12||rows.length>1000||cols*rows.length>StepNoteTable.MAX_CELLS)throw Error('12列以下・合計6,000セル以下の範囲を選んでください。');
    const cells=rows.map(row=>Array.from({length:cols},(_,c)=>row[c]??''));if(cells.some(row=>row.some(c=>c.length>StepNoteTable.MAX_TEXT)))throw Error('1セルは4,000文字までです。');
    return cells;
  }
  function detect(text,htmlText=''){
    if(/^\s*```|^\s{0,3}#{1,6}\s/m.test(text))return'markdown';if(/\t/.test(text))return'table';if(/^\s*(?:(?:flowchart|graph)\s+(?:TD|TB|LR|RL|BT)\b|sequenceDiagram\b|classDiagram\b|stateDiagram(?:-v2)?\b|erDiagram\b|journey\b|gantt\b|pie\b|mindmap\b|timeline\b)/.test(text))return'mermaid';
    if(/^\s{0,3}(?:#{1,6}\s|```|[-*+]\s|>\s)|\*\*[^*]+\*\*|^\s*\|.+\|/m.test(text))return'markdown';
    if(/<(?:table|h[1-6]|ul|ol|pre|p|div)\b/i.test(htmlText||text))return'html';return'text';
  }
  function parse(value,format='auto',htmlText='',{header=false}={}){
    value=source(value);if(format==='auto')format=detect(value,htmlText);let result;
    if(format==='markdown')result=markdown(value);else if(format==='html')result=html(htmlText||value);else if(format==='table'){result=!/\t/.test(value)&&htmlText&&/<table\b/i.test(htmlText)?html(htmlText):{blocks:[{type:'table',cells:tsv(value),header}],warnings:[],title:''};}
    else if(format==='mermaid')result={blocks:[{type:'mermaid',source:value.replace(/^```mermaid\s*\n|\n```\s*$/g,'')}],warnings:[],title:''};
    else result={blocks:[paragraph([{text:value}],{semantic:'paragraph'})],warnings:[],title:''};
    if(!result.blocks.length||!result.blocks.some(b=>b.type!=='text'||b.text.trim()))throw Error('取り込める文章や表がありません。');
    if(result.blocks.filter(b=>b.type==='table').reduce((n,b)=>n+b.cells.length*Math.max(...b.cells.map(r=>r.length)),0)>StepNoteTable.MAX_CELLS)throw Error('表は合計6,000セルまでです。');
    if(result.blocks.reduce((n,b)=>n+(b.text?.length||b.source?.length||0)+(b.cells?.flat().join('').length||0),0)>160000)throw Error('一度に取り込む本文は16万文字以下に分けてください。');
    if(result.blocks.length>MAX_BLOCKS)throw Error('取り込む区切りは600個以内にしてください。');return{...result,format};
  }
  return{MAX,MAX_BLOCKS,parse,markdown,html,tsv,detect};
})();
