(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  const inputTitle = document.getElementById('input-title');
  const inputMeta = document.getElementById('input-meta');
  const selectBiome = document.getElementById('select-biome');
  const selectTts = document.getElementById('select-tts');
  const btnDownloadTpl = document.getElementById('btn-download-tpl');
  const inputCsvFile = document.getElementById('input-csv-file');
  const btnLoadSample = document.getElementById('btn-load-sample');
  const csvEditor = document.getElementById('csv-editor');
  const validationBox = document.getElementById('validation-box');
  const previewWrap = document.getElementById('preview-wrap');
  const btnGenerate = document.getElementById('btn-generate');
  const shareResult = document.getElementById('share-result');
  const shareUrlInput = document.getElementById('share-url-input');
  const btnCopyLink = document.getElementById('btn-copy-link');
  const btnOpenPreview = document.getElementById('btn-open-preview');
  const linkStats = document.getElementById('link-stats');
  const qrContainer = document.getElementById('qr-container');

  let lastParsed = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function validateAndRenderPreview() {
    const text = csvEditor.value;
    if (!text.trim()) {
      lastParsed = null;
      validationBox.className = 'validation-box hidden';
      previewWrap.className = 'preview-table-wrap hidden';
      shareResult.classList.add('hidden');
      return;
    }

    const res = CB.CsvParser.parseAndValidate(text);
    lastParsed = res;

    if (!res.ok) {
      validationBox.className = 'validation-box is-error';
      validationBox.innerHTML =
        '<strong>发现格式错误，请修正后再生成链接：</strong><ul>' +
        res.errors.map(function (e) { return '<li>' + escapeHtml(e) + '</li>'; }).join('') +
        '</ul>';
      previewWrap.className = 'preview-table-wrap hidden';
      shareResult.classList.add('hidden');
      return;
    }

    const idCounts = res.idCounts || {};
    const parallelGroupCount = Object.keys(idCounts).filter(function (k) { return idCounts[k] > 1; }).length;
    const parallelText = parallelGroupCount > 0 ? '，含 ' + parallelGroupCount + ' 组并列可互换句' : '';
    const summaryText = res.correctCount + ' 条正确句 + ' + res.wrongCount + ' 条干扰句，地图共 ' + res.totalCards + ' 张卡片' + parallelText;

    if (res.warnings.length > 0) {
      validationBox.className = 'validation-box is-warn';
      validationBox.innerHTML =
        '<strong>校验通过（' + summaryText + '），但有如下提示：</strong><ul>' +
        res.warnings.map(function (w) { return '<li>' + escapeHtml(w) + '</li>'; }).join('') +
        '</ul>';
    } else {
      validationBox.className = 'validation-box is-ok';
      validationBox.textContent = '✅ 校验通过！共解析 ' + summaryText + '。';
    }

    // Render preview table
    const rowsHtml = res.rows.map(function (r) {
      const hasCorrect = !!r.correct_text;
      const isParallel = hasCorrect && (idCounts[r.id] || 0) > 1;
      const idCell = hasCorrect
        ? r.id + (isParallel ? '<span class="parallel-badge">并列</span>' : '')
        : '<span class="distractor-only-badge">纯干扰</span>';
      const correctCell = r.correct_text
        ? escapeHtml(r.correct_text)
        : '<span class="cell-empty">（无）</span>';
      const wrongCell = r.wrong_text
        ? escapeHtml(r.wrong_text)
        : '<span class="cell-empty">（无）</span>';
      return (
        '<tr>' +
        '<td class="col-id">' + idCell + '</td>' +
        '<td>' + correctCell + '</td>' +
        '<td>' + wrongCell + '</td>' +
        '</tr>'
      );
    }).join('');

    previewWrap.className = 'preview-table-wrap';
    previewWrap.innerHTML =
      '<table class="preview-table">' +
      '<thead><tr><th>序号</th><th>正确句段（蓝花采集）</th><th>干扰句段（红花消除）</th></tr></thead>' +
      '<tbody>' + rowsHtml + '</tbody>' +
      '</table>';
  }

  function renderQrCode(url) {
    qrContainer.innerHTML = '';
    if (typeof global.qrcode !== 'function') {
      qrContainer.innerHTML = '<div style="width:160px;padding:18px;font-size:0.8rem;color:#7A6046;">离线模式暂无法生成二维码，请直接复制左侧链接分享。</div>';
      return;
    }
    try {
      const qr = global.qrcode(0, 'L');
      qr.addData(url);
      qr.make();
      qrContainer.innerHTML = qr.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
      const svg = qrContainer.querySelector('svg');
      if (svg) {
        svg.style.width = '168px';
        svg.style.height = '168px';
      }
    } catch (err) {
      qrContainer.innerHTML = '<div style="width:160px;padding:16px;font-size:0.8rem;color:#A12A2A;">链接较长超出二维码容量，请直接复制左侧链接分享给学生。</div>';
    }
  }

  btnDownloadTpl.addEventListener('click', function () {
    CB.CsvParser.downloadTemplateCsv('CompoBee_模板.csv');
  });

  btnLoadSample.addEventListener('click', function () {
    inputTitle.value = '春游';
    inputMeta.value = '请结合老师展示的《春游》图片完成作文';
    csvEditor.value = CB.CsvParser.generateTemplateCsv();
    validateAndRenderPreview();
  });

  inputCsvFile.addEventListener('change', function (e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      csvEditor.value = String(reader.result || '');
      if (!inputTitle.value.trim()) {
        inputTitle.value = file.name.replace(/\.csv$/i, '');
      }
      validateAndRenderPreview();
    };
    reader.readAsText(file, 'UTF-8');
    inputCsvFile.value = '';
  });

  csvEditor.addEventListener('input', validateAndRenderPreview);

  btnGenerate.addEventListener('click', async function () {
    validateAndRenderPreview();
    if (!lastParsed || !lastParsed.ok) {
      validationBox.className = 'validation-box is-error';
      if (!validationBox.textContent.trim()) {
        validationBox.textContent = '请先导入或填写符合格式的 CSV 句子数据。';
      }
      return;
    }

    const allowTts = !selectTts || selectTts.value !== '0';
    const hw = {
      title: (inputTitle.value || '').trim() || '看图写话',
      meta: (inputMeta.value || '').trim(),
      biome: selectBiome.value || 'auto',
      allowTts: allowTts,
      rows: lastParsed.rows
    };

    try {
      const token = await CB.Codec.encodeHomework(hw);
      const studentUrl = new URL('./index.html', global.location.href);
      studentUrl.hash = 'data=' + token;
      const finalUrl = studentUrl.toString();

      shareUrlInput.value = finalUrl;
      btnOpenPreview.href = finalUrl;
      const ttsLabel = allowTts ? '允许朗读' : '禁止朗读';
      linkStats.textContent = '链接长度：' + finalUrl.length + ' 字符 · 含 ' + lastParsed.correctCount + ' 条正确句、' + lastParsed.wrongCount + ' 条干扰句 · ' + ttsLabel + '（纯静态压缩，永久有效）';
      shareResult.classList.remove('hidden');
      renderQrCode(finalUrl);
    } catch (err) {
      validationBox.className = 'validation-box is-error';
      validationBox.textContent = '生成链接失败：' + (err && err.message ? err.message : String(err));
    }
  });

  btnCopyLink.addEventListener('click', async function () {
    const url = shareUrlInput.value;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      btnCopyLink.textContent = '✅ 已复制';
      setTimeout(function () { btnCopyLink.textContent = '📋 复制链接'; }, 1600);
    } catch (_) {
      shareUrlInput.select();
      document.execCommand('copy');
      btnCopyLink.textContent = '✅ 已复制';
      setTimeout(function () { btnCopyLink.textContent = '📋 复制链接'; }, 1600);
    }
  });

  // Pre-fill sample on initial load for immediate usability
  csvEditor.value = CB.CsvParser.generateTemplateCsv();
  validateAndRenderPreview();
})(window);
