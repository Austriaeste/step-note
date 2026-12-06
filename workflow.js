'use strict';
window.StepNoteWorkflow = {
  install(hooks) {
    const $ = id => document.getElementById(id);
    const dialog = $('workDialog');
    let mode = null, busy = false, confirmSavedFiles = false;
    const hasWork = () => {
      const doc = hooks.document();
      return !!(doc.workMemo?.text?.length || doc.steps.length || doc.pageLayout?.pages?.length || doc.author.trim() || (doc.title.trim() && doc.title !== '新しい操作手順書'));
    };
    function update() {
      const blocked = busy || hooks.blocked();
      $('newProject').disabled = blocked;
      $('discardProject').disabled = blocked || !hasWork();
      $('finishProject').disabled=blocked||!(hooks.hasContent?hooks.hasContent():(hooks.document().steps.length||hooks.document().pageLayout?.pages?.length));
      $('workCancel').disabled = busy;
      $('workConfirm').disabled = busy;
      $('workSkip').disabled = busy;
      $('keepEditable').disabled = busy || confirmSavedFiles;
      $('finishFormat').disabled = busy || confirmSavedFiles;
    }
    function showError(message) {
      $('workDialogError').textContent = message;
      $('workDialogError').hidden = false;
    }
    async function reset() {
      const messages = {
        new: '新しい手順書を作成しました。',
        discard: '現在の作業を破棄しました。',
        finish: '手順書の作成が完了しました。次の作業を始められます。'
      };
      await hooks.reset(messages[mode],{archive:mode==='finish'});
      dialog.close();
      $('importPageImage').focus();
      mode = null;
    }
    async function open(nextMode) {
      if (busy || hooks.blocked()) return;
      mode = nextMode; confirmSavedFiles = false;
      if (mode === 'new' && !hasWork()) {
        busy = true; update();
        try { await reset(); } catch (error) { hooks.notify(error.message, true); }
        finally { busy = false; update(); }
        return;
      }
      const doc = hooks.document();
      $('workSummaryTitle').textContent = doc.title || 'タイトルなし';
      $('workSummaryCount').textContent = `${doc.steps.length}画像${doc.pageLayout?.pages?.length?' ／ '+doc.pageLayout.pages.length+'ページ':''}${doc.workMemo?.text?.length?' ／ 作業メモあり':''}`;
      $('finishOptions').hidden = mode !== 'finish';
      $('finishFormatOptions').hidden = mode !== 'finish';
      $('finishFormat').value='pdf';
      $('keepEditable').checked = false;
      $('workSkip').hidden = mode !== 'new';
      $('workDialogError').hidden = true;
      $('workDialogFallback').hidden = true;
      $('workConfirm').className = mode === 'discard' ? 'danger-button' : 'primary';
      const content = {
        new: ['NEW DOCUMENT', '新しい手順書を作成', '現在の作業を保存してから、新しい手順書に切り替えます。保存しない場合は「保存せず新規作成」を選んでください。', '作業を保存して新規作成'],
        discard: ['DISCARD WORK', '現在の作業を破棄しますか？', '現在の作業中のデータを削除し、空の状態に戻します。「保存済み」の資料は残ります。この操作は取り消せません。ダウンロード済みのPDFや作業ファイルは残ります。', '破棄する'],
        finish: ['FINISH DOCUMENT', '手順書を保存して、完了する', '選んだ形式での保存が完了してから、編集データを「保存済み」に残して、作業画面を空にします。保存をキャンセルした場合は作業を保持します。', 'PDFを保存して完了']
      }[mode];
      $('workDialogEyebrow').textContent = content[0];
      $('workDialogTitle').textContent = content[1];
      $('workDialogMessage').textContent = content[2];
      $('workConfirm').textContent = content[3];
      update(); dialog.showModal(); $('workCancel').focus();
    }
    async function confirm(skipSaving = false) {
      if (busy || !mode) return;
      busy = true; update(); $('workDialogError').hidden = true;
      const label = $('workConfirm').textContent;
      try {
        if (mode === 'discard' || skipSaving || confirmSavedFiles) {
          await reset(); return;
        }
        $('workConfirm').textContent = '保存を確認しています…';
        let verified = true;
        if (mode === 'finish') {
          const result = hooks.output ? await hooks.output($('finishFormat').value) : await hooks.pdf();
          if (!result.ok) throw new Error(result.error);
          verified = result.verified;
          if ($('keepEditable').checked) {
            const backup = await hooks.project();
            if (!backup.ok) throw new Error(backup.error);
            verified = verified && backup.verified;
          }
        } else {
          const result = await hooks.project();
          if (!result.ok) throw new Error(result.error);
          verified = result.verified;
        }
        if (!verified) {
          confirmSavedFiles = true;
          $('workDialogFallback').textContent = '保存したファイルを確認してから、下のボタンで作業を片付けてください。';
          $('workDialogFallback').hidden = false;
          $('workConfirm').textContent = mode === 'finish' ? '保存を確認して完了' : '保存を確認して新規作成';
          return;
        }
        await reset();
      } catch (error) {
        showError(error.message || '処理を完了できませんでした。現在の作業は残っています。');
      } finally {
        if (!confirmSavedFiles) $('workConfirm').textContent = label;
        busy = false; update(); hooks.update();
      }
    }
    $('finishFormat').addEventListener('change',()=>{if(mode==='finish'&&!busy&&!confirmSavedFiles)$('workConfirm').textContent=({pdf:'PDF',html:'HTML',markdown:'Markdown'}[$('finishFormat').value]||'PDF')+'を保存して完了';});
    $('newProject').addEventListener('click', () => open('new'));
    $('discardProject').addEventListener('click', () => open('discard'));
    $('finishProject').addEventListener('click', () => open('finish'));
    $('workCancel').addEventListener('click', () => { if (!busy) dialog.close(); });
    $('workConfirm').addEventListener('click', () => confirm());
    $('workSkip').addEventListener('click', () => confirm(true));
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => { mode = null; confirmSavedFiles = false; hooks.update(); });
    return {update, isOpen: () => dialog.open || busy};
  }
};
