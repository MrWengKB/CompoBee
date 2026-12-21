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

    // Smooth GPU-composited pointer drag state (no innerHTML rebuild during drag!)
    let drag = null; // { uid, fromIdx, currentIdx, pointerId, startY, cardEl, placeholderEl, origLeft, origTop, origWidth, origHeight }

    function reset(total) {
      cancelActiveDrag();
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
      const canSpeak = !!(CB.Audio && CB.Audio.canSpeak());
      essayEl.innerHTML =
        '<div class="victory-head">' +
          '<div class="victory-badge">🍯 酿蜜成功 · 满分作文 🐝</div>' +
          (canSpeak ? '<button type="button" class="victory-speak-btn" id="btn-speak-essay">🔊 朗读全文</button>' : '') +
        '</div>' +
        '<div class="victory-essay-body">' + escapeHtml(fullText) + '</div>';
      if (canSpeak) {
        const speakAllBtn = essayEl.querySelector('#btn-speak-essay');
        if (speakAllBtn) {
          speakAllBtn.addEventListener('click', function () {
            if (speakAllBtn.classList.contains('is-speaking')) {
              CB.Audio.stopSpeak();
              return;
            }
            speakAllBtn.classList.add('is-speaking');
            speakAllBtn.textContent = '⏹️ 停止朗读';
            CB.Audio.speak(fullText, function () {
              speakAllBtn.classList.remove('is-speaking');
              speakAllBtn.textContent = '🔊 朗读全文';
            });
          });
        }
      }
      if (confirmBtn) confirmBtn.disabled = true;
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function updateLiveSequenceNumbers() {
      const children = listEl.children;
      let seq = 1;
      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        if (ch.classList.contains('hive-placeholder')) {
          if (drag && drag.cardEl) {
            const numEl = drag.cardEl.querySelector('.hive-card-num');
            if (numEl) numEl.textContent = String(seq);
          }
          seq++;
        } else if (ch.classList.contains('hive-card') && !ch.classList.contains('is-floating')) {
          const numEl = ch.querySelector('.hive-card-num');
          if (numEl) numEl.textContent = String(seq);
          seq++;
        }
      }
    }

    function getPlaceholderIndex() {
      if (!drag) return -1;
      const children = listEl.children;
      let idx = 0;
      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        if (ch === drag.placeholderEl) return idx;
        if (ch.classList.contains('hive-card') && !ch.classList.contains('is-floating')) {
          idx++;
        }
      }
      return idx;
    }

    function cancelActiveDrag() {
      if (!drag) return;
      try { listEl.releasePointerCapture(drag.pointerId); } catch (_) {}
      if (drag.cardEl && drag.cardEl.parentNode) {
        drag.cardEl.parentNode.removeChild(drag.cardEl);
      }
      if (drag.placeholderEl && drag.placeholderEl.parentNode) {
        drag.placeholderEl.parentNode.removeChild(drag.placeholderEl);
      }
      drag = null;
      listEl.classList.remove('is-reordering');
    }

    // Event-delegated pointer drag on listEl (pointer capture stays rock-solid!)
    listEl.addEventListener('pointerdown', function (e) {
      if (solved || drag) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      const handle = e.target.closest('.hive-card-drag');
      if (!handle) return;
      const cardEl = handle.closest('.hive-card');
      if (!cardEl || !cardEl.dataset.uid) return;

      const uid = cardEl.dataset.uid;
      const fromIdx = items.findIndex(function (it) { return it.uid === uid; });
      if (fromIdx === -1) return;

      e.preventDefault();

      const rect = cardEl.getBoundingClientRect();
      const placeholder = document.createElement('div');
      placeholder.className = 'hive-placeholder';
      placeholder.style.height = rect.height + 'px';

      // Insert placeholder right where the card was
      listEl.insertBefore(placeholder, cardEl);

      // Float the card directly with fixed positioning + GPU transform
      cardEl.classList.add('is-floating');
      cardEl.style.position = 'fixed';
      cardEl.style.left = rect.left + 'px';
      cardEl.style.top = rect.top + 'px';
      cardEl.style.width = rect.width + 'px';
      cardEl.style.height = rect.height + 'px';
      cardEl.style.margin = '0';
      cardEl.style.transform = 'translate3d(0, 0, 0) scale(1.02)';
      document.body.appendChild(cardEl);

      listEl.classList.add('is-reordering');

      drag = {
        uid: uid,
        fromIdx: fromIdx,
        currentIdx: fromIdx,
        pointerId: e.pointerId,
        startY: e.clientY,
        cardEl: cardEl,
        placeholderEl: placeholder
      };

      try {
        listEl.setPointerCapture(e.pointerId);
      } catch (_) {}
    });

    listEl.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      e.preventDefault();

      const dy = e.clientY - drag.startY;
      drag.cardEl.style.transform = 'translate3d(0, ' + dy.toFixed(1) + 'px, 0) scale(1.02)';

      // Auto-scroll list when dragging near top/bottom edge
      const listRect = listEl.getBoundingClientRect();
      const edgeZone = 42;
      if (e.clientY < listRect.top + edgeZone) {
        listEl.scrollTop -= 10;
      } else if (e.clientY > listRect.bottom - edgeZone) {
        listEl.scrollTop += 10;
      }

      // Find target slot by comparing pointer Y against sibling card midpoints
      const siblings = [];
      for (let i = 0; i < listEl.children.length; i++) {
        const ch = listEl.children[i];
        if (ch.classList.contains('hive-card') && !ch.classList.contains('is-floating')) {
          siblings.push(ch);
        }
      }

      let insertBeforeEl = null;
      for (let i = 0; i < siblings.length; i++) {
        const r = siblings[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height * 0.5) {
          insertBeforeEl = siblings[i];
          break;
        }
      }

      const prevIdx = drag.currentIdx;
      if (insertBeforeEl) {
        if (drag.placeholderEl.nextSibling !== insertBeforeEl) {
          listEl.insertBefore(drag.placeholderEl, insertBeforeEl);
        }
      } else {
        if (listEl.lastChild !== drag.placeholderEl) {
          listEl.appendChild(drag.placeholderEl);
        }
      }

      const newIdx = getPlaceholderIndex();
      if (newIdx !== prevIdx) {
        drag.currentIdx = newIdx;
        updateLiveSequenceNumbers();
        if (CB.Audio) CB.Audio.playDragTick();
      }
    });

    function finishDrag(e) {
      if (!drag || (e && e.pointerId !== drag.pointerId)) return;
      const fromIdx = drag.fromIdx;
      const toIdx = getPlaceholderIndex();
      cancelActiveDrag();

      if (toIdx !== -1 && toIdx !== fromIdx) {
        const moved = items.splice(fromIdx, 1)[0];
        items.splice(toIdx, 0, moved);
        clearMarks();
        hideFeedback();
        if (onOrderChange) onOrderChange(items);
      }
      render();
    }

    listEl.addEventListener('pointerup', finishDrag);
    listEl.addEventListener('pointercancel', finishDrag);

    function render() {
      if (countEl) {
        countEl.textContent = '已选 ' + items.length + ' 句';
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

        if (CB.Audio && CB.Audio.canSpeak()) {
          const speakBtn = document.createElement('button');
          speakBtn.type = 'button';
          speakBtn.className = 'hive-mini-btn hive-speak-btn';
          speakBtn.textContent = '🔊';
          speakBtn.title = '朗读这句';
          speakBtn.addEventListener('click', function () {
            if (speakBtn.classList.contains('is-speaking')) {
              CB.Audio.stopSpeak();
              return;
            }
            speakBtn.classList.add('is-speaking');
            CB.Audio.speak(item.text, function () {
              speakBtn.classList.remove('is-speaking');
            });
          });
          actions.appendChild(speakBtn);
        }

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
