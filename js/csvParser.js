(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  const DEFAULT_SAMPLE = {
    title: '春游（示例关卡）',
    meta: '找出符合图意的句子并排好顺序',
    biome: 'meadow',
    rows: [
      { id: 1, correct_text: '一个风和日丽的早上，', wrong_text: '一个乌云密布的冬夜，' },
      { id: 2, correct_text: '小明和小红一起去公园春游。', wrong_text: '小明和小红一起去沙漠探险。' },
      { id: 3, correct_text: '嫩绿的草地上开满了野花，', wrong_text: '光秃秃的地上结满了冰块，' },
      { id: 3, correct_text: '勤劳的小蜜蜂在花丛间采蜜，', wrong_text: '凶猛的大鲨鱼在草地上采蜜，' },
      { id: 4, correct_text: '春天的景色真美啊！', wrong_text: '' },
      { id: 5, correct_text: '小红拿着画板认真写生，', wrong_text: '小红躺在泥坑里呼呼大睡，' },
      { id: 5, correct_text: '小明高高放起彩色风筝，', wrong_text: '小明把棉被挂进了池塘里，' },
      { id: 6, correct_text: '他们度过了开心的一天。', wrong_text: '他们觉得今天无聊透了。' },
      { id: 0, correct_text: '', wrong_text: '天上突然下起了鹅毛大雪。' }
    ]
  };

  /**
   * RFC 4180 compliant CSV parser supporting UTF-8 BOM, CRLF/LF, and quoted fields.
   */
  function parseRawCsv(text) {
    const cleaned = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (inQuotes) {
        if (ch === '"') {
          if (cleaned[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r') {
          if (cleaned[i + 1] === '\n') i++;
          row.push(field.trim());
          if (row.some(function (c) { return c !== ''; })) {
            rows.push(row);
          }
          row = [];
          field = '';
        } else if (ch === '\n') {
          row.push(field.trim());
          if (row.some(function (c) { return c !== ''; })) {
            rows.push(row);
          }
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some(function (c) { return c !== ''; })) {
      rows.push(row);
    }
    return rows;
  }

  function isHeaderRow(row) {
    if (!row || row.length < 3) return false;
    const c0 = row[0].toLowerCase();
    return c0 === 'id' || c0 === '序号' || c0 === '编号' || isNaN(Number(c0));
  }

  function parseAndValidate(csvText) {
    const errors = [];
    const warnings = [];
    const raw = parseRawCsv(csvText);

    if (raw.length === 0) {
      return { ok: false, rows: [], errors: ['CSV 内容为空，请检查文件。'], warnings: [] };
    }

    let startIdx = 0;
    if (isHeaderRow(raw[0])) {
      startIdx = 1;
    }

    const parsed = [];
    const idCounts = {};

    for (let i = startIdx; i < raw.length; i++) {
      const lineNo = i + 1;
      const cols = raw[i];
      if (cols.length < 2) {
        errors.push('第 ' + lineNo + ' 行列数不足（需要 id, correct_text, wrong_text，可留空其中一列）。');
        continue;
      }

      const idRaw = (cols[0] || '').trim();
      const correctText = (cols[1] || '').trim();
      const wrongText = (cols[2] || '').trim();

      if (!correctText && !wrongText) {
        errors.push('第 ' + lineNo + ' 行的正确句段与干扰句段不能同时为空。');
        continue;
      }

      let idNum = 0;
      if (correctText) {
        const parsedId = Number(idRaw);
        if (!idRaw || !Number.isInteger(parsedId) || parsedId <= 0) {
          errors.push('第 ' + lineNo + ' 行包含正确句段，序号 "' + idRaw + '" 必须是正整数。');
        } else {
          idNum = parsedId;
          idCounts[idNum] = (idCounts[idNum] || 0) + 1;
        }
      } else if (idRaw) {
        // Pure distractor row: allow blank id, or optional integer id (ignored for essay ordering)
        const parsedId = Number(idRaw);
        if (!Number.isInteger(parsedId) || parsedId < 0) {
          errors.push('第 ' + lineNo + ' 行为纯干扰句，序号请留空或填非负整数。');
        }
      }

      if (correctText && wrongText && correctText === wrongText) {
        errors.push('第 ' + lineNo + ' 行的正确句段与干扰句段完全相同。');
      }

      if (correctText.length > 40) {
        warnings.push('第 ' + lineNo + ' 行正确句段超过 40 字（当前 ' + correctText.length + ' 字），建议精简以保证卡片可读性。');
      }
      if (wrongText.length > 40) {
        warnings.push('第 ' + lineNo + ' 行干扰句段超过 40 字（当前 ' + wrongText.length + ' 字），建议精简以保证卡片可读性。');
      }

      parsed.push({
        id: idNum,
        _origIdx: parsed.length,
        correct_text: correctText,
        wrong_text: wrongText
      });
    }

    const correctCount = parsed.filter(function (r) { return !!r.correct_text; }).length;
    const wrongCount = parsed.filter(function (r) { return !!r.wrong_text; }).length;
    const totalCards = correctCount + wrongCount;

    if (correctCount < 2) {
      errors.push('至少需要 2 条正确句段才能构成排序关卡。');
    } else if (totalCards > 40) {
      warnings.push('当前地图共有 ' + totalCards + ' 张句子卡片，建议控制在 24 张以内，体验最佳。');
    }

    // Check consecutive unique IDs 1..K across rows that have correct_text
    if (errors.length === 0) {
      parsed.sort(function (a, b) {
        // Put pure-distractor rows (id === 0) after ordered rows, preserving original order within same group
        const aKey = a.correct_text ? a.id : Number.MAX_SAFE_INTEGER;
        const bKey = b.correct_text ? b.id : Number.MAX_SAFE_INTEGER;
        return aKey !== bKey ? aKey - bKey : a._origIdx - b._origIdx;
      });
      const uniqueIds = Object.keys(idCounts).map(Number).sort(function (a, b) { return a - b; });
      for (let i = 0; i < uniqueIds.length; i++) {
        if (uniqueIds[i] !== i + 1) {
          errors.push('正确句的序号层级不连续：期望序号 ' + (i + 1) + '，但读取到了 ' + uniqueIds[i] + '。请使用从 1 开始的连续正整数（并列可互换的句子可填相同序号）。');
          break;
        }
      }
    }

    const cleanRows = parsed.map(function (r) {
      return {
        id: r.correct_text ? r.id : 0,
        correct_text: r.correct_text,
        wrong_text: r.wrong_text
      };
    });

    return {
      ok: errors.length === 0,
      rows: cleanRows,
      idCounts: idCounts,
      correctCount: correctCount,
      wrongCount: wrongCount,
      totalCards: totalCards,
      errors: errors,
      warnings: warnings
    };
  }

  function escapeCsvField(str) {
    const s = String(str == null ? '' : str);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function rowsToCsv(rows) {
    const lines = ['id,correct_text,wrong_text'];
    (rows || []).forEach(function (r, idx) {
      const idStr = r.correct_text ? (r.id > 0 ? String(r.id) : String(idx + 1)) : '';
      lines.push(
        [
          idStr,
          escapeCsvField(r.correct_text),
          escapeCsvField(r.wrong_text)
        ].join(',')
      );
    });
    return lines.join('\r\n') + '\r\n';
  }

  function generateTemplateCsv() {
    return rowsToCsv(DEFAULT_SAMPLE.rows);
  }

  function downloadTemplateCsv(filename) {
    const csv = '\uFEFF' + generateTemplateCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'CompoBee_模板.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  CB.CsvParser = {
    DEFAULT_SAMPLE: DEFAULT_SAMPLE,
    parseRawCsv: parseRawCsv,
    parseAndValidate: parseAndValidate,
    rowsToCsv: rowsToCsv,
    generateTemplateCsv: generateTemplateCsv,
    downloadTemplateCsv: downloadTemplateCsv
  };
})(window);
