'use strict';
window.StepNoteProjects={install(hooks){
  const $=id=>document.getElementById(id),dialog=$('projectGallery');let records=[],busy=false,seq=0;
  function status(message,error=false){$('galleryStatus').textContent=message;$('galleryStatus').classList.toggle('error',error);}
  function controls(){$('gallerySaveCurrent').disabled=busy||!hooks.hasWork();$('galleryClose').disabled=busy;}
  async function refresh(){const token=++seq;records=await StepDB.listProjects();if(token!==seq)return;draw();controls();}
  function draw(){const list=$('projectGrid');list.replaceChildren();const q=$('gallerySearch').value.trim().toLowerCase(),items=records.filter(r=>r.title.toLowerCase().includes(q));$('galleryCount').textContent=`${records.length}件`;
    if(!items.length){const p=document.createElement('p');p.className='project-empty';p.textContent=records.length?'一致する資料がありません。':'保存した資料はまだありません。「現在の資料を保存」か「完了する」でここに残ります。';list.append(p);return;}
    for(const record of items){const card=document.createElement('article');card.className='project-card';card.dataset.project=record.id;const image=record.document.steps[0]?.image;if(image){const im=document.createElement('img');im.src=image;im.alt='';card.append(im);}else{const placeholder=document.createElement('div');placeholder.className='project-thumb-empty';placeholder.textContent='▤';card.append(placeholder);}
      const body=document.createElement('div');body.className='project-card-body';const title=document.createElement('h3');title.textContent=record.title;const meta=document.createElement('p');meta.textContent=`${record.document.pageLayout?.pages?.length??'自動'}ページ ／ ${record.document.steps.length}素材${record.document.workMemo?.text?.length?' ／ メモあり':''}`;const date=document.createElement('small');date.textContent=(record.status==='complete'?'完成済み':'保存済み')+' ・ '+new Date(record.updatedAt).toLocaleString('ja-JP');
      const buttons=document.createElement('div');buttons.className='project-card-actions';for(const[label,action]of[['開く','open'],['複製','duplicate'],['作業ファイル','download'],['削除','delete']]){const b=document.createElement('button');b.textContent=label;b.className=action==='delete'?'danger-text':'secondary';b.addEventListener('click',()=>act(record,action));buttons.append(b);}body.append(title,meta,date,buttons);card.append(body);list.append(card);
    }
  }
  async function act(record,action){if(busy)return;if(action==='delete'&&!confirm(`「${record.title}」を保存済み一覧から削除しますか？現在開いている作業には影響しません。`))return;busy=true;controls();try{
    if(action==='delete'){await StepDB.deleteProject(record.id);await refresh();status('保存済みの資料を削除しました。');}
    else if(action==='download'){await hooks.download(record.document);status('作業ファイルを保存しました。');}
    else{await hooks.open(record.document,action==='duplicate');busy=false;dialog.close();hooks.controls();hooks.notify(action==='duplicate'?'資料を複製して開きました。':'保存した資料を開きました。');}
  }catch(e){status(e.message||'資料を開けませんでした。',true);}finally{busy=false;controls();}}
  $('showProjects').addEventListener('click',async()=>{if(hooks.blocked())return;status('');$('gallerySearch').value='';dialog.showModal();controls();try{await refresh();}catch(e){status(e.message,true);}});
  $('galleryClose').addEventListener('click',()=>{if(!busy){dialog.close();hooks.controls();}});dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{seq++;hooks.controls();});$('gallerySearch').addEventListener('input',draw);
  $('gallerySaveCurrent').addEventListener('click',async()=>{if(busy)return;busy=true;controls();try{await hooks.save();await refresh();status('現在の資料を保存しました。後から開いて再編集できます。');}catch(e){status(e.message,true);}finally{busy=false;controls();}});
  return{isOpen:()=>dialog.open,get busy(){return busy;}};
}};
