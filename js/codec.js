(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  function bytesToBase64Url(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(str) {
    let b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return new Uint8Array(buf);
    } catch (_) {
      return null;
    }
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('当前浏览器不支持解压该作业链接，请更换新版浏览器打开。');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  /**
   * Encode homework payload into a compact URL-safe token.
   * Compact format: { v: 1, t: title, m: meta, b: biome, r: [[correct, wrong], ...], g?: [1,2,2,...] }
   */
  async function encodeHomework(hw) {
    const rows = hw.rows || [];
    const ids = rows.map(function (row, idx) {
      if (!row.correct_text) return 0;
      return Number.isInteger(row.id) && row.id > 0 ? row.id : (idx + 1);
    });
    const isStrictSeq = ids.every(function (id, idx) { return id === idx + 1; });

    const compact = {
      v: 1,
      t: (hw.title || '看图写话').trim(),
      m: (hw.meta || '').trim(),
      b: hw.biome || 'auto',
      r: rows.map(function (row) {
        return [row.correct_text || '', row.wrong_text || ''];
      })
    };
    if (!isStrictSeq) {
      compact.g = ids;
    }
    if (hw.allowTts === false) {
      compact.s = 0;
    }

    const jsonBytes = new TextEncoder().encode(JSON.stringify(compact));
    const compressed = await deflateRaw(jsonBytes);
    if (compressed && compressed.length < jsonBytes.length) {
      return 'z.' + bytesToBase64Url(compressed);
    }
    return 'u.' + bytesToBase64Url(jsonBytes);
  }

  async function decodeHomework(token) {
    if (!token || typeof token !== 'string') return null;
    const trimmed = token.trim();
    let jsonBytes;
    if (trimmed.indexOf('z.') === 0) {
      const raw = base64UrlToBytes(trimmed.slice(2));
      jsonBytes = await inflateRaw(raw);
    } else if (trimmed.indexOf('u.') === 0) {
      jsonBytes = base64UrlToBytes(trimmed.slice(2));
    } else {
      // Backwards / raw base64url fallback
      jsonBytes = base64UrlToBytes(trimmed);
    }

    const obj = JSON.parse(new TextDecoder().decode(jsonBytes));
    if (!obj || !Array.isArray(obj.r) || obj.r.length === 0) {
      throw new Error('作业数据格式无效');
    }
    const groups = Array.isArray(obj.g) ? obj.g : null;
    return {
      title: obj.t || '看图写话',
      meta: obj.m || '',
      biome: obj.b || 'auto',
      allowTts: obj.s !== 0,
      rows: obj.r.map(function (pair, idx) {
        const correctText = String(pair[0] || '');
        const wrongText = String(pair[1] || '');
        let gId = 0;
        if (correctText) {
          gId = groups && Number.isInteger(groups[idx]) && groups[idx] > 0 ? groups[idx] : (idx + 1);
        }
        return {
          id: gId,
          correct_text: correctText,
          wrong_text: wrongText
        };
      })
    };
  }

  function extractTokenFromLocation() {
    const hash = global.location.hash || '';
    const matchHash = hash.match(/(?:^#|&)data=([^&]+)/);
    if (matchHash && matchHash[1]) {
      return decodeURIComponent(matchHash[1]);
    }
    const params = new URLSearchParams(global.location.search || '');
    const q = params.get('data');
    return q ? q.trim() : null;
  }

  CB.Codec = {
    encodeHomework: encodeHomework,
    decodeHomework: decodeHomework,
    extractTokenFromLocation: extractTokenFromLocation
  };
})(window);
