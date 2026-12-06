'use strict';
window.StepNoteTable=(()=>{
  const MAX_CELLS=6000,MAX_TEXT=4000;
  const colour=(v,f)=>/^#[a-f\d]{6}$/i.test(v)?v:f;
  function normalise(a={}){
    const rows=Number(a.rows??3),cols=Number(a.cols??3);
    if(!Number.isInteger(rows)||!Number.isInteger(cols)||rows<1||rows>30||cols<1||cols>12||rows*cols>240)throw Error('表は1〜30行・1〜12列、合計240セルまでです。');
    const cells=Array.from({length:rows},(_,r)=>Array.from({length:cols},(_,c)=>{
      const value=String(a.cells?.[r]?.[c]??'').replace(/\r\n?/g,'\n');if(value.length>MAX_TEXT)throw Error('1つのセルは4,000文字までです。');return value;
    }));
    return{rows,cols,cells,header:a.header!==false,fontSize:Math.max(6,Math.min(36,Number(a.fontSize)||11)),padding:Math.max(.5,Math.min(5,Number(a.padding)||1.5)),color:colour(a.color,'#34435b'),borderColor:colour(a.borderColor,'#8393ab'),headerFill:colour(a.headerFill,'#e8edff')};
  }
  function count(doc){return(doc.pageLayout?.pages||[]).reduce((n,p)=>n+p.elements.reduce((v,e)=>v+(e.type==='table'?e.rows*e.cols:0),0),0);}
  function metrics(el){
    const M=StepNotePageModel,width=el.w/el.cols,rows=el.cells.map((row,r)=>row.map(value=>M.measure({steps:[]},{text:value,w:Math.max(.2,width-2*el.padding),fontSize:el.fontSize,bold:el.header&&r===0})));
    const minimum=rows.map(row=>Math.max(...row.map(m=>m.height))+2*el.padding+.25),required=minimum.reduce((a,b)=>a+b,0),extra=Math.max(0,el.h-required)/el.rows;
    const narrow=width<el.padding*2+el.fontSize*M.PT/M.S-.01;
    return{width,rows,required,narrow,heights:minimum.map(v=>v+extra)};
  }
  function validate(el,page,index=''){
    const m=metrics(el),dim=StepNotePageModel.size(page);
    if(m.narrow||m.required>el.h+.35||el.cells.some(row=>row.some(v=>v.length>MAX_TEXT))||el.x<-.1||el.y<-.1||el.x+el.w>dim.w+.1||el.y+el.h>dim.h+.1)throw Error(`${index}ページの表が枠に収まりません。表の幅・高さ・文字サイズ、または位置を調整してください。`);
    return m;
  }
  function draw(ctx,el,s,factor,page,index){
    const M=StepNotePageModel,m=validate(el,page,index);ctx.save();ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.lineWidth=.25*s;ctx.strokeStyle=el.borderColor;let y=el.y;
    for(let r=0;r<el.rows;r++){for(let c=0;c<el.cols;c++){
      const x=el.x+c*m.width,h=m.heights[r],info=m.rows[r][c];ctx.fillStyle=el.header&&r===0?el.headerFill:'#fff';ctx.fillRect(x*s,y*s,m.width*s,h*s);ctx.strokeRect(x*s,y*s,m.width*s,h*s);
      ctx.fillStyle=el.color;ctx.font=`${el.header&&r===0?'600':'400'} ${el.fontSize*M.PT*factor}px ${M.FONT}`;ctx.fontKerning='none';
      info.lines.forEach((line,n)=>ctx.fillText(line,(x+el.padding)*s,(y+el.padding)*s+(n*info.line+info.baseline)*factor));
    }y+=m.heights[r];}ctx.restore();
  }
  function html(el,escape){
    const m=metrics(el);return `<table aria-label="${el.rows}行${el.cols}列の表" style="border-collapse:collapse;table-layout:fixed;width:100%;height:100%;font-size:${el.fontSize}pt;color:${escape(el.color)};line-height:1.5">${el.cells.map((row,r)=>`<tr style="height:${m.heights[r]}mm">${row.map(value=>`<${el.header&&r===0?'th':'td'} style="width:${100/el.cols}%;border:.25mm solid ${escape(el.borderColor)};padding:${el.padding}mm;text-align:left;vertical-align:top;font-weight:${el.header&&r===0?600:400};background:${el.header&&r===0?escape(el.headerFill):'#fff'};white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all">${escape(value)}</${el.header&&r===0?'th':'td'}>`).join('')}</tr>`).join('')}</table>`;
  }
  function markdown(el,escape){
    const row=values=>'| '+values.map(v=>escape(v).replace(/\r?\n/g,'<br>')).join(' | ')+' |',divider='| '+Array(el.cols).fill('---').join(' | ')+' |';
    return el.header?[row(el.cells[0]),divider,...el.cells.slice(1).map(row)]:[row(Array(el.cols).fill('')),divider,...el.cells.map(row)];
  }
  return{MAX_CELLS,MAX_TEXT,normalise,count,metrics,validate,draw,html,markdown};
})();
