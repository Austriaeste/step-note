'use strict';
window.StepNoteWorkspace=(()=>{
  const key='stepnote.panels',state={pages:true,settings:false};
  try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved)for(const name of ['pages','settings'])if(typeof saved[name]==='boolean')state[name]=saved[name];}catch{}
  function apply(){
    for(const [name,id,button,label]of [['pages','sourceSidebar','togglePages','☷ ページ一覧'],['settings','settingsSidebar','toggleSettings','詳細']]){
      const show=state[name],panel=document.getElementById(id),toggle=document.getElementById(button);
      if(!show&&panel.contains(document.activeElement))document.activeElement.blur();
      document.body.classList.toggle(name+'-collapsed',!show);panel.inert=!show;panel.setAttribute('aria-hidden',String(!show));toggle.setAttribute('aria-expanded',String(show));toggle.classList.toggle('panel-open',show);toggle.textContent=label+(name==='settings'?(show?' ▾':' ▸'):'');toggle.title=label.replace('☷ ','')+(show?'を閉じる':'を開く');
    }
    try{localStorage.setItem(key,JSON.stringify(state));}catch{}
    window.dispatchEvent(new Event('resize'));
  }
  function setPanel(name,show){if(!(name in state))return;state[name]=!!show;apply();}
  document.getElementById('togglePages').addEventListener('click',()=>setPanel('pages',!state.pages));
  document.getElementById('toggleSettings').addEventListener('click',()=>setPanel('settings',!state.settings));
  document.addEventListener('click',e=>{const menu=document.getElementById('viewOptions');if(menu?.open&&!menu.contains(e.target))menu.open=false;});
  apply();return{setPanel,isOpen:name=>!!state[name]};
})();
