'use strict';
window.StepNoteHEIC=(()=>{
  let worker=null,starting=null,workerReady=false,queue=Promise.resolve(),pending=null,generation=0,next=0,codecPromise=null,lastMode=null;
  const isHeic=file=>/\.(heic|heif)$/i.test(file.name||'')||/^image\/(heic|heif)/i.test(file.type||'');
  const resource=path=>globalThis.chrome?.runtime?.getURL?chrome.runtime.getURL(path):new URL(path,location.href).href;
  function problem(message,code='HEIC_ENGINE'){const e=Error(message);e.code=code;return e;}
  function stop(error=problem('変換を中止しました。','CANCELLED')){worker?.terminate();worker=null;workerReady=false;const init=starting;starting=null;if(init){clearTimeout(init.timer);init.reject(error);}const p=pending;pending=null;if(p){clearTimeout(p.timer);p.reject(error);}}
  function cancel(){generation++;stop();}
  function start(){
    if(workerReady&&worker)return Promise.resolve();if(starting)return starting.promise;
    let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;}),init={promise,resolve,reject,timer:null};starting=init;
    try{const current=new Worker(resource('heic-worker.js'));worker=current;init.timer=setTimeout(()=>stop(problem('変換エンジンの起動に時間がかかっています。')),8000);
      current.onmessage=event=>{if(worker!==current)return;const data=event.data;if(data.kind==='ready'){workerReady=true;if(starting===init){clearTimeout(init.timer);starting=null;resolve();}return;}if(data.kind==='startup-error'){stop(problem(data.error||'変換エンジンを準備できませんでした。'));return;}const p=pending;if(!p||data.id!==p.id)return;if(data.stage){p.progress(data.stage);return;}pending=null;clearTimeout(p.timer);if(data.error)p.reject(problem(data.error,'HEIC_DATA'));else p.resolve({...data,mode:'worker'});};
      current.onerror=event=>{if(worker!==current)return;event.preventDefault();stop(problem(event.message||'変換エンジンを起動できませんでした。'));};
      current.onmessageerror=()=>stop(problem('変換エンジンの応答を読み取れませんでした。'));
    }catch(e){stop(problem(e.message||'変換エンジンを起動できませんでした。'));}return promise;
  }
  function convert(file,{quality=.92,progress=()=>{}}={}){
    const gen=generation,check=()=>{if(gen!==generation)throw problem('変換を中止しました。','CANCELLED');};
    const task=queue.catch(()=>{}).then(async()=>{check();if(file.size>25*1024*1024)throw Error('HEICは1枚25MBまでです。');if(!isHeic(file))throw Error('HEIC / HEIFファイルを選んでください。');
      try{await start();check();const buffer=await file.arrayBuffer();check();const result=await new Promise((resolve,reject)=>{const id=++next,timer=setTimeout(()=>{generation++;stop(problem('変換に時間がかかっています。画像を小さくしてお試しください。','TIMEOUT'));},120000);pending={id,resolve,reject,timer,progress};try{worker.postMessage({id,buffer,quality},[buffer]);}catch(e){stop(problem(e.message));}});check();lastMode='worker';return result;}
      catch(error){check();if(error.code!=='HEIC_ENGINE')throw error;progress('compat');try{if(!codecPromise)codecPromise=import('./heic-codec.js').catch(e=>{codecPromise=null;throw e;});const codec=await codecPromise;check();const buffer=await file.arrayBuffer();check();const result=await codec.decode(buffer,{quality,progress:stage=>{check();progress(stage);}});check();lastMode='compat';return{...result,mode:'compat'};}catch(e){check();if(e.code==='CANCELLED')throw e;throw Error('互換モードで変換できませんでした。'+(e.message||'ZIPをすべて展開し、vendorフォルダーを含めて更新してください。'));}}
    });queue=task;return task;
  }
  return{isHeic,convert,cancel,get lastMode(){return lastMode;}};
})();
window.StepNoteHEICUI={install(hooks){
  const $=id=>document.getElementById(id),dialog=$('heicDialog');let files=[],results=[],busy=false,token=0;
  function controls(){$('heicFiles').disabled=busy;$('heicQuality').disabled=busy;$('heicClose').disabled=busy;$('heicStop').hidden=!busy;$('heicSaveAll').disabled=busy||!results.length;$('heicAddAll').disabled=busy||!results.length;$('heicClear').disabled=busy||!files.length;}
  function message(value,error=false){$('heicStatus').textContent=value;$('heicStatus').classList.toggle('error',error);}
  function clean(name){return String(name||'image').replace(/\.(heic|heif)$/i,'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,100)||'image';}
  function reset(){for(const item of results)URL.revokeObjectURL(item.url);files=[];results=[];$('heicFiles').value='';$('heicResults').replaceChildren();controls();}
  function close(){if(busy)return;token++;StepNoteHEIC.cancel();reset();dialog.close();hooks.controls();}
  $('showHeic').addEventListener('click',()=>{if(hooks.blocked())return;message('HEICをJPEGへ変換し、保存するか、そのまま資料に追加できます。');dialog.showModal();controls();});$('heicClose').addEventListener('click',close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});$('heicClear').addEventListener('click',()=>{reset();message('変換結果をクリアしました。');});
  function card(result){const row=document.createElement('article');row.className='heic-result';const img=document.createElement('img');img.src=result.url;img.alt='変換した画像';const body=document.createElement('div'),name=document.createElement('b'),info=document.createElement('p');name.textContent=result.name;info.textContent=`${result.width} × ${result.height} ／ ${(result.blob.size/1024/1024).toFixed(2)} MB`;const buttons=document.createElement('div');for(const[label,fn]of[['JPEGを保存',()=>hooks.download(result.blob,result.name)],['資料に追加',()=>hooks.add([result])]]){const b=document.createElement('button');b.className='secondary';b.textContent=label;b.addEventListener('click',async()=>{b.disabled=true;try{await fn();message(label==='JPEGを保存'?'JPEGの保存を開始しました。':'資料の素材に追加しました。');}catch(e){message(e.message,true);}finally{b.disabled=false;}});buttons.append(b);}body.append(name,info,buttons);row.append(img,body);$('heicResults').append(row);}
  async function load(list){if(busy)return;const accepted=[...list].filter(StepNoteHEIC.isHeic);if(!accepted.length){message('HEIC / HEIFファイルを選んでください。',true);return;}if(accepted.length+files.length>30){message('一度に30ファイルまでです。',true);return;}files.push(...accepted);busy=true;const epoch=++token;controls();let errors=0;
    for(const [i,file]of accepted.entries()){if(epoch!==token)break;message(`${i+1} / ${accepted.length}：${file.name} を変換しています…`);try{const decoded=await StepNoteHEIC.convert(file,{quality:Number($('heicQuality').value),progress:stage=>message(`${i+1} / ${accepted.length}：${stage==='compat'?'互換モードで準備中':stage==='decode'?'画像を読み取り中':'JPEGを生成中'}…`)});if(epoch!==token)break;let base=clean(file.name),name=base+'.jpg',n=2;while(results.some(r=>r.name===name))name=base+'_'+(n++)+'.jpg';const r={...decoded,name,url:URL.createObjectURL(decoded.blob)};results.push(r);card(r);}catch(e){if(epoch!==token)break;errors++;const error=document.createElement('p');error.className='heic-error';error.textContent=file.name+'：'+e.message;$('heicResults').append(error);}}
    if(epoch!==token)return;busy=false;controls();if(epoch===token)message(`${results.length}件のJPEGを作成しました。${errors?' 変換できなかった画像：'+errors+'件':''}`,!!errors);$('heicFiles').value='';
  }
  $('heicFiles').addEventListener('change',()=>load($('heicFiles').files));$('heicDrop').addEventListener('dragover',e=>{e.preventDefault();});$('heicDrop').addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();load(e.dataTransfer.files);});$('heicStop').addEventListener('click',()=>{token++;StepNoteHEIC.cancel();busy=false;$('heicFiles').value='';controls();message('中止しました。変換済みのJPEGは保存できます。');});
  $('heicSaveAll').addEventListener('click',async()=>{if(!results.length||busy)return;busy=true;controls();try{if(results.length===1)await hooks.download(results[0].blob,results[0].name);else{const zip=new JSZip();for(const r of results)zip.file(r.name,r.blob);await hooks.download(await zip.generateAsync({type:'blob',compression:'STORE'}),'StepNote_JPEG.zip');}message('JPEGの保存を開始しました。');}catch(e){message(e.message,true);}finally{busy=false;controls();}});
  $('heicAddAll').addEventListener('click',async()=>{if(!results.length||busy)return;busy=true;controls();try{await hooks.add(results);message('変換した画像を資料の素材に追加しました。');}catch(e){message(e.message,true);}finally{busy=false;controls();}});
  return{isOpen:()=>dialog.open,get busy(){return busy;}};
}};
