(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  function createHivePanel(opts) {
    const listEl = opts.listEl;
    const countEl = opts.countEl;
    const feedbackEl = opts.feedbackEl;
    const essayEl = opts.essayEl;
    const confirmBtn = opts.confirmBtn;
    const onRemoveItem = opts.onRemoveItem;
    const onOrderChange = opts.onOrderChange;

    let items = []; // [{ uid, pairId, isCorrect, text }]
    let expectedTotal = 0;
    let wrongSet = new Set();
    let lockedSet = new Set();
    let solved = false;

    // Pointer-based drag state (works smoothly on both PC mouse and tablet touch)
    let draggingUid = null;
    let dragEl = null;
    let dragStartY = 0;
    let dragPointerId = null;

    function reset(total) {
      items = [];
      expectedTotal = total || 0;
      wrongSet.clear();
      lockedSet.clear();
      solved = false;
      hideFeedback();
      if (essayEl) {
        essayEl.classList.add('hidden');
        essayEl.innerHTML = '';
      }
      listEl.classList.remove('hidden');
      if (confirmBtn) confirmBtn.disabled = false;
      render();
    }

    function clearMarks() {
      wrongSet.clear();
      lockedSet.clear();
    }

    function addItem(node) {
      if (items.some(function (it) { return it.uid === node.uid; })) return;
      clearMarks();
      hideFeedback();
      items.push({
        uid: node.uid,
        pairId: node.pairId,
        isCorrect: node.isCorrect,
        text: node.text
      });
      render();
      // Scroll smoothly to bottom so newly collected card is visible
      listEl.scrollTop = listEl.scrollHeight;
    }

    function removeItem(uid, silentCallback) {
      const idx = items.findIndex(function (it) { return it.uid === uid; });
      if (idx === -1) return null;
      const removed = items.splice(idx, 1)[0];
      clearMarks();
      hideFeedback();
      render();
      if (!silentCallback && onRemoveItem) {
        onRemoveItem(removed);
      }
      return removed;
    }

    function moveItem(fromIdx, toIdx) {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= items.length || toIdx >= items.length) {
        return;
      }
      const moved = items.splice(fromIdx, 1)[0];
      items.splice(toIdx, 0, moved);
      clearMarks();
      hideFeedback();
      if (CB.Audio) CB.Audio.playDragTick();
      render();
      if (onOrderChange) onOrderChange(items);
    }

    function getItems() {
      return items.slice();
    }

    function showFeedback(result) {
      wrongSet = new Set(result.wrongUids || []);
      lockedSet = new Set(result.lockedUids || []);
      render();

      if (!feedbackEl) return;
      feedbackEl.className = 'hive-feedback show is-' + result.status;
      feedbackEl.innerHTML =
        '<div class="feedback-title">' + escapeHtml(result.title) + '</div>' +
        '<div class="feedback-msg">' + escapeHtml(result.message) + '</div>';

      if (result.perfect) {
        solved = true;
        renderVictoryEssay();
      }
    }

    function hideFeedback() {
      if (!feedbackEl) return;
      feedbackEl.className = 'hive-feedback';
      feedbackEl.innerHTML = '';
    }

    function renderVictoryEssay() {
      if (!essayEl) return;
      listEl.classList.add('hidden');
      essayEl.classList.remove('hidden');
      const fullText = items.map(function (it) { return it.text; }).join('');
      essayEl.innerHTML =
        '<div class="victory-badge">🍯 酿蜜成功 · 满分作文 🐝</div>' +
        '<div class="victory-essay-body">' + escapeHtml(fullText) + '</div>';
      if (confirmBtn) confirmBtn.disabled = true;
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function attachPointerDrag(cardEl, uid) {
      const handle = cardEl.querySelector('.hive-card-drag');
      if (!handle) return;

      handle.addEventListener('pointerdown', function (e) {
        if (solved) return;
        e.preventDefault();
        draggingUid = uid;
        dragEl = cardEl;
        dragStartY = e.clientY;
        dragPointerId = e.pointerId;
        cardEl.classList.add('is-dragging');
        try { handle.setPointerCapture(e.pointerId); } catch (_) {}
      });

      handle.addEventListener('pointermove', function (e) {
        if (draggingUid !== uid || e.pointerId !== dragPointerId) return;
        const dy = e.clientY - dragStartY;
        if (dragEl) {
          dragEl.style.transform = 'translateY(' + dy.toFixed(1) + 'px) scale(1.02)';
        }

        // Check swap with sibling cards
        const currentIdx = items.findIndex(function (it) { return it.uid === uid; });
        if (currentIdx === -1) return;

        const cards = Array.prototype.slice.call(listEl.querySelectorAll('.hive-card'));
        for (let i = 0; i < cards.length; i++) {
          if (i === currentIdx) continue;
          const rect = cards[i].getBoundingClientRect();
          const midY = rect.top + rect.height / 2;
          if ((i < currentIdx && e.clientY < midY) || (i > currentIdx && e.clientY > midY)) {
            dragStartY = e.clientY;
            moveItem(currentIdx, i);
            // Re-acquire newly rendered card element
            dragEl = listEl.querySelector('.hive-card[data-uid="' + uid + '"]');
            if (dragEl) dragEl.classList.add('is-dragging');
            break;
          }
        }
      });

      const endDrag = function (e) {
        if (draggingUid !== uid || e.pointerId !== dragPointerId) return;
        draggingUid = null;
        dragPointerId = null;
        if (dragEl) {
          dragEl.classList.remove('is-dragging');
          dragEl.style.transform = '';
          dragEl = null;
        }
      };

      handle.addEventListener('pointerup', endDrag);
      handle.addEventListener('pointercancel', endDrag);
    }

    function render() {
      if (countEl) {
        countEl.textContent = '已选 ' + items.length + ' / ' + expectedTotal + ' 句';
      }

      listEl.innerHTML = '';
      if (items.length === 0) {
        listEl.innerHTML =
          '<div class="hive-empty">' +
          '<div class="hive-empty-icon">🍯</div>' +
          '<p>飞到地图上的句子旁边，点左侧<strong>蓝花</strong>采蜜，句子就会飞到这里来哦！</p>' +
          '</div>';
        return;
      }

      items.forEach(function (item, idx) {
        const card = document.createElement('div');
        card.className = 'hive-card';
        card.dataset.uid = item.uid;
        if (wrongSet.has(item.uid)) card.classList.add('is-wrong');
        if (lockedSet.has(item.uid)) card.classList.add('is-locked');

        const dragZone = document.createElement('div');
        dragZone.className = 'hive-card-drag';
        dragZone.title = '按住上下拖拽排序';

        const num = document.createElement('span');
        num.className = 'hive-card-num';
        num.textContent = String(idx + 1);

        const txt = document.createElement('span');
        txt.className = 'hive-card-text';
        txt.textContent = item.text;

        dragZone.appendChild(num);
        dragZone.appendChild(txt);

        const actions = document.createElement('div');
        actions.className = 'hive-card-actions';

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'hive-mini-btn';
        upBtn.textContent = '↑';
        upBtn.title = '上移一句';
        upBtn.disabled = idx === 0 || solved;
        upBtn.addEventListener('click', function () { moveItem(idx, idx - 1); });

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'hive-mini-btn';
        downBtn.textContent = '↓';
        downBtn.title = '下移一句';
        downBtn.disabled = idx === items.length - 1 || solved;
        downBtn.addEventListener('click', function () { moveItem(idx, idx + 1); });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'hive-mini-btn hive-remove-btn';
        delBtn.textContent = '×';
        delBtn.title = '退回地图';
        delBtn.disabled = solved;
        delBtn.addEventListener('click', function () { removeItem(item.uid); });

        actions.appendChild(upBtn);
        actions.appendChild(downBtn);
        actions.appendChild(delBtn);

        card.appendChild(dragZone);
        card.appendChild(actions);
        listEl.appendChild(card);

        attachPointerDrag(card, item.uid);
      });
    }

    return {
      reset: reset,
      addItem: addItem,
      removeItem: removeItem,
      getItems: getItems,
      showFeedback: showFeedback,
      hideFeedback: hideFeedback
    };
  }

  CB.HivePanel = {
    createHivePanel: createHivePanel
  };
})(window);
