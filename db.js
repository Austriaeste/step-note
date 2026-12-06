'use strict';
window.StepDB=(()=>{
  let ready;
  function open(){if(!ready)ready=new Promise((resolve,reject)=>{const request=indexedDB.open('stepnote-local',1);request.onupgradeneeded=()=>{request.result.createObjectStore('projects');request.result.createObjectStore('captures',{keyPath:'id',autoIncrement:true});};request.onsuccess=()=>resolve(request.result);request.onerror=()=>{ready=null;reject(request.error);};});return ready;}
  async function run(store,mode,fn){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction(store,mode),result=fn(tx.objectStore(store));tx.oncomplete=()=>resolve(result?.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('保存が中断されました'));});}
  function archiveRecord(doc,status='saved'){const copy=structuredClone(doc),id=copy.projectId||crypto.randomUUID();copy.projectId=id;return{kind:'stepnote-project',id,title:copy.title||'タイトルなし',status,createdAt:copy.projectCreatedAt||Date.now(),updatedAt:Date.now(),document:copy};}
  return{
    get:key=>run('projects','readonly',s=>s.get(key)),put:(key,value)=>run('projects','readwrite',s=>s.put(value,key)),
    async saveProject(doc,status='saved'){const record=archiveRecord(doc,status);await run('projects','readwrite',s=>s.put(record,'document:'+record.id));return record;},
    async listProjects(){const values=await run('projects','readonly',s=>s.getAll());return values.filter(r=>r?.kind==='stepnote-project'&&r.document?.format==='stepnote/v1').sort((a,b)=>b.updatedAt-a.updatedAt);},
    getProject:id=>run('projects','readonly',s=>s.get('document:'+id)),deleteProject:id=>run('projects','readwrite',s=>s.delete('document:'+id)),
    async replaceCurrent(value,{archive=null}={}){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction(['projects','captures'],'readwrite'),store=tx.objectStore('projects');if(archive){const r=archiveRecord(archive,'complete');store.put(r,'document:'+r.id);}store.put(value,'current');tx.objectStore('captures').clear();tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('作業の切り替えが中断されました'));});},
    addCapture:value=>run('captures','readwrite',s=>s.add(value)),
    async takeCaptures(){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('captures','readwrite'),store=tx.objectStore('captures'),request=store.getAll();let records;request.onsuccess=()=>{records=request.result;store.clear();};tx.oncomplete=()=>resolve(records||[]);tx.onerror=()=>reject(tx.error);});}
  };
})();
