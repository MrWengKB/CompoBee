(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  const TILE_SIZE = 56;
  const TILE_GROUND = 0;
  const TILE_TREE = 1;
  const TILE_BUSH = 2;
  const TILE_ROCK = 3;
  const TILE_PATH = 4;

  // 5 HanziMochi-style biomes (snow intentionally excluded per design)
  const BIOMES = [
    {
      id: 'meadow',
      name: '晨露草原',
      icon: '🌿',
      outerBg: '#6A9E62',
      groundA: '#A6D891',
      groundB: '#9CD087',
      pathFill: '#EBDAB6',
      pathDetail: '#DFC99D',
      minimapGround: 'rgba(158, 209, 136, 0.9)',
      minimapObs: 'rgba(65, 118, 66, 0.85)',
      decorColors: ['#FFF8B8', '#FFD2DE', '#FFFFFF', '#D8F5FF'],
      obstacleWeights: [TILE_TREE, TILE_TREE, TILE_BUSH, TILE_BUSH, TILE_ROCK]
    },
    {
      id: 'sakura',
      name: '樱花丘陵',
      icon: '🌸',
      outerBg: '#7AA374',
      groundA: '#B4DC9E',
      groundB: '#AAD494',
      pathFill: '#F2E0D2',
      pathDetail: '#DFC4B2',
      minimapGround: 'rgba(176, 216, 154, 0.9)',
      minimapObs: 'rgba(224, 132, 162, 0.85)',
      decorColors: ['#FFC4D6', '#FFE3EC', '#FFFFFF', '#FFB3C9'],
      obstacleWeights: [TILE_TREE, TILE_TREE, TILE_BUSH, TILE_BUSH, TILE_ROCK]
    },
    {
      id: 'beach',
      name: '暖阳沙滩',
      icon: '🏖️',
      outerBg: '#46ACC0',
      groundA: '#F6E2B3',
      groundB: '#EFD8A5',
      pathFill: '#D7AE7A',
      pathDetail: '#BE925E',
      minimapGround: 'rgba(242, 220, 170, 0.92)',
      minimapObs: 'rgba(72, 168, 184, 0.85)',
      decorColors: ['#FFF4E0', '#FFB5A7', '#FDE2A6', '#FFE5EC'],
      obstacleWeights: [TILE_TREE, TILE_TREE, TILE_BUSH, TILE_BUSH, TILE_ROCK]
    },
    {
      id: 'forest',
      name: '秘境森林',
      icon: '🌲',
      outerBg: '#325E40',
      groundA: '#6FA96D',
      groundB: '#66A065',
      pathFill: '#CBB48C',
      pathDetail: '#B29970',
      minimapGround: 'rgba(108, 166, 106, 0.9)',
      minimapObs: 'rgba(38, 84, 52, 0.88)',
      decorColors: ['#E9F7A8', '#FFFFFF', '#F7D08A', '#B7E8A2'],
      obstacleWeights: [TILE_TREE, TILE_TREE, TILE_TREE, TILE_BUSH, TILE_ROCK]
    },
    {
      id: 'mountain',
      name: '云端山地',
      icon: '⛰️',
      outerBg: '#7A7162',
      groundA: '#CBBCA0',
      groundB: '#C1B295',
      pathFill: '#E2DCCE',
      pathDetail: '#C7BFB0',
      minimapGround: 'rgba(198, 184, 156, 0.9)',
      minimapObs: 'rgba(116, 106, 92, 0.88)',
      decorColors: ['#EFEAD8', '#D9C79E', '#B4C79B', '#F4DFB0'],
      obstacleWeights: [TILE_ROCK, TILE_ROCK, TILE_TREE, TILE_TREE, TILE_BUSH]
    }
  ];

  const BIOME_MAP = {};
  BIOMES.forEach(function (b) { BIOME_MAP[b.id] = b; });

  function getBiome(id) {
    if (id && BIOME_MAP[id]) return BIOME_MAP[id];
    return BIOMES[Math.floor(Math.random() * BIOMES.length)];
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function createMapEngine(opts) {
    const stageEl = opts.stageEl;
    const bgCanvas = opts.bgCanvas;
    const fxCanvas = opts.fxCanvas;
    const cardsLayer = opts.cardsLayer;
    const minimapCanvas = opts.minimapCanvas;
    const minimapWrap = opts.minimapWrap;
    const joystickEl = opts.joystickEl;
    const joystickKnob = opts.joystickKnob;
    const onCollect = opts.onCollect;
    const onDiscard = opts.onDiscard;

    const bgCtx = bgCanvas.getContext('2d');
    const fxCtx = fxCanvas.getContext('2d');
    const miniCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

    const camera = { x: 0, y: 0, viewW: 800, viewH: 600 };
    const bee = {
      x: 400,
      y: 300,
      vx: 0,
      vy: 0,
      facing: 1, // 1 right, -1 left
      speed: 285,
      wingPhase: 0,
      bobPhase: 0
    };

    let biome = BIOMES[0];
    let mapCols = 16;
    let mapRows = 11;
    let mapW = mapCols * TILE_SIZE;
    let mapH = mapRows * TILE_SIZE;
    let tiles = [];
    let decors = [];
    let nodes = []; // { uid, pairId, isCorrect, text, x, y, w, h, status: 'active'|'collected'|'discarded', el, inRange }
    let particles = [];
    let floatTexts = [];
    let confetti = [];

    // Input state
    const keys = new Set();
    let pointerDown = false;
    let activePointerId = null;
    let pointerScreenX = 0;
    let pointerScreenY = 0;
    let tapTarget = null;
    let tapRipple = null;
    let joyVec = { x: 0, y: 0 };
    let joyPointerId = null;

    let rafId = null;
    let lastTs = 0;
    let elapsed = 0;
    let destroyed = false;

    const INTERACT_EDGE_DIST = 118;

    function estimateCardSize(text) {
      const len = (text || '').length;
      if (len <= 14) return { w: 230, h: 68 };
      if (len <= 24) return { w: 262, h: 82 };
      return { w: 278, h: 98 };
    }

    function computeMapDimensions(nodeCount) {
      const rect = stageEl.getBoundingClientRect();
      const vw = Math.max(420, Math.floor(rect.width));
      const vh = Math.max(360, Math.floor(rect.height));

      // Adaptive map size: small nodeCount fits single screen; larger expands smoothly
      let targetW = vw;
      let targetH = vh;
      if (nodeCount > 8) {
        const extra = nodeCount - 8;
        const scale = Math.min(2.15, 1.18 + extra * 0.065);
        targetW = Math.max(vw * scale, 1180 + extra * 52);
        targetH = Math.max(vh * scale, 840 + extra * 42);
      } else if (nodeCount > 6) {
        targetW = Math.max(vw, 960);
        targetH = Math.max(vh, 660);
      }

      mapCols = Math.max(12, Math.ceil(targetW / TILE_SIZE));
      mapRows = Math.max(9, Math.ceil(targetH / TILE_SIZE));
      mapW = mapCols * TILE_SIZE;
      mapH = mapRows * TILE_SIZE;
    }

    function generateTerrain(nodeList) {
      tiles = [];
      decors = [];
      for (let r = 0; r < mapRows; r++) {
        const row = [];
        for (let c = 0; c < mapCols; c++) {
          row.push(TILE_GROUND);
        }
        tiles.push(row);
      }

      // Carve 2 gentle winding paths (HanziMochi storybook feel)
      let pr = Math.floor(mapRows * 0.5);
      for (let c = 1; c < mapCols - 1; c++) {
        tiles[pr][c] = TILE_PATH;
        if (Math.random() < 0.25) {
          pr = Math.max(2, Math.min(mapRows - 3, pr + (Math.random() < 0.5 ? -1 : 1)));
          tiles[pr][c] = TILE_PATH;
        }
      }
      let pc = Math.floor(mapCols * 0.5);
      for (let r = 1; r < mapRows - 1; r++) {
        tiles[r][pc] = TILE_PATH;
        if (Math.random() < 0.25) {
          pc = Math.max(2, Math.min(mapCols - 3, pc + (Math.random() < 0.5 ? -1 : 1)));
          tiles[r][pc] = TILE_PATH;
        }
      }

      // Scatter fly-over HanziMochi obstacles (trees, bushes, rocks)
      // Keep direct center of sentence cards clear so card text is always crisp
      const isNearCardCenter = function (wx, wy) {
        for (let i = 0; i < nodeList.length; i++) {
          const n = nodeList[i];
          if (Math.abs(wx - n.x) < n.w * 0.44 && Math.abs(wy - n.y) < n.h * 0.48) {
            return true;
          }
        }
        return false;
      };

      const weights = biome.obstacleWeights;
      for (let r = 0; r < mapRows; r++) {
        for (let c = 0; c < mapCols; c++) {
          const isBorder = r === 0 || c === 0 || r === mapRows - 1 || c === mapCols - 1;
          const wx = (c + 0.5) * TILE_SIZE;
          const wy = (r + 0.5) * TILE_SIZE;

          if (isBorder) {
            if (Math.random() < 0.52) {
              tiles[r][c] = weights[Math.floor(Math.random() * weights.length)];
            }
            continue;
          }
          if (tiles[r][c] === TILE_PATH) continue;
          if (isNearCardCenter(wx, wy)) continue;

          // ~13% interior scenic obstacles (bee flies right over them!)
          if (Math.random() < 0.13) {
            tiles[r][c] = weights[Math.floor(Math.random() * weights.length)];
          }
        }
      }

      // Ambient ground decorations (grass tufts, tiny flowers, shells, cherry petals)
      const decorCount = Math.floor((mapCols * mapRows) * 0.42);
      for (let i = 0; i < decorCount; i++) {
        const x = 24 + Math.random() * (mapW - 48);
        const y = 24 + Math.random() * (mapH - 48);
        const c = Math.floor(x / TILE_SIZE);
        const r = Math.floor(y / TILE_SIZE);
        if (tiles[r] && tiles[r][c] !== TILE_GROUND) continue;
        decors.push({
          x: x,
          y: y,
          kind: Math.random() < 0.58 ? 'tuft' : 'flower',
          size: 3.5 + Math.random() * 3.5,
          color: biome.decorColors[Math.floor(Math.random() * biome.decorColors.length)],
          rot: (Math.random() - 0.5) * Math.PI
        });
      }
    }

    /**
     * Place 2N sentence nodes without overlapping, while maximizing distance between
     * matching (correct, wrong) pairs of the same pairId.
     */
    function scatterNodes(rows) {
      const rawNodes = [];
      rows.forEach(function (row, idx) {
        if (row.correct_text) {
          const s1 = estimateCardSize(row.correct_text);
          rawNodes.push({
            uid: 'c_' + idx,
            pairKey: idx,
            pairId: row.id,
            isCorrect: true,
            text: row.correct_text,
            w: s1.w,
            h: s1.h,
            x: 0,
            y: 0,
            status: 'active',
            inRange: false,
            el: null
          });
        }
        if (row.wrong_text) {
          const s2 = estimateCardSize(row.wrong_text);
          rawNodes.push({
            uid: 'w_' + idx,
            pairKey: idx,
            pairId: row.id || 0,
            isCorrect: false,
            text: row.wrong_text,
            w: s2.w,
            h: s2.h,
            x: 0,
            y: 0,
            status: 'active',
            inRange: false,
            el: null
          });
        }
      });

      const list = shuffle(rawNodes);
      const padX = 165;
      const padTop = 98;
      const padBottom = 92;
      const minX = Math.min(padX, mapW * 0.25);
      const maxX = Math.max(minX + 40, mapW - padX);
      const minY = Math.min(padTop, mapH * 0.25);
      const maxY = Math.max(minY + 40, mapH - padBottom);
      const targetPairDist = Math.hypot(mapW, mapH) * 0.36;

      const placed = [];

      for (let i = 0; i < list.length; i++) {
        const node = list[i];
        const sibling = placed.find(function (p) { return p.pairKey === node.pairKey; });

        let bestX = (minX + maxX) / 2;
        let bestY = (minY + maxY) / 2;
        let bestScore = -Infinity;

        const attempts = 95;
        for (let a = 0; a < attempts; a++) {
          const cx = minX + Math.random() * (maxX - minX);
          const cy = minY + Math.random() * (maxY - minY);

          let overlapPenalty = 0;
          let minEdgeClearance = Infinity;
          for (let j = 0; j < placed.length; j++) {
            const p = placed[j];
            const reqX = (node.w + p.w) * 0.5 + 34;
            const reqY = (node.h + p.h) * 0.5 + 26;
            const dx = Math.abs(cx - p.x);
            const dy = Math.abs(cy - p.y);
            if (dx < reqX && dy < reqY) {
              const pen = (reqX - dx) + (reqY - dy);
              overlapPenalty += 4000 + pen * 12;
            }
            const clear = Math.hypot(Math.max(0, dx - reqX), Math.max(0, dy - reqY));
            if (clear < minEdgeClearance) minEdgeClearance = clear;
          }

          // Keep a slight preference away from exact center spawn so bee starts cleanly
          const distCenter = Math.hypot(cx - mapW * 0.5, cy - mapH * 0.5);
          const centerBonus = distCenter < 75 ? -180 : 0;

          // Strongly reward separating same-pairId correct & wrong sentences
          let pairScore = 0;
          if (sibling) {
            const dPair = Math.hypot(cx - sibling.x, cy - sibling.y);
            pairScore = Math.min(dPair, targetPairDist * 1.4) * 2.4;
            if (dPair < targetPairDist * 0.65) {
              pairScore -= 900;
            }
          }

          const spreadScore = isFinite(minEdgeClearance) ? Math.min(minEdgeClearance, 160) * 0.6 : 0;
          const totalScore = pairScore + spreadScore + centerBonus - overlapPenalty;

          if (totalScore > bestScore) {
            bestScore = totalScore;
            bestX = cx;
            bestY = cy;
          }
        }

        node.x = Math.round(bestX);
        node.y = Math.round(bestY);
        placed.push(node);
      }

      return placed;
    }

    function createFlowerSvg(kind) {
      if (kind === 'blue') {
        return (
          '<svg viewBox="0 0 36 36" class="flower-svg" aria-hidden="true">' +
          '<g transform="translate(18,18)">' +
          '<circle cx="0" cy="-9" r="6.2" fill="#5BC0F8"/>' +
          '<circle cx="8.6" cy="-2.8" r="6.2" fill="#46B0F0"/>' +
          '<circle cx="5.3" cy="7.3" r="6.2" fill="#5BC0F8"/>' +
          '<circle cx="-5.3" cy="7.3" r="6.2" fill="#46B0F0"/>' +
          '<circle cx="-8.6" cy="-2.8" r="6.2" fill="#5BC0F8"/>' +
          '<circle cx="0" cy="0" r="6.2" fill="#FFF7CC"/>' +
          '<path d="M-3 0.4 L-0.8 2.6 L3.4 -2.2" fill="none" stroke="#1E6FA8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
          '</g></svg>'
        );
      }
      return (
        '<svg viewBox="0 0 36 36" class="flower-svg" aria-hidden="true">' +
        '<g transform="translate(18,18)">' +
        '<circle cx="0" cy="-9" r="6.2" fill="#FF8585"/>' +
        '<circle cx="8.6" cy="-2.8" r="6.2" fill="#F26B6B"/>' +
        '<circle cx="5.3" cy="7.3" r="6.2" fill="#FF8585"/>' +
        '<circle cx="-5.3" cy="7.3" r="6.2" fill="#F26B6B"/>' +
        '<circle cx="-8.6" cy="-2.8" r="6.2" fill="#FF8585"/>' +
        '<circle cx="0" cy="0" r="6.2" fill="#FFF3E0"/>' +
        '<path d="M-2.6 -2.6 L2.6 2.6 M2.6 -2.6 L-2.6 2.6" fill="none" stroke="#B83232" stroke-width="2.2" stroke-linecap="round"/>' +
        '</g></svg>'
      );
    }

    function renderDomCards() {
      cardsLayer.innerHTML = '';
      const ttsAvailable = !!(CB.Audio && CB.Audio.canSpeak());

      nodes.forEach(function (node) {
        const wrap = document.createElement('div');
        wrap.className = 'sentence-node';
        wrap.dataset.uid = node.uid;
        wrap.style.left = node.x + 'px';
        wrap.style.top = node.y + 'px';
        wrap.style.maxWidth = node.w + 'px';

        const blueBtn = document.createElement('button');
        blueBtn.type = 'button';
        blueBtn.className = 'flower-btn flower-blue';
        blueBtn.title = '采集这句（靠近后点击）';
        blueBtn.setAttribute('aria-label', '蓝花：保留并采集这句');
        blueBtn.innerHTML = createFlowerSvg('blue');

        const centerCol = document.createElement('div');
        centerCol.className = 'sentence-body';

        const textBox = document.createElement('div');
        textBox.className = 'sentence-scroll';
        textBox.textContent = node.text;
        centerCol.appendChild(textBox);

        if (ttsAvailable) {
          const speakBtn = document.createElement('button');
          speakBtn.type = 'button';
          speakBtn.className = 'speak-btn';
          speakBtn.title = '朗读这句';
          speakBtn.setAttribute('aria-label', '朗读这句');
          speakBtn.innerHTML = '<span aria-hidden="true">🔊</span>';
          speakBtn.addEventListener('pointerdown', function (e) {
            e.stopPropagation();
          });
          speakBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (speakBtn.classList.contains('is-speaking')) {
              CB.Audio.stopSpeak();
              return;
            }
            speakBtn.classList.add('is-speaking');
            CB.Audio.speak(node.text, function () {
              speakBtn.classList.remove('is-speaking');
            });
          });
          centerCol.appendChild(speakBtn);
        }

        const redBtn = document.createElement('button');
        redBtn.type = 'button';
        redBtn.className = 'flower-btn flower-red';
        redBtn.title = '消除这句（靠近后点击）';
        redBtn.setAttribute('aria-label', '红花：消除这句');
        redBtn.innerHTML = createFlowerSvg('red');

        const handleFlowerClick = function (action, e) {
          e.stopPropagation();
          if (node.status !== 'active') return;
          if (!node.inRange) {
            // Strictly require bee proximity: fly bee toward this node and show gentle hint
            tapTarget = { x: node.x, y: node.y };
            tapRipple = { x: node.x, y: node.y, life: 1.0 };
            if (CB.Audio) CB.Audio.playTooFar();
            spawnFloatText(node.x, node.y - node.h * 0.55, '先飞近一点再点花朵哦 🐝', '#FFF6CC');
            wrap.classList.remove('nudge');
            void wrap.offsetWidth;
            wrap.classList.add('nudge');
            return;
          }

          if (action === 'collect') {
            node.status = 'collected';
            wrap.classList.add('is-collected');
            spawnBurst(node.x - node.w * 0.42, node.y, ['#5BC0F8', '#9AE0FF', '#FFF6B8', '#FFFFFF'], 16);
            spawnFloatText(node.x, node.y - 34, '采蜜成功 +1', '#E3F8FF');
            if (CB.Audio) CB.Audio.playBlueFlower();
            if (onCollect) onCollect(node);
          } else {
            node.status = 'discarded';
            wrap.classList.add('is-discarded');
            spawnBurst(node.x + node.w * 0.42, node.y, ['#FF8585', '#FFC2C2', '#A8E08C', '#FFF6CC'], 14);
            spawnFloatText(node.x, node.y - 34, '已消除', '#FFE4E4');
            if (CB.Audio) CB.Audio.playRedFlower();
            if (onDiscard) onDiscard(node);
          }
        };

        blueBtn.addEventListener('click', function (e) { handleFlowerClick('collect', e); });
        redBtn.addEventListener('click', function (e) { handleFlowerClick('discard', e); });

        // Clicking card body flies bee there
        textBox.addEventListener('click', function (e) {
          e.stopPropagation();
          if (node.status !== 'active') return;
          tapTarget = { x: node.x, y: node.y };
          tapRipple = { x: node.x, y: node.y, life: 1.0 };
        });

        wrap.appendChild(blueBtn);
        wrap.appendChild(centerCol);
        wrap.appendChild(redBtn);
        cardsLayer.appendChild(wrap);
        node.el = wrap;
      });
    }

    function restoreNode(uid) {
      const node = nodes.find(function (n) { return n.uid === uid; });
      if (!node) return null;
      node.status = 'active';
      if (node.el) {
        node.el.classList.remove('is-collected', 'is-discarded');
      }
      spawnBurst(node.x, node.y, ['#FFF7C2', '#B7E8A2', '#FFFFFF'], 10);
      return node;
    }

    function getNodeByUid(uid) {
      return nodes.find(function (n) { return n.uid === uid; }) || null;
    }

    function spawnBurst(x, y, colors, count) {
      const n = count || 14;
      for (let i = 0; i < n; i++) {
        const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
        const speed = 50 + Math.random() * 110;
        particles.push({
          x: x,
          y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 22,
          radius: 3 + Math.random() * 3.5,
          color: colors[i % colors.length],
          life: 1.0,
          decay: 1.35 + Math.random() * 0.65
        });
      }
    }

    function spawnFloatText(x, y, text, color) {
      floatTexts.push({
        x: x,
        y: y,
        text: text,
        color: color || '#FFFFFF',
        life: 1.0,
        vy: -38
      });
    }

    function triggerVictoryConfetti() {
      const colors = ['#FFD166', '#5BC0F8', '#FF8585', '#7AC270', '#FF9EBE', '#FFFFFF'];
      for (let i = 0; i < 85; i++) {
        confetti.push({
          x: Math.random() * camera.viewW,
          y: -20 - Math.random() * 140,
          vx: (Math.random() - 0.5) * 90,
          vy: 90 + Math.random() * 140,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 7,
          w: 6 + Math.random() * 6,
          h: 4 + Math.random() * 5,
          color: colors[i % colors.length],
          life: 3.4 + Math.random() * 1.4
        });
      }
    }

    function resize() {
      const rect = stageEl.getBoundingClientRect();
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(260, Math.floor(rect.height));

      [bgCanvas, fxCanvas].forEach(function (cvs) {
        if (cvs.width !== Math.floor(w * dpr) || cvs.height !== Math.floor(h * dpr)) {
          cvs.width = Math.floor(w * dpr);
          cvs.height = Math.floor(h * dpr);
          cvs.style.width = w + 'px';
          cvs.style.height = h + 'px';
        }
      });
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      camera.viewW = w;
      camera.viewH = h;
      updateMinimapVisibility();
    }

    function isLargeMap() {
      return mapW > camera.viewW + 24 || mapH > camera.viewH + 24;
    }

    function updateMinimapVisibility() {
      if (!minimapWrap) return;
      if (isLargeMap()) {
        minimapWrap.classList.remove('hidden');
      } else {
        minimapWrap.classList.add('hidden');
      }
    }

    function computeCameraTarget() {
      let tx, ty;
      if (mapW <= camera.viewW) {
        tx = -(camera.viewW - mapW) / 2;
      } else {
        tx = Math.max(0, Math.min(mapW - camera.viewW, bee.x - camera.viewW / 2));
      }
      if (mapH <= camera.viewH) {
        ty = -(camera.viewH - mapH) / 2;
      } else {
        ty = Math.max(0, Math.min(mapH - camera.viewH, bee.y - camera.viewH / 2));
      }
      return { x: tx, y: ty };
    }

    function snapCamera() {
      const t = computeCameraTarget();
      camera.x = t.x;
      camera.y = t.y;
    }

    // --- HanziMochi Terrain & Scenery Drawing (without snow) ---
    function drawPathTile(ctx, biomeId, x, y, ts) {
      if (biomeId === 'beach') {
        ctx.fillStyle = biome.pathFill;
        drawRoundedRect(ctx, x + 3, y + 4, ts - 6, ts - 8, 7);
        ctx.fill();
        ctx.strokeStyle = biome.pathDetail;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 5, y + ts * 0.34);
        ctx.lineTo(x + ts - 5, y + ts * 0.34);
        ctx.moveTo(x + 5, y + ts * 0.67);
        ctx.lineTo(x + ts - 5, y + ts * 0.67);
        ctx.stroke();
      } else if (biomeId === 'mountain') {
        ctx.fillStyle = biome.pathFill;
        drawRoundedRect(ctx, x + 4, y + 4, ts * 0.44, ts * 0.42, 6);
        ctx.fill();
        drawRoundedRect(ctx, x + ts * 0.52, y + 5, ts * 0.41, ts * 0.38, 6);
        ctx.fill();
        drawRoundedRect(ctx, x + 5, y + ts * 0.52, ts * 0.52, ts * 0.4, 6);
        ctx.fill();
        drawRoundedRect(ctx, x + ts * 0.62, y + ts * 0.50, ts * 0.31, ts * 0.42, 6);
        ctx.fill();
      } else {
        ctx.fillStyle = biome.pathFill;
        drawRoundedRect(ctx, x + 3, y + 3, ts - 6, ts - 6, 12);
        ctx.fill();
        ctx.fillStyle = biome.pathDetail;
        ctx.beginPath();
        ctx.arc(x + ts * 0.3, y + ts * 0.35, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + ts * 0.72, y + ts * 0.68, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawDecor(ctx, biomeId, d) {
      if (biomeId === 'beach') {
        if (d.kind === 'tuft') {
          ctx.strokeStyle = 'rgba(196, 158, 98, 0.48)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.size * 1.5, 0.2, Math.PI - 0.2);
          ctx.stroke();
        } else {
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.size * 0.72, Math.PI, 0);
          ctx.lineTo(d.x, d.y + d.size * 0.45);
          ctx.closePath();
          ctx.fill();
        }
      } else if (biomeId === 'mountain') {
        if (d.kind === 'tuft') {
          ctx.strokeStyle = '#8B9A6E';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - 3, d.y - d.size * 1.1);
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + 2.5, d.y - d.size);
          ctx.stroke();
        } else {
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.ellipse(d.x, d.y, d.size * 0.8, d.size * 0.5, d.rot || 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (biomeId === 'sakura') {
        if (d.kind === 'tuft') {
          ctx.strokeStyle = '#82B96E';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - 2.5, d.y - d.size * 1.2);
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + 2.5, d.y - d.size);
          ctx.stroke();
        } else {
          ctx.save();
          ctx.translate(d.x, d.y);
          ctx.rotate(d.rot || 0);
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, d.size * 0.85, d.size * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else {
        if (d.kind === 'tuft') {
          ctx.strokeStyle = biomeId === 'forest' ? '#4C844F' : '#7BB666';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - 3, d.y - d.size * 1.4);
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + 2.5, d.y - d.size * 1.2);
          ctx.stroke();
        } else {
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#F7C948';
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.size * 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function drawObstacle(ctx, biomeId, tile, cx, cy, c, r, time) {
      const sway = Math.sin(time * 1.5 + c * 0.7 + r * 0.5) * 1.3;

      if (biomeId === 'beach') {
        if (tile === TILE_TREE) {
          ctx.fillStyle = 'rgba(138, 108, 62, 0.22)';
          ctx.beginPath();
          ctx.ellipse(cx + 2, cy + 16, 20, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#B87D4B';
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx - 2, cy + 16);
          ctx.quadraticCurveTo(cx + 5, cy + 4, cx + sway * 0.5, cy - 8);
          ctx.stroke();
          const fx = cx + sway * 0.5;
          const fy = cy - 9;
          const angles = [-2.5, -1.7, -0.6, 0.25, 2.2];
          for (let i = 0; i < angles.length; i++) {
            ctx.save();
            ctx.translate(fx, fy);
            ctx.rotate(angles[i] + sway * 0.04);
            ctx.fillStyle = i % 2 === 0 ? '#4AA85B' : '#63C26E';
            ctx.beginPath();
            ctx.ellipse(10, 0, 12, 4.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#7C4F2B';
          ctx.beginPath();
          ctx.arc(fx - 3, fy + 3, 3.2, 0, Math.PI * 2);
          ctx.arc(fx + 3, fy + 3.5, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === TILE_BUSH) {
          ctx.fillStyle = '#E3C892';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 2, 23, 17, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#4EC0D6';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 1, 19.5, 13.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#7CE0EE';
          ctx.beginPath();
          ctx.ellipse(cx - 3, cy - 2, 11, 6, -0.15, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(138, 108, 62, 0.22)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 13, 19, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#9D968A';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 3, 18, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#B8B0A3';
          ctx.beginPath();
          ctx.ellipse(cx - 4, cy - 1, 10, 6.5, -0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#F78A99';
          ctx.beginPath();
          ctx.arc(cx + 8, cy - 4, 4.5, 0, Math.PI * 2);
          ctx.arc(cx + 4, cy - 7, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }

      if (biomeId === 'forest') {
        if (tile === TILE_TREE) {
          ctx.fillStyle = 'rgba(22, 48, 28, 0.28)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 17, 20, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#754C2E';
          drawRoundedRect(ctx, cx - 4.5, cy + 6, 9, 13, 3);
          ctx.fill();
          const tiers = [
            { y: cy + 9, w: 22, h: 17, col: '#2D6B44' },
            { y: cy - 1, w: 18, h: 16, col: '#3B8353' },
            { y: cy - 10, w: 13, h: 14, col: '#4F9E67' }
          ];
          for (let i = 0; i < tiers.length; i++) {
            const t = tiers[i];
            ctx.fillStyle = t.col;
            ctx.beginPath();
            ctx.moveTo(cx + sway * 0.5, t.y - t.h);
            ctx.lineTo(cx - t.w, t.y);
            ctx.lineTo(cx + t.w, t.y);
            ctx.closePath();
            ctx.fill();
          }
        } else if (tile === TILE_BUSH) {
          ctx.fillStyle = 'rgba(22, 48, 28, 0.24)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 13, 19, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#8A5C38';
          drawRoundedRect(ctx, cx - 14, cy - 4, 28, 18, 7);
          ctx.fill();
          ctx.fillStyle = '#DFC295';
          ctx.beginPath();
          ctx.ellipse(cx, cy - 4, 14, 7.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#5BB365';
          ctx.beginPath();
          ctx.ellipse(cx + 13, cy + 7, 7, 3.5, -0.4, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(22, 48, 28, 0.24)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 13, 19, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#6E7D78';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 3, 18, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#53A65B';
          ctx.beginPath();
          ctx.ellipse(cx + 2, cy - 5, 11, 5.5, 0.15, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }

      if (biomeId === 'mountain') {
        if (tile === TILE_TREE) {
          ctx.fillStyle = 'rgba(72, 62, 48, 0.24)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 15, 22, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#82776B';
          ctx.beginPath();
          ctx.moveTo(cx - 22, cy + 14);
          ctx.lineTo(cx - 2, cy - 19);
          ctx.lineTo(cx + 22, cy + 14);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#A69A8A';
          ctx.beginPath();
          ctx.moveTo(cx - 22, cy + 14);
          ctx.lineTo(cx - 2, cy - 19);
          ctx.lineTo(cx + 2, cy + 14);
          ctx.closePath();
          ctx.fill();
        } else if (tile === TILE_BUSH) {
          ctx.fillStyle = 'rgba(72, 62, 48, 0.2)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 13, 18, 7.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#7D5C3E';
          drawRoundedRect(ctx, cx - 4, cy + 5, 8, 10, 3);
          ctx.fill();
          ctx.fillStyle = '#4A7B56';
          ctx.beginPath();
          ctx.arc(cx - 8, cy + 2, 11, 0, Math.PI * 2);
          ctx.arc(cx + 8, cy + 2, 10, 0, Math.PI * 2);
          ctx.arc(cx, cy - 6, 12, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(72, 62, 48, 0.22)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 13, 20, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#8F877D';
          ctx.beginPath();
          ctx.ellipse(cx - 4, cy + 5, 16, 11, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ABA296';
          ctx.beginPath();
          ctx.ellipse(cx + 7, cy - 2, 11, 9, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }

      if (biomeId === 'sakura') {
        if (tile === TILE_TREE) {
          ctx.fillStyle = 'rgba(72, 92, 66, 0.2)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 16, 20, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#8C5B44';
          drawRoundedRect(ctx, cx - 5, cy + 2, 10, 16, 4);
          ctx.fill();
          ctx.fillStyle = '#F29EB8';
          ctx.beginPath();
          ctx.arc(cx + sway, cy - 3, 21, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFC2D4';
          ctx.beginPath();
          ctx.arc(cx - 5 + sway, cy - 8, 14, 0, Math.PI * 2);
          ctx.arc(cx + 8 + sway, cy - 5, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFE6EE';
          ctx.beginPath();
          ctx.arc(cx - 7 + sway, cy - 12, 6.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === TILE_BUSH) {
          ctx.fillStyle = 'rgba(72, 92, 66, 0.18)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 12, 20, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#62A862';
          ctx.beginPath();
          ctx.arc(cx - 9, cy + 3, 12, 0, Math.PI * 2);
          ctx.arc(cx + 9, cy + 3, 12, 0, Math.PI * 2);
          ctx.arc(cx, cy - 3, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FF9EBE';
          ctx.beginPath();
          ctx.arc(cx - 7, cy - 3, 4.2, 0, Math.PI * 2);
          ctx.arc(cx + 6, cy - 5, 4.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(72, 92, 66, 0.18)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 12, 18, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#A0A7A5';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 3, 17, 12, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#C2C9C6';
          ctx.beginPath();
          ctx.ellipse(cx - 3, cy - 1, 10, 6.5, -0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFB7CE';
          ctx.beginPath();
          ctx.arc(cx + 6, cy - 4, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }

      // Default: Meadow (晨露草原)
      if (tile === TILE_TREE) {
        ctx.fillStyle = 'rgba(46, 82, 42, 0.20)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 16, 20, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#9C6B43';
        drawRoundedRect(ctx, cx - 5, cy + 2, 10, 16, 4);
        ctx.fill();
        ctx.fillStyle = '#4F9454';
        ctx.beginPath();
        ctx.arc(cx + sway, cy - 3, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#68B266';
        ctx.beginPath();
        ctx.arc(cx - 4 + sway, cy - 9, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#87CA7B';
        ctx.beginPath();
        ctx.arc(cx - 8 + sway, cy - 13, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (tile === TILE_BUSH) {
        ctx.fillStyle = 'rgba(46, 82, 42, 0.16)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 12, 20, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5CA158';
        ctx.beginPath();
        ctx.arc(cx - 9, cy + 2, 13, 0, Math.PI * 2);
        ctx.arc(cx + 9, cy + 3, 12, 0, Math.PI * 2);
        ctx.arc(cx, cy - 4, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7AC270';
        ctx.beginPath();
        ctx.arc(cx - 3, cy - 8, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FF7E79';
        ctx.beginPath();
        ctx.arc(cx - 8, cy + 1, 2.5, 0, Math.PI * 2);
        ctx.arc(cx + 7, cy - 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (tile === TILE_ROCK) {
        ctx.fillStyle = 'rgba(46, 82, 42, 0.18)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 12, 19, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#9BA6A0';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 3, 18, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#B8C3BC';
        ctx.beginPath();
        ctx.ellipse(cx - 4, cy - 1, 11, 7, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7BC06B';
        ctx.beginPath();
        ctx.ellipse(cx + 5, cy - 5, 7, 4, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawBee(ctx) {
      const sx = bee.x - camera.x;
      const sy = bee.y - camera.y;
      const hoverY = Math.sin(bee.bobPhase * 5.2) * 4.5;
      const wingFlap = Math.sin(bee.wingPhase * 28) * 0.42;

      // Soft airborne ground shadow (signals bee flies freely above trees & rocks!)
      ctx.save();
      ctx.fillStyle = 'rgba(45, 58, 35, 0.22)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 24, 15 - hoverY * 0.35, 6.5 - hoverY * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle proximity aura ring
      ctx.strokeStyle = 'rgba(255, 238, 150, 0.36)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.translate(sx, sy - 6 + hoverY);
      ctx.scale(bee.facing, 1);

      // Back wing
      ctx.save();
      ctx.translate(-3, -10);
      ctx.rotate(-0.45 + wingFlap);
      ctx.fillStyle = 'rgba(235, 250, 255, 0.85)';
      ctx.strokeStyle = 'rgba(135, 195, 225, 0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, -7, 8, 12, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Tiny stinger
      ctx.fillStyle = '#4A3321';
      ctx.beginPath();
      ctx.moveTo(-18, 1);
      ctx.lineTo(-24, 2.5);
      ctx.lineTo(-17, 5);
      ctx.closePath();
      ctx.fill();

      // Plump golden body
      ctx.fillStyle = '#FFD147';
      ctx.strokeStyle = '#52361D';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 1, 19, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stripes clipped inside body
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 1, 18.2, 13.2, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#52361D';
      ctx.fillRect(-13, -15, 5.5, 32);
      ctx.fillRect(-3.5, -15, 5.5, 32);
      ctx.restore();

      // Body outline
      ctx.strokeStyle = '#52361D';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 1, 19, 14, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Front wing
      ctx.save();
      ctx.translate(2, -9);
      ctx.rotate(0.15 - wingFlap);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.strokeStyle = 'rgba(135, 195, 225, 0.78)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, -8, 8.5, 12.5, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Cute eye & highlight
      ctx.fillStyle = '#3B2514';
      ctx.beginPath();
      ctx.arc(10.5, -1.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(11.4, -2.5, 1.0, 0, Math.PI * 2);
      ctx.fill();

      // Rosy cheek
      ctx.fillStyle = 'rgba(255, 135, 140, 0.65)';
      ctx.beginPath();
      ctx.ellipse(9.5, 4.5, 3.6, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Smile
      ctx.strokeStyle = '#3B2514';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(12.5, 2.2, 2.6, 0.2, Math.PI * 0.85);
      ctx.stroke();

      // Antennae
      ctx.strokeStyle = '#52361D';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(12, -10);
      ctx.quadraticCurveTo(17, -18, 21, -16);
      ctx.moveTo(8, -11);
      ctx.quadraticCurveTo(11, -19, 15, -19);
      ctx.stroke();
      ctx.fillStyle = '#52361D';
      ctx.beginPath();
      ctx.arc(21, -16, 2, 0, Math.PI * 2);
      ctx.arc(15, -19, 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawMinimap() {
      if (!miniCtx || !isLargeMap()) return;
      const mw = minimapCanvas.width;
      const mh = minimapCanvas.height;
      miniCtx.clearRect(0, 0, mw, mh);

      miniCtx.fillStyle = biome.minimapGround;
      miniCtx.fillRect(0, 0, mw, mh);

      const sx = mw / mapW;
      const sy = mh / mapH;

      // Draw tiny obstacle dots
      miniCtx.fillStyle = biome.minimapObs;
      for (let r = 0; r < mapRows; r++) {
        for (let c = 0; c < mapCols; c++) {
          const t = tiles[r][c];
          if (t === TILE_TREE || t === TILE_BUSH || t === TILE_ROCK) {
            miniCtx.fillRect(c * TILE_SIZE * sx, r * TILE_SIZE * sy, Math.max(2, TILE_SIZE * sx), Math.max(2, TILE_SIZE * sy));
          }
        }
      }

      // Draw remaining active sentence beacons
      nodes.forEach(function (n) {
        if (n.status !== 'active') return;
        const nx = n.x * sx;
        const ny = n.y * sy;
        miniCtx.fillStyle = n.inRange ? '#46B0F0' : '#FFFDF2';
        miniCtx.strokeStyle = '#52361D';
        miniCtx.lineWidth = 1.2;
        miniCtx.beginPath();
        miniCtx.arc(nx, ny, 3.8, 0, Math.PI * 2);
        miniCtx.fill();
        miniCtx.stroke();
      });

      // Viewport frame
      miniCtx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      miniCtx.lineWidth = 1.2;
      miniCtx.strokeRect(
        Math.max(0, camera.x * sx),
        Math.max(0, camera.y * sy),
        Math.min(mw, camera.viewW * sx),
        Math.min(mh, camera.viewH * sy)
      );

      // Bee dot
      miniCtx.fillStyle = '#FFD147';
      miniCtx.strokeStyle = '#3B2514';
      miniCtx.lineWidth = 1.5;
      miniCtx.beginPath();
      miniCtx.arc(bee.x * sx, bee.y * sy, 4.5, 0, Math.PI * 2);
      miniCtx.fill();
      miniCtx.stroke();
    }

    function updateProximity() {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.status !== 'active') {
          n.inRange = false;
          continue;
        }
        // Distance from bee to card bounding box edge
        const halfW = (n.el ? n.el.offsetWidth : n.w) * 0.5;
        const halfH = (n.el ? n.el.offsetHeight : n.h) * 0.5;
        const dx = Math.max(0, Math.abs(bee.x - n.x) - halfW);
        const dy = Math.max(0, Math.abs(bee.y - n.y) - halfH);
        const edgeDist = Math.hypot(dx, dy);
        const nowInRange = edgeDist <= INTERACT_EDGE_DIST;

        if (nowInRange !== n.inRange) {
          n.inRange = nowInRange;
          if (n.el) {
            n.el.classList.toggle('in-range', nowInRange);
          }
        }
      }
    }

    function updateMovement(dt) {
      let vx = 0;
      let vy = 0;

      if (keys.has('ArrowLeft') || keys.has('KeyA')) vx -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) vx += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) vy -= 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) vy += 1;

      if (vx !== 0 || vy !== 0) {
        const len = Math.hypot(vx, vy);
        vx /= len;
        vy /= len;
        tapTarget = null;
      } else if (Math.hypot(joyVec.x, joyVec.y) > 0.1) {
        vx = joyVec.x;
        vy = joyVec.y;
        tapTarget = null;
      } else if (pointerDown) {
        const wx = pointerScreenX + camera.x;
        const wy = pointerScreenY + camera.y;
        const dx = wx - bee.x;
        const dy = wy - bee.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          tapTarget = { x: wx, y: wy };
          vx = dx / dist;
          vy = dy / dist;
        }
      } else if (tapTarget) {
        const dx = tapTarget.x - bee.x;
        const dy = tapTarget.y - bee.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          vx = dx / dist;
          vy = dy / dist;
        } else {
          tapTarget = null;
        }
      }

      // Free flight — zero obstacle collision! Only clamp to map borders
      bee.vx = vx * bee.speed;
      bee.vy = vy * bee.speed;
      bee.x = Math.max(24, Math.min(mapW - 24, bee.x + bee.vx * dt));
      bee.y = Math.max(24, Math.min(mapH - 24, bee.y + bee.vy * dt));

      if (Math.abs(vx) > 0.08) {
        bee.facing = vx >= 0 ? 1 : -1;
      }

      bee.wingPhase += dt * (Math.hypot(vx, vy) > 0.1 ? 1.35 : 0.85);
      bee.bobPhase += dt;

      if (tapRipple) {
        tapRipple.life = Math.max(0, tapRipple.life - dt * 2.2);
        if (tapRipple.life <= 0) tapRipple = null;
      }

      // Smooth camera follow
      const target = computeCameraTarget();
      const lerp = 1 - Math.exp(-8.5 * dt);
      camera.x += (target.x - camera.x) * lerp;
      camera.y += (target.y - camera.y) * lerp;

      // Sync DOM cards layer with camera
      cardsLayer.style.transform = 'translate3d(' + (-camera.x).toFixed(1) + 'px,' + (-camera.y).toFixed(1) + 'px,0)';
    }

    function updateEffects(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 120 * dt;
        p.life -= p.decay * dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = floatTexts.length - 1; i >= 0; i--) {
        const ft = floatTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= 0.78 * dt;
        if (ft.life <= 0) floatTexts.splice(i, 1);
      }
      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i];
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vrot * dt;
        c.life -= dt;
        if (c.life <= 0 || c.y > camera.viewH + 40) confetti.splice(i, 1);
      }
    }

    function render() {
      // 1. Bottom Canvas: Terrain, paths, decors, and fly-over obstacles
      bgCtx.fillStyle = biome.outerBg;
      bgCtx.fillRect(0, 0, camera.viewW, camera.viewH);

      bgCtx.save();
      bgCtx.translate(-camera.x, -camera.y);

      const cStart = Math.max(0, Math.floor(camera.x / TILE_SIZE) - 1);
      const cEnd = Math.min(mapCols - 1, Math.ceil((camera.x + camera.viewW) / TILE_SIZE) + 1);
      const rStart = Math.max(0, Math.floor(camera.y / TILE_SIZE) - 1);
      const rEnd = Math.min(mapRows - 1, Math.ceil((camera.y + camera.viewH) / TILE_SIZE) + 1);

      for (let r = rStart; r <= rEnd; r++) {
        for (let c = cStart; c <= cEnd; c++) {
          const x = c * TILE_SIZE;
          const y = r * TILE_SIZE;
          bgCtx.fillStyle = (r + c) % 2 === 0 ? biome.groundA : biome.groundB;
          bgCtx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          if (tiles[r][c] === TILE_PATH) {
            drawPathTile(bgCtx, biome.id, x, y, TILE_SIZE);
          }
        }
      }

      // Ground decorations
      for (let i = 0; i < decors.length; i++) {
        const d = decors[i];
        if (d.x < camera.x - 20 || d.x > camera.x + camera.viewW + 20 ||
            d.y < camera.y - 20 || d.y > camera.y + camera.viewH + 20) {
          continue;
        }
        drawDecor(bgCtx, biome.id, d);
      }

      // Fly-over scenic obstacles (trees, bushes, rocks)
      for (let r = rStart; r <= rEnd; r++) {
        for (let c = cStart; c <= cEnd; c++) {
          const t = tiles[r][c];
          if (t === TILE_TREE || t === TILE_BUSH || t === TILE_ROCK) {
            drawObstacle(bgCtx, biome.id, t, (c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, c, r, elapsed);
          }
        }
      }

      // Click/tap target ripple on ground
      if (tapRipple) {
        bgCtx.save();
        bgCtx.strokeStyle = 'rgba(255, 252, 230, ' + (tapRipple.life * 0.85).toFixed(2) + ')';
        bgCtx.lineWidth = 2.5;
        bgCtx.beginPath();
        bgCtx.arc(tapRipple.x, tapRipple.y, 10 + (1 - tapRipple.life) * 28, 0, Math.PI * 2);
        bgCtx.stroke();
        bgCtx.restore();
      }

      bgCtx.restore();

      // 2. Top Canvas: Flying Bee, particles, floating text, confetti
      fxCtx.clearRect(0, 0, camera.viewW, camera.viewH);

      drawBee(fxCtx);

      // World-space particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        fxCtx.globalAlpha = Math.max(0, p.life);
        fxCtx.fillStyle = p.color;
        fxCtx.beginPath();
        fxCtx.arc(p.x - camera.x, p.y - camera.y, p.radius, 0, Math.PI * 2);
        fxCtx.fill();
      }
      fxCtx.globalAlpha = 1;

      // World-space floating texts
      fxCtx.textAlign = 'center';
      fxCtx.font = '700 15px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
      for (let i = 0; i < floatTexts.length; i++) {
        const ft = floatTexts[i];
        fxCtx.globalAlpha = Math.max(0, ft.life);
        const tx = ft.x - camera.x;
        const ty = ft.y - camera.y;
        fxCtx.strokeStyle = 'rgba(52, 36, 20, 0.72)';
        fxCtx.lineWidth = 3.5;
        fxCtx.strokeText(ft.text, tx, ty);
        fxCtx.fillStyle = ft.color;
        fxCtx.fillText(ft.text, tx, ty);
      }
      fxCtx.globalAlpha = 1;

      // Screen-space celebration confetti
      for (let i = 0; i < confetti.length; i++) {
        const c = confetti[i];
        fxCtx.save();
        fxCtx.translate(c.x, c.y);
        fxCtx.rotate(c.rot);
        fxCtx.globalAlpha = Math.min(1, c.life);
        fxCtx.fillStyle = c.color;
        fxCtx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        fxCtx.restore();
      }

      drawMinimap();
    }

    function frame(ts) {
      if (destroyed) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      elapsed += dt;

      updateMovement(dt);
      updateProximity();
      updateEffects(dt);
      render();

      rafId = global.requestAnimationFrame(frame);
    }

    // --- Event bindings ---
    function onKeyDown(e) {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        e.code === 'ArrowUp' || e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' || e.code === 'ArrowRight' ||
        e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD'
      ) {
        e.preventDefault();
        keys.add(e.code);
        tapTarget = null;
      }
    }

    function onKeyUp(e) {
      keys.delete(e.code);
    }

    function onBlur() {
      keys.clear();
      pointerDown = false;
      activePointerId = null;
      joyVec = { x: 0, y: 0 };
      joyPointerId = null;
    }

    function onStagePointerDown(e) {
      if (e.target.closest('.flower-btn') || e.target.closest('.speak-btn') || e.target.closest('.hud-control') || e.target.closest('.joystick-base')) {
        return;
      }
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const rect = stageEl.getBoundingClientRect();
      pointerScreenX = e.clientX - rect.left;
      pointerScreenY = e.clientY - rect.top;
      pointerDown = true;
      activePointerId = e.pointerId;
      tapTarget = { x: pointerScreenX + camera.x, y: pointerScreenY + camera.y };
      tapRipple = { x: tapTarget.x, y: tapTarget.y, life: 1.0 };
    }

    function onStagePointerMove(e) {
      if (!pointerDown || e.pointerId !== activePointerId) return;
      const rect = stageEl.getBoundingClientRect();
      pointerScreenX = e.clientX - rect.left;
      pointerScreenY = e.clientY - rect.top;
    }

    function onStagePointerUp(e) {
      if (e.pointerId !== activePointerId) return;
      pointerDown = false;
      activePointerId = null;
    }

    // Virtual joystick for touch devices
    function setupJoystick() {
      if (!joystickEl || !joystickKnob) return;
      const maxR = 34;

      const updateJoy = function (clientX, clientY) {
        const rect = joystickEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        joystickKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
        joyVec = { x: dx / maxR, y: dy / maxR };
      };

      joystickEl.addEventListener('pointerdown', function (e) {
        e.stopPropagation();
        e.preventDefault();
        joyPointerId = e.pointerId;
        try { joystickEl.setPointerCapture(e.pointerId); } catch (_) {}
        updateJoy(e.clientX, e.clientY);
      });

      joystickEl.addEventListener('pointermove', function (e) {
        if (e.pointerId !== joyPointerId) return;
        e.stopPropagation();
        updateJoy(e.clientX, e.clientY);
      });

      const resetJoy = function (e) {
        if (e.pointerId !== joyPointerId) return;
        joyPointerId = null;
        joyVec = { x: 0, y: 0 };
        joystickKnob.style.transform = 'translate(0px, 0px)';
      };
      joystickEl.addEventListener('pointerup', resetJoy);
      joystickEl.addEventListener('pointercancel', resetJoy);
    }

    global.addEventListener('keydown', onKeyDown);
    global.addEventListener('keyup', onKeyUp);
    global.addEventListener('blur', onBlur);
    global.addEventListener('resize', resize);
    stageEl.addEventListener('pointerdown', onStagePointerDown);
    global.addEventListener('pointermove', onStagePointerMove);
    global.addEventListener('pointerup', onStagePointerUp);
    global.addEventListener('pointercancel', onStagePointerUp);
    setupJoystick();

    function loadLevel(rows, biomeId) {
      biome = getBiome(biomeId === 'auto' ? null : biomeId);
      particles = [];
      floatTexts = [];
      confetti = [];
      tapTarget = null;
      tapRipple = null;

      resize();
      const totalCards = rows.reduce(function (acc, r) {
        return acc + (r.correct_text ? 1 : 0) + (r.wrong_text ? 1 : 0);
      }, 0);
      computeMapDimensions(totalCards);
      nodes = scatterNodes(rows);
      generateTerrain(nodes);
      renderDomCards();

      bee.x = mapW * 0.5;
      bee.y = mapH * 0.5;
      bee.facing = 1;
      snapCamera();
      updateMinimapVisibility();
      updateProximity();

      if (!rafId) {
        lastTs = 0;
        rafId = global.requestAnimationFrame(frame);
      }

      return biome;
    }

    function switchBiome(biomeId) {
      const next = getBiome(biomeId);
      biome = next;
      generateTerrain(nodes);
      return biome;
    }

    function getActiveRemainingCount() {
      return nodes.filter(function (n) { return n.status === 'active'; }).length;
    }

    function destroy() {
      destroyed = true;
      if (rafId) global.cancelAnimationFrame(rafId);
      global.removeEventListener('keydown', onKeyDown);
      global.removeEventListener('keyup', onKeyUp);
      global.removeEventListener('blur', onBlur);
      global.removeEventListener('resize', resize);
      stageEl.removeEventListener('pointerdown', onStagePointerDown);
      global.removeEventListener('pointermove', onStagePointerMove);
      global.removeEventListener('pointerup', onStagePointerUp);
      global.removeEventListener('pointercancel', onStagePointerUp);
    }

    return {
      loadLevel: loadLevel,
      switchBiome: switchBiome,
      restoreNode: restoreNode,
      getNodeByUid: getNodeByUid,
      getActiveRemainingCount: getActiveRemainingCount,
      triggerVictoryConfetti: triggerVictoryConfetti,
      destroy: destroy
    };
  }

  CB.MapEngine = {
    BIOMES: BIOMES,
    getBiome: getBiome,
    createMapEngine: createMapEngine
  };
})(window);
