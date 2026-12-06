'use strict';
window.StepNoteSeal=(()=>{
  const SIZE=768,cache=new Map(),coverage=new Map();let serifReady;
  function normalise(input={}){
    const name=String(input.name||'').normalize('NFC').replace(/\s/g,'');if(!name||Array.from(name).length>6||/[\x00-\x1f\x7f-\x9f]/.test(name))throw Error('名字は1〜6文字で入力してください。');
    const number=(key,value,min,max)=>Number.isFinite(Number(input[key]))?Math.max(min,Math.min(max,Number(input[key]))):value;
    return{name,font:input.font==='sans'?'sans':'serif',layout:['vertical','horizontal','split'].includes(input.layout)?input.layout:'auto',color:/^#[a-f\d]{6}$/i.test(input.color)?input.color:'#c83e47',density:number('density',.9,.35,1),wear:number('wear',.2,0,.65),angle:number('angle',-2,-15,15),seed:Number.isInteger(input.seed)?input.seed>>>0:218761};
  }
  async function ready(config){
    if(config.font==='serif'){if(!serifReady)serifReady=(async()=>{const f=new FontFace('StepNote Seal Serif',`url("${new URL('vendor/fonts/StepNoteSealSerif-Bold.woff2',location.href).href}")`,{weight:'700'});await f.load();document.fonts.add(f);})().catch(e=>{serifReady=null;throw Error('印鑑用の書体を読み込めませんでした。拡張機能を再読み込みしてください。');});await serifReady;}else await document.fonts.load('600 24px "StepNote JP"');
    if(!coverage.has(config.font)){const path=config.font==='serif'?'StepNoteSealSerif-coverage.json':'StepNoteJP-coverage.json';coverage.set(config.font,fetch(new URL('vendor/fonts/'+path,location.href)).then(r=>{if(!r.ok)throw Error('書体の文字情報を読み込めませんでした。');return r.json();}));}
    const ranges=await coverage.get(config.font),missing=Array.from(config.name).filter(c=>!ranges.some(([a,b])=>c.codePointAt(0)>=a&&c.codePointAt(0)<=b));if(missing.length)throw Error(`この書体では「${missing.join('')}」を表示できません。別の書体や表記を選んでください。`);
  }
  function random(seed){let value=seed>>>0;return()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};}
  function glyph(char,config){const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');ctx.font=`${config.font==='serif'?700:600} 220px "${config.font==='serif'?'StepNote Seal Serif':'StepNote JP'}"`;ctx.textAlign='center';ctx.textBaseline='alphabetic';ctx.fillStyle=config.color;ctx.strokeStyle=config.color;ctx.lineWidth=config.font==='serif'?1:2.3;ctx.lineJoin='round';const m=ctx.measureText('漢'),ascent=m.fontBoundingBoxAscent||230,descent=m.fontBoundingBoxDescent||36,y=(256-ascent-descent)/2+ascent;ctx.fillText(char,128,y);ctx.strokeText(char,128,y);return c;}
  async function render(input){
    const config=normalise(input);await ready(config);const c=document.createElement('canvas');c.width=c.height=SIZE;const ctx=c.getContext('2d'),rnd=random(config.seed),radius=SIZE*.442,chars=Array.from(config.name),layout=config.layout==='auto'?(chars.length>=4?'split':'vertical'):config.layout;
    ctx.translate(SIZE/2,SIZE/2);ctx.rotate(config.angle*Math.PI/180);ctx.translate(-SIZE/2,-SIZE/2);ctx.strokeStyle=config.color;ctx.lineWidth=SIZE*.025;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();for(let i=0;i<=240;i++){const angle=i/240*Math.PI*2,r=radius+(Math.sin(i*.17+config.seed)*.7+Math.sin(i*.61)*.35)*SIZE*.003,x=SIZE/2+Math.cos(angle)*r,y=SIZE/2+Math.sin(angle)*r;if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.closePath();ctx.stroke();
    ctx.save();ctx.beginPath();ctx.arc(SIZE/2,SIZE/2,radius-SIZE*.027,0,Math.PI*2);ctx.clip();
    function letter(char,x,y,w,h){const g=glyph(char,config);ctx.drawImage(g,x-w/2,y-h/2,w,h);g.width=g.height=0;}
    if(chars.length===1)letter(chars[0],SIZE/2,SIZE/2,SIZE*.72,SIZE*.72);
    else if(layout==='horizontal'){const width=SIZE*.76/Math.max(2,chars.length),start=SIZE/2-(chars.length-1)*width/2;chars.forEach((ch,i)=>{const x=start+i*width,available=2*Math.sqrt(Math.max(0,(radius-SIZE*.04)**2-(x-SIZE/2)**2));letter(ch,x,SIZE/2,width*1.04,Math.min(SIZE*.67,available*.94));});}
    else if(layout==='split'){const right=Math.ceil(chars.length/2),columns=[chars.slice(0,right),chars.slice(right)];columns.forEach((list,col)=>{const cell=SIZE*.76/list.length,x=SIZE/2+(col?-.19:.19)*SIZE;list.forEach((ch,row)=>letter(ch,x,SIZE/2+(row-(list.length-1)/2)*cell,SIZE*.38,cell*.98));});}
    else{const cell=SIZE*.77/chars.length;chars.forEach((ch,i)=>{const y=SIZE/2+(i-(chars.length-1)/2)*cell,available=2*Math.sqrt(Math.max(0,(radius-SIZE*.04)**2-(y-SIZE/2)**2));letter(ch,SIZE/2,y,Math.min(SIZE*.74,available*.98),cell*1.02);});}
    ctx.restore();ctx.setTransform(1,0,0,1,0,0);
    if(config.wear>0){ctx.globalCompositeOperation='destination-out';for(let i=0;i<Math.round(config.wear*2600);i++){const x=rnd()*SIZE,y=rnd()*SIZE,r=.7+rnd()*SIZE*.006;ctx.globalAlpha=.25+rnd()*.7;ctx.beginPath();ctx.ellipse(x,y,r,r*(.35+rnd()),rnd()*Math.PI,0,Math.PI*2);ctx.fill();}ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;}
    const pixels=ctx.getImageData(0,0,SIZE,SIZE),p=pixels.data;for(let i=3;i<p.length;i+=4)if(p[i])p[i]=Math.round(p[i]*config.density*(1-config.wear*.17*rnd()));ctx.putImageData(pixels,0,0);return c;
  }
  async function url(input){const config=normalise(input),key=JSON.stringify(config);if(!cache.has(key)){const promise=render(config).then(c=>{const src=c.toDataURL('image/png');c.width=c.height=0;return src;});cache.set(key,promise);promise.catch(()=>cache.delete(key));if(cache.size>32)cache.delete(cache.keys().next().value);}return cache.get(key);}
  async function image(input){const src=await url(input),im=new Image();await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(Error('印鑑を表示できませんでした。'));im.src=src;});return im;}
  return{normalise,render,url,image,SIZE};
})();
