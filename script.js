(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  const mapStage = document.getElementById('map-stage');
  const bgCanvas = document.getElementById('bg-canvas');
  const fxCanvas = document.getElementById('fx-canvas');
  const cardsLayer = document.getElementById('cards-layer');
  const minimapWrap = document.getElementById('minimap-wrap');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const joystickBase = document.getElementById('joystick-base');
  const joystickKnob = document.getElementById('joystick-knob');

  const hwTitleEl = document.getElementById('hw-title');
  const reminderTextEl = document.getElementById('reminder-text');
  const btnBiome = document.getElementById('btn-biome');
  const btnUndo = document.getElementById('btn-undo');
  const btnMute = document.getElementById('btn-mute');
  const btnTts = document.getElementById('btn-tts');
  const btnReset = document.getElementById('btn-reset');

  const hiveListEl = document.getElementById('hive-list');
  const hiveCountEl = document.getElementById('hive-count');
  const hiveFeedbackEl = document.getElementById('hive-feedback');
  const victoryEssayEl = document.getElementById('victory-essay');
  const btnConfirm = document.getElementById('btn-confirm');

  let currentHomework = null;
  let currentBiomeIdx = 0;
  let undoStack = []; // [{ type: 'collect'|'discard', uid }]

  const hivePanel = CB.HivePanel.createHivePanel({
    listEl: hiveListEl,
    countEl: hiveCountEl,
    feedbackEl: hiveFeedbackEl,
    essayEl: victoryEssayEl,
    confirmBtn: btnConfirm,
    onRemoveItem: function (removed) {
      mapEngine.restoreNode(removed.uid);
      if (CB.Audio) CB.Audio.playUndo();
      // Remove any matching collect entry from undoStack
      undoStack = undoStack.filter(function (entry) { return entry.uid !== removed.uid; });
      updateUndoButton();
    }
  });

  const mapEngine = CB.MapEngine.createMapEngine({
    stageEl: mapStage,
    bgCanvas: bgCanvas,
    fxCanvas: fxCanvas,
    cardsLayer: cardsLayer,
    minimapCanvas: minimapCanvas,
    minimapWrap: minimapWrap,
    joystickEl: joystickBase,
    joystickKnob: joystickKnob,
    onCollect: function (node) {
      undoStack.push({ type: 'collect', uid: node.uid });
      hivePanel.addItem(node);
      updateUndoButton();
    },
    onDiscard: function (node) {
      undoStack.push({ type: 'discard', uid: node.uid });
      updateUndoButton();
    }
  });

  function updateUndoButton() {
    btnUndo.disabled = undoStack.length === 0;
  }

  function updateMuteButton() {
    const muted = CB.Audio.isMuted();
    btnMute.textContent = muted ? '🔇 已静音' : '🔊 声音';
  }

  function updateTtsButton() {
    if (!btnTts) return;
    if (!CB.Audio.isTtsAllowed()) {
      btnTts.classList.add('hidden');
      return;
    }
    btnTts.classList.remove('hidden');
    const on = CB.Audio.isTtsEnabled();
    btnTts.textContent = on ? '🗣️ 朗读开' : '🗣️ 朗读关';
    btnTts.classList.toggle('is-off', !on);
  }

  function updateBiomeButton(biome) {
    btnBiome.textContent = biome.icon + ' ' + biome.name;
    const idx = CB.MapEngine.BIOMES.findIndex(function (b) { return b.id === biome.id; });
    currentBiomeIdx = idx >= 0 ? idx : 0;
  }

  function startLevel(hw) {
    if (CB.Audio && CB.Audio.stopSpeak) CB.Audio.stopSpeak();
    CB.Audio.setTtsAllowed(hw.allowTts !== false);
    updateTtsButton();
    currentHomework = hw;
    undoStack = [];
    updateUndoButton();

    hwTitleEl.textContent = hw.title || '蜜蜂酿文';
    document.title = (hw.title || '蜜蜂酿文') + ' · CompoBee';
    const cleanMeta = (hw.meta || '').trim();
    if (!cleanMeta) {
      reminderTextEl.textContent = '请观察老师展示的图片，靠近句子再点击蓝花或红花';
    } else if (cleanMeta.indexOf('请观察老师展示的图片') !== -1) {
      reminderTextEl.textContent = cleanMeta;
    } else {
      reminderTextEl.textContent = '请观察老师展示的图片 · ' + cleanMeta;
    }

    const expectedCount = hw.rows.filter(function (r) { return !!r.correct_text; }).length;
    hivePanel.reset(expectedCount);
    const activeBiome = mapEngine.loadLevel(hw.rows, hw.biome || 'auto');
    updateBiomeButton(activeBiome);
    CB.Audio.startBgm();
  }

  btnUndo.addEventListener('click', function () {
    if (undoStack.length === 0) return;
    const last = undoStack.pop();
    if (last.type === 'collect') {
      hivePanel.removeItem(last.uid, true);
      mapEngine.restoreNode(last.uid);
    } else if (last.type === 'discard') {
      mapEngine.restoreNode(last.uid);
    }
    CB.Audio.playUndo();
    updateUndoButton();
  });

  btnMute.addEventListener('click', function () {
    CB.Audio.toggleMute();
    updateMuteButton();
  });

  if (btnTts) {
    btnTts.addEventListener('click', function () {
      CB.Audio.toggleTts();
      updateTtsButton();
    });
  }

  btnBiome.addEventListener('click', function () {
    const biomes = CB.MapEngine.BIOMES;
    currentBiomeIdx = (currentBiomeIdx + 1) % biomes.length;
    const nextBiome = mapEngine.switchBiome(biomes[currentBiomeIdx].id);
    updateBiomeButton(nextBiome);
  });

  btnReset.addEventListener('click', function () {
    if (!currentHomework) return;
    startLevel(currentHomework);
  });

  btnConfirm.addEventListener('click', function () {
    if (!currentHomework) return;
    const items = hivePanel.getItems();
    const expectedIds = currentHomework.rows
      .filter(function (r) { return !!r.correct_text; })
      .map(function (r) { return r.id; });
    const result = CB.Checker.evaluate(items, expectedIds);
    hivePanel.showFeedback(result);

    if (result.perfect) {
      CB.Audio.playVictory();
      mapEngine.triggerVictoryConfetti();
    } else {
      CB.Audio.playError();
    }
  });

  async function boot() {
    updateMuteButton();
    const token = CB.Codec.extractTokenFromLocation();
    if (token) {
      try {
        const hw = await CB.Codec.decodeHomework(token);
        startLevel(hw);
        return;
      } catch (err) {
        console.error('Failed to decode homework token:', err);
        reminderTextEl.textContent = '作业链接解析失败，已加载内置示例关卡。请向老师确认链接是否完整。';
      }
    }

    // Try loading sample/sample.csv when served over HTTP(S), fallback to built-in DEFAULT_SAMPLE
    try {
      const resp = await fetch('./sample/sample.csv');
      if (resp.ok) {
        const text = await resp.text();
        const parsed = CB.CsvParser.parseAndValidate(text);
        if (parsed.ok && parsed.rows.length > 0) {
          startLevel({
            title: CB.CsvParser.DEFAULT_SAMPLE.title,
            meta: CB.CsvParser.DEFAULT_SAMPLE.meta,
            biome: 'meadow',
            rows: parsed.rows
          });
          return;
        }
      }
    } catch (_) {
      // Fallback to built-in sample (e.g. file:// opening)
    }

    startLevel(CB.CsvParser.DEFAULT_SAMPLE);
  }

  boot();
})(window);
