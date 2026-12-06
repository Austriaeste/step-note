'use strict';
async function openEditor() {
  const {editorTabId} = await chrome.storage.local.get('editorTabId');
  if (Number.isInteger(editorTabId)) {
    try {
      const tab = await chrome.tabs.get(editorTabId);
      if (tab.url === chrome.runtime.getURL('editor.html')) {
        await chrome.tabs.update(editorTabId, {active: true});
        await chrome.windows.update(tab.windowId, {focused: true});
        await chrome.runtime.sendMessage({type:'stepnote-capture-ready'}).catch(() => {});
        return;
      }
    } catch (_) { /* A closed editor is opened again below. */ }
  }
  const tab = await chrome.tabs.create({url:chrome.runtime.getURL('editor.html')});
  await chrome.storage.local.set({editorTabId:tab.id});
}
document.getElementById('open').addEventListener('click', async () => { await openEditor(); window.close(); });
document.getElementById('capture').addEventListener('click', async () => {
  const button = document.getElementById('capture'); button.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
    if (!tab || tab.url?.startsWith(chrome.runtime.getURL(''))) throw new Error('撮影したいWebページで拡張を開いてください。');
    const image = await chrome.tabs.captureVisibleTab(tab.windowId, {format:'png'});
    await StepDB.addCapture({image, name:tab.title || 'スクリーンショット', created:Date.now()});
    await openEditor(); window.close();
  } catch (error) {
    document.getElementById('status').textContent = error.message || '撮影できませんでした。スクショを作業画面へ貼り付けてください。';
    button.disabled = false;
  }
});
