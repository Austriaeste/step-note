'use strict';
window.StepNotePDF = (() => {
  const W=1240,H=1754,M=78,BOTTOM=H-112;
  const font='"Yu Gothic UI", "Noto Sans CJK JP", "Hiragino Sans", Meiryo, sans-serif';
  const settings={
    flow:{imageHeight:520,body:25,line:39,title:30,titleLine:42,gap:30},
    compact:{imageHeight:300,body:24,line:36,title:28,titleLine:39,gap:26},
    single:{imageHeight:880,body:27,line:43,title:36,titleLine:48,gap:32}
  };
  function wrap(ctx,text,width){
    const output=[];
    for(const paragraph of String(text||'').replace(/\r/g,'').split('\n')){
      if(!paragraph){output.push('');continue;}let line='';
      for(const char of Array.from(paragraph)){
        if(line&&ctx.measureText(line+char).width>width){output.push(line);line=char;}else line+=char;
      }
      if(line)output.push(line);
    }
    return output;
  }
  function rounded(ctx,x,y,w,h,radius,fill){ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,radius);ctx.fill();}
  function newPage(doc){
    const canvas=StepNoteText.capture(document.createElement('canvas'));canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.textBaseline='top';
    rounded(ctx,M,43,18,18,5,'#465ce5');ctx.fillStyle='#8491a8';ctx.font=`600 16px ${font}`;ctx.fillText('StepNote / 操作手順書',M+29,43);
    ctx.fillStyle='#26364c';ctx.font=`600 29px ${font}`;
    let y=85;
    for(const line of wrap(ctx,doc.title||'操作手順書',W-M*2)){ctx.fillText(line,M,y);y+=42;}
    y+=13;ctx.strokeStyle='#e0e6f0';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(M,y);ctx.lineTo(W-M,y);ctx.stroke();
    canvas.stepNoteLayout={steps:[],blocks:[]};
    return {canvas,ctx,y:y+28,start:y+28,hasContent:false};
  }
  function headingLines(page,step,index,config,continuation=false){
    page.ctx.font=`600 ${config.title}px ${font}`;
    return wrap(page.ctx,(step.title||`手順 ${index+1}`)+(continuation?'（説明の続き）':''),W-M*2-80);
  }
  function heading(page,step,index,config,continuation=false){
    const {ctx}=page,lines=headingLines(page,step,index,config,continuation),y=page.y;
    rounded(ctx,M,y+1,58,38,9,'#edf0ff');ctx.fillStyle='#465ce5';ctx.font=`700 22px ${font}`;ctx.fillText(String(index+1).padStart(2,'0'),M+13,y+6);
    ctx.font=`600 ${config.title}px ${font}`;ctx.fillStyle='#26364c';
    lines.forEach((line,n)=>ctx.fillText(line,M+79,y+n*config.titleLine+2));
    const height=Math.max(43,lines.length*config.titleLine);
    page.canvas.stepNoteLayout.blocks.push({type:'heading',step:index+1,y,height,continuation});
    if(!page.canvas.stepNoteLayout.steps.includes(index+1))page.canvas.stepNoteLayout.steps.push(index+1);
    page.y+=height+13;page.hasContent=true;
  }
  async function pages(doc,onProgress=()=>{}){
    if(doc.pdfLayout==='free'&&doc.pageLayout)return StepNotePageModel.render(doc);
    if(!doc.steps.length)throw new Error('画像を追加してから書き出してください。');
    await document.fonts.ready;
    const mode=settings[doc.pdfLayout]?doc.pdfLayout:'flow',config=settings[mode],output=[];
    let page=newPage(doc);
    function next(){if(page.hasContent)output.push(page.canvas);page=newPage(doc);}
    for(let i=0;i<doc.steps.length;i++){
      const step=doc.steps[i],image=await StepNoteImage.render(step);
      const ratio=Math.min((W-M*2)/image.width,config.imageHeight/image.height);
      const width=image.width*ratio,height=image.height*ratio;
      page.ctx.font=`400 ${config.body}px ${font}`;
      const lines=step.description?wrap(page.ctx,step.description,W-M*2):[];
      let titleHeight=Math.max(43,headingLines(page,step,i,config).length*config.titleLine)+13;
      const textHeight=lines.length?26+lines.length*config.line:0;
      const blockHeight=titleHeight+height+(lines.length?18+textHeight:0)+config.gap;
      const fullSpace=BOTTOM-page.start;
      const firstText=lines.length?18+26+Math.min(2,lines.length)*config.line:0;
      const minimum=titleHeight+height+firstText;
      if(page.hasContent&&((mode==='single')||step.pageBreakBefore===true||(blockHeight<=fullSpace&&page.y+blockHeight>BOTTOM)||(page.y+minimum>BOTTOM)))next();
      heading(page,step,i,config);
      const x=(W-width)/2;
      page.ctx.drawImage(image,x,page.y,width,height);
      page.ctx.strokeStyle='#e0e6ef';page.ctx.lineWidth=1.25;page.ctx.strokeRect(x,page.y,width,height);
      page.canvas.stepNoteLayout.blocks.push({type:'image',step:i+1,x,y:page.y,width,height});
      page.y+=height;
      image.width=0;image.height=0;
      if(lines.length){
        page.y+=18;page.ctx.fillStyle='#8a97ad';page.ctx.font=`600 16px ${font}`;page.ctx.fillText('操作の説明',M,page.y);page.y+=26;
        for(const line of lines){
          if(page.y+config.line>BOTTOM){next();heading(page,step,i,config,true);}
          page.ctx.font=`400 ${config.body}px ${font}`;page.ctx.fillStyle='#34435b';page.ctx.fillText(line,M,page.y);
          page.canvas.stepNoteLayout.blocks.push({type:'text',step:i+1,y:page.y,height:config.line,text:line});page.y+=config.line;
        }
      }
      page.y+=config.gap;
      if(i<doc.steps.length-1&&page.y+1<BOTTOM){page.ctx.strokeStyle='#edf0f5';page.ctx.lineWidth=1;page.ctx.beginPath();page.ctx.moveTo(M,page.y-13);page.ctx.lineTo(W-M,page.y-13);page.ctx.stroke();}
      onProgress((i+1)/doc.steps.length);await new Promise(requestAnimationFrame);
    }
    if(page.hasContent)output.push(page.canvas);
    const date=new Date().toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo'});
    output.forEach((canvas,i)=>{
      const ctx=canvas.getContext('2d');ctx.textBaseline='top';ctx.strokeStyle='#e3e8f1';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(M,H-87);ctx.lineTo(W-M,H-87);ctx.stroke();
      ctx.fillStyle='#8995a9';ctx.font=`400 18px ${font}`;const author=String(doc.author||'').slice(0,80);
      ctx.fillText(wrap(ctx,`${author?author+' / ':''}${date}`,W-M*2-170)[0],M,H-60);
      const n=`${i+1} / ${output.length}`;ctx.fillText(n,W-M-ctx.measureText(n).width,H-60);
      canvas.setAttribute('role','img');canvas.setAttribute('aria-label',`PDF ${i+1}ページ、手順 ${canvas.stepNoteLayout.steps.join('・')}`);
    });
    return output;
  }
  async function bytes(doc,canvases){
    if(doc.pageLayout)return StepNoteDocuments.bytes(doc,canvases);
    const pdf=await PDFLib.PDFDocument.create();pdf.setTitle(doc.title||'操作手順書');pdf.setAuthor(doc.author||'');pdf.setCreator('StepNote 4.2');const textFont=canvases.some(c=>c.stepNoteText?.length)?await StepNoteText.embed(pdf):null;
    for(const canvas of canvases){const image=await pdf.embedJpg(canvas.toDataURL('image/jpeg',.96));const page=pdf.addPage([595.28,841.89]);page.drawImage(image,{x:0,y:0,width:595.28,height:841.89});if(textFont)await StepNoteText.layer(page,canvas,textFont);}
    return pdf.save();
  }
  return {pages,bytes};
})();
