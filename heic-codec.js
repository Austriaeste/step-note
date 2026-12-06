/* Adapted from heic-to 1.6.7 (LGPL-3.0). See licenses/heic-to-LGPL-3.txt. */
import buildLibheif from './vendor/libheif-csp.js';
let engine;
export async function ready(){
  if(!engine)engine=Promise.resolve().then(()=>buildLibheif()).then(lib=>{if(typeof lib?.HeifDecoder!=='function')throw Error('HEICデコーダを初期化できませんでした。');return lib;}).catch(e=>{engine=null;throw e;});return engine;
}
export async function decode(buffer,{quality=.92,progress=()=>{}}={}){
  const lib=await ready();let decoder,images,canvas;
  try{
    progress('decode');decoder=new lib.HeifDecoder();images=decoder.decode(new Uint8Array(buffer));if(!images?.length)throw Error('HEIC画像が見つかりません。破損や非対応形式の可能性があります。');
    const image=images.find(im=>typeof im.is_primary==='function'&&im.is_primary())||images[0],width=image.get_width(),height=image.get_height();if(!(width>0&&height>0)||width*height>50000000)throw Error('画像は5,000万画素までです。');
    const pixels=new ImageData(width,height);for(let i=3;i<pixels.data.length;i+=4)pixels.data[i]=255;
    let data=await new Promise((resolve,reject)=>image.display(pixels,result=>result?resolve(result):reject(Error('HEIC画像を展開できませんでした。'))));if(!(data instanceof ImageData))data=new ImageData(new Uint8ClampedArray(data.data),width,height);
    progress('encode');canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(width,height):Object.assign(document.createElement('canvas'),{width,height});const ctx=canvas.getContext('2d');if(!ctx)throw Error('画像を書き出す領域を作成できませんでした。');ctx.putImageData(data,0,0);ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
    const options={type:'image/jpeg',quality:Math.max(.5,Math.min(1,Number(quality)||.92))},blob=canvas.convertToBlob?await canvas.convertToBlob(options):await new Promise(resolve=>canvas.toBlob(resolve,options.type,options.quality));if(!blob||blob.type!=='image/jpeg')throw Error('JPEGを書き出せませんでした。');return{blob,width,height,frames:images.length};
  }finally{if(canvas)canvas.width=canvas.height=1;if(images)for(const image of images){try{image.free();}catch{}}if(decoder?.decoder){try{lib.heif_context_free(decoder.decoder);decoder.decoder=null;}catch{}}}
}
