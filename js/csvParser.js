(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  const DEFAULT_SAMPLE = {
    title: '春游（示例关卡）',
    meta: '请观察老师展示的图片，找出符合图意的句子并排好顺序',
    biome: 'meadow',
    rows: [
      { id: 1, correct_text: '一个风和日丽的周末早上，小明和小红一起去公园春游。', wrong_text: '一个乌云密布的冬夜，小明和小红一起去公园春游。' },
      { id: 2, correct_text: '嫩绿的草地上开满了五颜六色的小野花。', wrong_text: '光秃秃的雪地上结满了厚厚的冰块。' },
      { id: 3, correct_text: '几只勤劳的小蜜蜂正在花丛间快乐地采蜜。', wrong_text: '几只凶猛的大鲨鱼正在草地上快乐地采蜜。' },
      { id: 4, correct_text: '小红拿着画板，认真地画下美丽的春景。', wrong_text: '小红闭着眼睛，躺在泥坑里呼呼大睡。' },
      { id: 5, correct_text: '小明把彩色风筝放上了蓝蓝的天空。', wrong_text: '小明把厚重的棉被挂在了池塘的水底。' },
      { id: 6, correct_text: '他们欢声笑语，度过了开心又难忘的一天。', wrong_text: '他们垂头丧气，觉得今天无聊透了。' }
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
    const seenIds = new Set();

    for (let i = startIdx; i < raw.length; i++) {
      const lineNo = i + 1;
      const cols = raw[i];
      if (cols.length < 3) {
        errors.push('第 ' + lineNo + ' 行列数不足 3 列（需要 id, correct_text, wrong_text）。');
        continue;
      }

      const idRaw = cols[0];
      const idNum = Number(idRaw);
      const correctText = (cols[1] || '').trim();
      const wrongText = (cols[2] || '').trim();

      if (!Number.isInteger(idNum) || idNum <= 0) {
        errors.push('第 ' + lineNo + ' 行的序号 "' + idRaw + '" 必须是正整数。');
      } else if (seenIds.has(idNum)) {
        errors.push('第 ' + lineNo + ' 行的序号 ' + idNum + ' 重复了。');
      } else {
        seenIds.add(idNum);
      }

      if (!correctText) {
        errors.push('第 ' + lineNo + ' 行的正确句段（correct_text）为空。');
      }
      if (!wrongText) {
        errors.push('第 ' + lineNo + ' 行的干扰句段（wrong_text）为空。');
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
        correct_text: correctText,
        wrong_text: wrongText
      });
    }

    if (parsed.length < 2) {
      errors.push('至少需要 2 组句子才能构成排序关卡。');
    } else if (parsed.length > 20) {
      warnings.push('当前共有 ' + parsed.length + ' 组句子（地图上共 ' + (parsed.length * 2) + ' 张卡片），建议控制在 12 组以内，体验最佳。');
    }

    // Check consecutive 1..N
    if (errors.length === 0) {
      parsed.sort(function (a, b) { return a.id - b.id; });
      for (let i = 0; i < parsed.length; i++) {
        if (parsed[i].id !== i + 1) {
          errors.push('序号不连续：期望序号 ' + (i + 1) + '，但读取到了 ' + parsed[i].id + '。请使用从 1 开始的连续正整数。');
          break;
        }
      }
    }

    return {
      ok: errors.length === 0,
      rows: parsed,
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
      lines.push(
        [
          r.id != null ? r.id : idx + 1,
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
