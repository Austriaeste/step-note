'use strict';
window.StepNoteIntakeDiagram=(()=>{
  let ready,queue=Promise.resolve();
  function load(){return ready ||= new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('vendor/mermaid.bundle.js',location.href).href;script.onload=()=>resolve(window.StepNoteMermaid);script.onerror=()=>{ready=null;reject(Error('同梱の図の描画エンジンを読み込めません。拡張を再読み込みしてください。'));};document.head.append(script);});}
  async function render(source){
    if(typeof source!=='string'||source.length>20000)throw Error('Mermaidの図は20,000文字までです。');
    if(/%%\s*\{|^\s*---|\bclick\s+|\b(?:img|image|icon|href)\s*[:=]|\burl\s*\(|@import/i.test(source))throw Error('図の設定変更・外部画像・クリック動作を含むMermaidは取り込めません。図の定義部分を貼り付けてください。');
    const run=async()=>{
      const mermaid=await load();await document.fonts.load('14px "StepNote JP"');
      mermaid.initialize({startOnLoad:false,securityLevel:'strict',htmlLabels:false,suppressErrorRendering:true,maxTextSize:20000,maxEdges:500,fontFamily:'StepNote JP, sans-serif',theme:'default',flowchart:{htmlLabels:false,useMaxWidth:false},sequence:{useMaxWidth:false},sankey:{useMaxWidth:false}});
      const host=document.createElement('div');host.className='intake-diagram-host';host.setAttribute('aria-hidden','true');document.body.append(host);
      try{
        const {svg}=await mermaid.render('intake'+crypto.randomUUID().replace(/-/g,''),source,host),xml=new DOMParser().parseFromString(svg,'image/svg+xml'),root=xml.documentElement;
        if(root.localName!=='svg'||xml.querySelector('parsererror'))throw Error('図のSVGを読み取れません。');
        if(root.querySelector('foreignObject'))throw Error('この図は画像化できないラベル形式です。通常の文字ラベルにしてください。');root.querySelectorAll('script,iframe,image,a').forEach(n=>n.remove());for(const node of [root,...root.querySelectorAll('*')])for(const a of [...node.attributes])if(/^on/i.test(a.name)||/href$/i.test(a.name))node.removeAttribute(a.name);
        const box=(root.getAttribute('viewBox')||'').split(/[ ,]+/).map(Number),w=box[2],h=box[3];if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w*h>30000000)throw Error('図が大きすぎます。図を分けてください。');
        root.setAttribute('width',String(w));root.setAttribute('height',String(h));root.removeAttribute('style');const data=new XMLSerializer().serializeToString(root),url='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(data))),image=new Image();image.src=url;await image.decode();
        const ratio=Math.min(2,3000/w,3000/h,Math.sqrt(8000000/(w*h))),canvas=document.createElement('canvas');canvas.width=Math.ceil(w*ratio);canvas.height=Math.ceil(h*ratio);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);const src=canvas.toDataURL('image/png');canvas.width=canvas.height=0;
        return{src,width:w,height:h,source};
      }catch(e){throw Error('Mermaidの図を描画できません。構文を確認してください。'+(e.message?' '+String(e.message).slice(0,220):''));}finally{host.remove();}
    };
    const result=queue.catch(()=>{}).then(run);queue=result.catch(()=>{});return result;
  }
  return{render};
})();
