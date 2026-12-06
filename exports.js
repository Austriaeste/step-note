'use strict';
window.StepNoteExport = (() => {
  const escape = value => String(value||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const md = value => String(value||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\\`*_{}\[\]#|!]/g,'\\$&');
  const safeName = value => (value||'操作手順書').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,100)||'操作手順書';
  const tick = () => new Promise(requestAnimationFrame);
  async function pageHtml(doc,onProgress) {
    const model=doc.pageLayout,sections=[];let done=0;
    const total=model.pages.reduce((n,p)=>n+p.elements.length,0);
    for(const [n,page] of model.pages.entries()){
      const items=[];if(page.pdf){const src=await StepNoteDocuments.preview(doc,page,1400);items.push(`<img class="page-background" src="${src}" alt="取り込んだPDF原稿">`);}
      for(const el of page.elements){
        const position=`left:${el.x}mm;top:${el.y}mm;width:${el.w}mm;height:${el.h}mm;`;
        if(el.type==='table'){StepNoteTable.validate(el,page,n+1);items.push(`<div class="item table" style="${position}">${StepNoteTable.html(el,escape)}</div>`);}
        else if(el.type==='seal'){items.push(`<img class="item image" style="${position}" src="${await StepNoteSeal.url(el.seal)}" alt="${escape(el.seal.name)}の印鑑">`);}
        else if(el.type==='image'){
          const image=await StepNotePageModel.image(doc,el);
          items.push(`<img class="item image" style="${position}" src="${image.toDataURL('image/png')}" alt="配置した画像">`);
          image.width=0;image.height=0;
        }else{
          if(StepNotePageModel.measure(doc,el).height>el.h+.7)throw new Error(`${n+1}ページの文章が枠に収まりません。枠を広げるか、文字を小さくしてください。`);
          items.push(`<div class="item text" style="${position}${el.decoration?`background:${escape(el.background||'#fff1a8')};padding:${StepNotePageModel.inset(el)}mm;${el.decoration==='stamp'?`border:.45mm solid ${escape(el.color)};`:''}`:''}font-size:${el.fontSize}pt;${el.mono?'font-family:Consolas,monospace;':''}font-weight:${el.bold?600:400};color:${escape(el.color||'#34435b')};text-align:${['center','right'].includes(el.align)?el.align:'left'};">${StepNoteRich.html(el,escape,StepNotePageModel.resolve(doc,el))}</div>`);
        }
        onProgress(++done/Math.max(1,total));await tick();
      }
      if(model.pageNumbers&&!page.pdf)items.push(`<span class="page-number">${n+1} / ${model.pages.length}</span>`);
      const size=StepNotePageModel.size(page);sections.push(`<article class="paper" style="width:${size.w}mm;height:${size.h}mm;page:stepnote${n+1}" aria-label="${n+1}ページ">${items.join('')}</article>`);
    }
    const title=escape(doc.title||'操作手順書');
    const output=`<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><meta name="generator" content="StepNote 4.6"><title>${title}</title><style>*{box-sizing:border-box}body{margin:0;background:#e9edf4;color:#34435b;font-family:'Yu Gothic UI','Noto Sans CJK JP','Hiragino Sans',Meiryo,sans-serif}main{padding:24px;width:max-content;min-width:100%;display:flex;flex-direction:column;align-items:center;gap:24px}.paper{position:relative;width:210mm;height:297mm;overflow:hidden;background:white;box-shadow:0 5px 25px #24365020;flex:none}.page-background{position:absolute;inset:0;width:100%;height:100%}.item{position:absolute;margin:0;padding:0;border:0}.image{object-fit:contain;display:block}.text{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all;line-break:anywhere;line-height:1.5}.page-number{position:absolute;right:13mm;bottom:8mm;font-size:8.16pt;color:#92a0b5}${model.pages.map((p,n)=>{const d=StepNotePageModel.size(p);return`@page stepnote${n+1}{size:${d.w}mm ${d.h}mm;margin:0}`;}).join('')}@media print{body{background:white}main{padding:0;display:block;width:auto}.paper{margin:0;box-shadow:none;break-after:page}.paper:last-child{break-after:auto}}</style></head><body><main>${sections.join('')}</main></body></html>`;
    return {blob:new Blob([output],{type:'text/html;charset=utf-8'}),name:safeName(doc.title)+'.html'};
  }
  async function pageMarkdown(doc,onProgress){
    const zip=new JSZip(),base=safeName(doc.title),lines=[`# ${md(doc.title||'操作手順書')}`,''];let images=0,done=0;
    if(doc.author)lines.push(`作成者：${md(doc.author)}`,'');
    const total=doc.pageLayout.pages.reduce((n,p)=>n+p.elements.length,0);
    for(const [n,page]of doc.pageLayout.pages.entries()){
      lines.push(`## ${n+1}ページ`,'');if(page.pdf){const src=await StepNoteDocuments.preview(doc,page,1400),name=`pdf-page-${String(n+1).padStart(3,'0')}.jpg`;zip.file('images/'+name,src.split(',')[1],{base64:true});lines.push(`![元のPDF原稿](images/${name})`,'');}
      for(const el of [...page.elements].sort((a,b)=>a.y-b.y||a.x-b.x)){
        if(['image','seal'].includes(el.type)){
          const image=el.type==='seal'?await StepNoteSeal.render(el.seal):await StepNotePageModel.image(doc,el),name=`image-${String(++images).padStart(3,'0')}.png`;
          const blob=await new Promise(resolve=>image.toBlob(resolve,'image/png'));if(!blob)throw new Error('画像を書き出せませんでした。');
          zip.file('images/'+name,await blob.arrayBuffer());image.width=0;image.height=0;
          lines.push(`![${n+1}ページの画像${images}](images/${name})`,'');
        }else if(el.type==='table'){lines.push(...StepNoteTable.markdown(el,md),'');}
        else if(el.binding!=='documentTitle'){
          const value=StepNotePageModel.resolve(doc,el);let output=StepNoteRich.runs(el,value).map(r=>{let part=md(r.text);if(r.italic)part='*'+part+'*';if(r.bold)part='**'+part+'**';if(r.href)part='['+part+']('+r.href.replace(/[()]/g,c=>c==='('? '%28':'%29')+')';return part;}).join('');if(el.semantic==='heading')output='#'.repeat(el.headingLevel||2)+' '+output;else if(el.semantic==='code'){const fence='`'.repeat(Math.max(3,...(value.match(/`+/g)||[]).map(x=>x.length+1)));output=fence+'\n'+value+'\n'+fence;}else if(el.semantic==='quote')output=output.split('\n').map(l=>'> '+l).join('\n');else if(el.semantic==='list')output=output.replace(/^(\s*)• /,'$1- ');lines.push(output,'');
        }
        onProgress(++done/Math.max(1,total));await tick();
      }
    }
    zip.file(base+'.md',lines.join('\n'));
    zip.file('README.txt','Markdownファイルとimagesフォルダーを同じ場所に展開してください。\nページ内の画像・文章を、上から順に出力しています。位置・サイズ・重なりはPDFまたはHTMLで確認できます。\n画像は切り抜き・注釈・塗りつぶしを反映した出力です。元画像やOCR全文は含みません。\n');
    return{blob:await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:3}}),name:base+'_Markdown.zip'};
  }
  async function html(doc,render,onProgress=()=>{}) {
    if(doc.pageLayout)return pageHtml(doc,onProgress);
    const sections=[];
    for(let i=0;i<doc.steps.length;i++){
      const step=doc.steps[i],image=await render(step);
      sections.push(`<section id="step-${i+1}" class="step${step.pageBreakBefore?' force-page':''}"><h2><span>${String(i+1).padStart(2,'0')}</span>${escape(step.title||`手順 ${i+1}`)}</h2><img src="${image.toDataURL('image/png')}" alt="手順${i+1}の画面"><div class="description">${escape(step.description)}</div></section>`);
      image.width=0;image.height=0;onProgress((i+1)/doc.steps.length);await tick();
    }
    const title=escape(doc.title||'操作手順書');
    const text=`<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><meta name="generator" content="StepNote 4.6"><title>${title}</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f6fb;color:#28364d;font-family:system-ui,'Yu Gothic UI',Meiryo,sans-serif;line-height:1.9}main{max-width:980px;margin:40px auto;padding:0 24px}header{padding:32px 36px;background:#fff;border:1px solid #e2e7f0;border-radius:14px}h1{font-size:27px;margin:10px 0;overflow-wrap:anywhere}header small{color:#7c8ba5;letter-spacing:1px}header p{color:#7b879a;font-size:12px}nav{padding-top:10px}nav ol{padding-left:24px}a{color:#465ce5;text-underline-offset:4px}.step{background:white;border:1px solid #e2e7f0;border-radius:14px;padding:28px 36px;margin:24px 0;break-inside:avoid}h2{display:flex;align-items:center;gap:14px;font-size:21px;overflow-wrap:anywhere;line-height:1.7}h2 span{font-size:15px;color:#465ce5;background:#eef1ff;padding:5px 10px;border-radius:8px;flex-shrink:0}img{display:block;width:100%;height:auto;border:1px solid #e4e9f1;margin:22px 0}.description{white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px}footer{text-align:center;color:#8e9ab0;font-size:11px;padding:15px 0 35px}@media(max-width:600px){main{margin:20px auto;padding:0 12px}header,.step{padding:20px}h1{font-size:22px}h2{font-size:18px}}@media print{body{background:white}main{max-width:none;margin:0;padding:0}header,.step{border:0;border-radius:0;box-shadow:none}nav{display:none}.step{break-before:auto}.step.force-page{break-before:page}a{color:inherit;text-decoration:none}}</style></head><body><main><header><small>STEP NOTE / 操作手順書</small><h1>${title}</h1><p>${escape(doc.author)}${doc.author?' / ':''}${doc.steps.length}手順</p><nav aria-label="目次"><ol>${doc.steps.map((s,i)=>`<li><a href="#step-${i+1}">${escape(s.title||`手順 ${i+1}`)}</a></li>`).join('')}</ol></nav></header>${sections.join('')}<footer>StepNoteで作成</footer></main></body></html>`;
    return {blob:new Blob([text],{type:'text/html;charset=utf-8'}),name:safeName(doc.title)+'.html'};
  }
  async function markdown(doc,render,onProgress=()=>{}) {
    if(doc.pageLayout)return pageMarkdown(doc,onProgress);
    const zip=new JSZip(),base=safeName(doc.title);const lines=[`# ${md(doc.title||'操作手順書')}`,''];
    if(doc.author)lines.push(`作成者：${md(doc.author)}`,'');
    for(let i=0;i<doc.steps.length;i++){
      const step=doc.steps[i],name=`step-${String(i+1).padStart(3,'0')}.png`,image=await render(step);
      const blob=await new Promise(resolve=>image.toBlob(resolve,'image/png'));
      if(!blob)throw new Error('画像を書き出せませんでした。');
      zip.file('images/'+name,await blob.arrayBuffer());image.width=0;image.height=0;
      lines.push(`## ${i+1}. ${md(step.title||`手順 ${i+1}`)}`,'',`![手順 ${i+1}の画面](images/${name})`,'');
      for(const line of String(step.description||'').replace(/\r/g,'').split('\n')){
        const match=line.match(/^(\s*(?:[-*・]|\d+[.)])\s+)(.*)$/);
        lines.push(match?(match[1].replace('・','-')+md(match[2])):md(line));
      }
      lines.push('');onProgress((i+1)/doc.steps.length);await tick();
    }
    zip.file(base+'.md',lines.join('\n'));
    zip.file('README.txt','Markdownファイルとimagesフォルダーを同じ場所に展開してください。\n画像は注釈・塗りつぶしを反映した出力です。元画像やOCR全文は含みません。\n社内ナレッジに登録する場合は、画像も一緒に登録してください。\n');
    return {blob:await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:3}}),name:base+'_Markdown.zip'};
  }
  return {html,markdown};
})();
