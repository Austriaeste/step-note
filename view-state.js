'use strict';
window.StepNoteViewState={install(hooks){
  const board=document.getElementById('pageBoard'),zoom=document.getElementById('pageZoom');
  let projectId=null,state={pages:{},lastPage:null,lastIndex:0},ready=Promise.resolve(),timer=null,muted=0,epoch=0;
  function pageTop(paper){return paper.getBoundingClientRect().top-board.getBoundingClientRect().top+board.scrollTop;}
  function visible(){const r=board.getBoundingClientRect();return[...board.querySelectorAll('.paper')].map(n=>({n,size:Math.max(0,Math.min(r.bottom,n.getBoundingClientRect().bottom)-Math.max(r.top,n.getBoundingClientRect().top))})).sort((a,b)=>b.size-a.size)[0]?.n;}
  function flush(){clearTimeout(timer);timer=null;if(projectId)return StepDB.put('view:'+projectId,structuredClone(state)).catch(()=>{});return Promise.resolve();}
  function capture(){
    if(muted||!projectId)return;const paper=visible();if(!paper)return;const page=hooks.pages().find(p=>p.id===paper.dataset.page);if(!page)return;
    const selected=hooks.selected(),a=page.elements.find(e=>e.id===selected);
    state.lastPage=page.id;state.lastIndex=hooks.pages().indexOf(page);state.pages[page.id]={zoom:zoom.value,offset:(board.scrollTop-pageTop(paper))/Math.max(1,paper.getBoundingClientRect().height),left:board.scrollLeft,selected:a?.id||null,selectedIndex:a?page.elements.indexOf(a):-1,selectedType:a?.type||null,selectedLabel:a?hooks.describe(a):''};
    clearTimeout(timer);timer=setTimeout(flush,300);
  }
  function load(doc){
    flush();projectId=doc.projectId;state={pages:{},lastPage:null,lastIndex:0};const token=++epoch;
    ready=StepDB.get('view:'+projectId).then(saved=>{if(token!==epoch)return;if(saved&&saved.pages&&typeof saved.pages==='object')state=saved;}).catch(()=>{});return ready;
  }
  function view(id){return state.pages[id]||null;}
  function initial(){const pages=hooks.pages(),p=pages.find(p=>p.id===state.lastPage)||pages[Math.max(0,Math.min(pages.length-1,Number(state.lastIndex)||0))];if(p&&!view(p.id)&&view(state.lastPage)){const old=view(state.lastPage),a=p.elements[old.selectedIndex],selected=a?.type===old.selectedType&&hooks.describe(a)===old.selectedLabel?a.id:null;state.pages[p.id]={...old,selected};}return p?{page:p,view:view(p.id)}:null;}
  function anchor(){if(muted)return null;const paper=visible();return paper?{id:paper.dataset.page,offset:(board.scrollTop-pageTop(paper))/Math.max(1,paper.getBoundingClientRect().height),left:board.scrollLeft}:null;}
  function keep(saved){if(!saved||muted)return;const paper=[...board.querySelectorAll('.paper')].find(p=>p.dataset.page===saved.id);if(!paper)return;board.scrollTop=Math.max(0,pageTop(paper)+saved.offset*paper.getBoundingClientRect().height);board.scrollLeft=saved.left;}
  async function restore(id,{selection=true,fallback=true}={}){
    const token=epoch;let stored=null;muted++;try{await ready;if(token!==epoch)return;const paper=[...board.querySelectorAll('.paper')].find(p=>p.dataset.page===id),saved=view(id);stored=saved;if(!paper)return;
      if(saved&&['fit','width','1'].includes(saved.zoom)){zoom.value=saved.zoom;hooks.fit();}
      if(selection)hooks.select(saved?.selected||null,id);
      const top=pageTop(paper)+(saved&&Number.isFinite(saved.offset)?saved.offset*paper.getBoundingClientRect().height:0);board.scrollTop=fallback||saved?Math.max(0,top):board.scrollTop;board.scrollLeft=Number(saved?.left)||0;
    }finally{requestAnimationFrame(()=>{if(token===epoch){hooks.fit();const paper=[...board.querySelectorAll('.paper')].find(p=>p.dataset.page===id);if(paper&&(fallback||stored)){board.scrollTop=Math.max(0,pageTop(paper)+(Number(stored?.offset)||0)*paper.getBoundingClientRect().height);board.scrollLeft=Number(stored?.left)||0;}}muted=Math.max(0,muted-1);capture();flush();});}
  }
  board.addEventListener('scroll',capture,{passive:true});zoom.addEventListener('change',()=>{requestAnimationFrame(capture);});
  window.addEventListener('pagehide',()=>{capture();flush();});document.addEventListener('visibilitychange',()=>{if(document.hidden){capture();flush();}});
  return{load,capture,flush,restore,initial,view,anchor,keep,get ready(){return ready;},get suppressed(){return!!muted;}};
}};
