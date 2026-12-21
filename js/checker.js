(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  /**
   * Evaluate collected cards in the hive panel against the expected correct sentences.
   * Supports parallel/interchangeable sentences that share the same `id` (order group).
   *
   * @param {Array} hiveItems - [{ uid, pairId, isCorrect, text }]
   * @param {Array<number>|number} expectedSpec - array of expected row IDs (e.g. [1,2,2,3,3,4]) or total count N
   */
  function evaluate(hiveItems, expectedSpec) {
    const items = hiveItems || [];
    let expectedOrderSeq;
    if (Array.isArray(expectedSpec)) {
      expectedOrderSeq = expectedSpec.slice().sort(function (a, b) { return a - b; });
    } else {
      const n = Number(expectedSpec) || 0;
      expectedOrderSeq = [];
      for (let k = 1; k <= n; k++) expectedOrderSeq.push(k);
    }
    const totalExpected = expectedOrderSeq.length;

    const wrongUids = [];
    const lockedUids = [];

    for (let i = 0; i < items.length; i++) {
      if (!items[i].isCorrect) {
        wrongUids.push(items[i].uid);
      }
    }

    // 1. Check empty
    if (items.length === 0) {
      return {
        status: 'empty',
        perfect: false,
        title: '蜂巢还是空的哦',
        message: '控制小蜜蜂飞到句子旁边，点击蓝花就能采集好句子啦！',
        wrongUids: [],
        lockedUids: []
      };
    }

    // 2. Check distractors first (do not reveal order while distractors exist)
    if (wrongUids.length > 0) {
      const missing = Math.max(0, totalExpected - (items.length - wrongUids.length));
      const extraHint = missing > 0 ? ' 另外，地图上还有符合图意的句子没找到哦。' : '';
      return {
        status: 'has_wrong',
        perfect: false,
        title: '发现不符合图意的句子',
        message: '标红的句子好像和老师展示的图片对不上哦，可以点击卡片右上角的“×”移出。' + extraHint,
        wrongUids: wrongUids,
        lockedUids: []
      };
    }

    // 3. All collected sentences are valid, check count
    if (items.length < totalExpected) {
      const missingCount = totalExpected - items.length;
      return {
        status: 'incomplete',
        perfect: false,
        title: '还差 ' + missingCount + ' 句好句子',
        message: '目前已选的句子都符合图意！地图上好像还有 ' + missingCount + ' 句符合图意的句子没找到哦。',
        wrongUids: [],
        lockedUids: []
      };
    }

    // 4. All N correct sentences are present; verify order against expectedOrderSeq
    // Sentences sharing the same `id` can appear in any order within their contiguous group!
    let allInOrder = true;
    for (let i = 0; i < items.length; i++) {
      if (items[i].pairId === expectedOrderSeq[i]) {
        lockedUids.push(items[i].uid);
      } else {
        allInOrder = false;
      }
    }

    if (allInOrder && items.length === totalExpected) {
      return {
        status: 'perfect',
        perfect: true,
        title: '酿蜜成功！满分作文',
        message: '太棒了！你找齐了所有符合图意的句子，而且顺序完全通顺！',
        wrongUids: [],
        lockedUids: lockedUids
      };
    }

    const orderHint = lockedUids.length > 0
      ? '句子都找对了！绿色标记的句子已经在正确位置，请再调整其他句子的先后顺序吧！'
      : '句子都找对了！试着上下拖拽卡片，调整一下句子的先后顺序吧！';

    return {
      status: 'wrong_order',
      perfect: false,
      title: '顺序还可以再理顺哦',
      message: orderHint,
      wrongUids: [],
      lockedUids: lockedUids
    };
  }

  CB.Checker = {
    evaluate: evaluate
  };
})(window);
