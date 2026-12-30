/**
 * HagaClic — Generador real de códigos QR (ISO/IEC 18004, modo byte UTF-8, ECC L)
 * Sin dependencias externas, 100% offline y escaneable por cualquier cámara móvil.
 * Soporta versiones 1 a 8 (hasta 192 bytes UTF-8).
 */
(function (global) {
  'use strict';

  // Tablas GF(256) con polinomio primitivo 0x11D
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const msg = new Uint8Array(data.length + ecCount);
    msg.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coef = msg[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          msg[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return msg.slice(data.length);
  }

  // Especificación ISO 18004 nivel L: [version]: { totalData, ecPerBlock, blocks: [numBlocks, dataPerBlock] }
  const VERSION_SPECS = {
    1: { size: 21, totalData: 19, ecPerBlock: 7, groups: [[1, 19]], align: [] },
    2: { size: 25, totalData: 34, ecPerBlock: 10, groups: [[1, 34]], align: [6, 18] },
    3: { size: 29, totalData: 55, ecPerBlock: 15, groups: [[1, 55]], align: [6, 22] },
    4: { size: 33, totalData: 80, ecPerBlock: 20, groups: [[1, 80]], align: [6, 26] },
    5: { size: 37, totalData: 108, ecPerBlock: 26, groups: [[1, 108]], align: [6, 30] },
    6: { size: 41, totalData: 136, ecPerBlock: 18, groups: [[2, 68]], align: [6, 34] },
    7: { size: 45, totalData: 156, ecPerBlock: 20, groups: [[2, 78]], align: [6, 22, 38] },
    8: { size: 49, totalData: 194, ecPerBlock: 24, groups: [[2, 97]], align: [6, 24, 42] },
  };

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }

  function pickVersion(byteLen) {
    for (let v = 1; v <= 8; v++) {
      // Modo byte (4 bits) + longitud (8 bits en V1..V9) + datos + terminador
      const maxBytes = VERSION_SPECS[v].totalData - 2;
      if (byteLen <= maxBytes) return v;
    }
    return null;
  }

  function buildDataCodewords(bytes, spec) {
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Modo byte
    pushBits(bytes.length, 8); // Longitud (V1..V9)
    for (const b of bytes) pushBits(b, 8);

    const maxBits = spec.totalData * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      data.push(byte);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (data.length < spec.totalData) {
      data.push(pads[p & 1]);
      p++;
    }
    return new Uint8Array(data);
  }

  function interleaveBlocks(dataCodewords, spec) {
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [count, len] of spec.groups) {
      for (let i = 0; i < count; i++) {
        const block = dataCodewords.slice(offset, offset + len);
        offset += len;
        dataBlocks.push(block);
        ecBlocks.push(rsEncode(block, spec.ecPerBlock));
      }
    }
    const out = [];
    const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (const b of dataBlocks) if (i < b.length) out.push(b[i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (const e of ecBlocks) if (i < e.length) out.push(e[i]);
    }
    return out;
  }

  function bchFormatBits(maskId) {
    // Nivel L => 01 (2 bits) + maskId (3 bits)
    const data = (0b01 << 3) | maskId;
    let rem = data << 10;
    const poly = 0b10100110111;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0b101010000010010;
  }

  function bchVersionBits(version) {
    let rem = version << 12;
    const poly = 0b1111100100101;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 12);
    }
    return (version << 12) | rem;
  }

  function createMatrix(size) {
    return Array.from({ length: size }, () => new Int8Array(size)); // 0=vacío, 1=oscuro, -1=claro
  }

  function createReserved(size) {
    return Array.from({ length: size }, () => new Uint8Array(size));
  }

  function setModule(mat, res, r, c, dark) {
    mat[r][c] = dark ? 1 : -1;
    res[r][c] = 1;
  }

  function placeFinder(mat, res, top, left, size) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setModule(mat, res, r, c, dark);
      }
    }
  }

  function placeAlignment(mat, res, cr, cc) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        setModule(mat, res, cr + dr, cc + dc, dist !== 1);
      }
    }
  }

  function applyFormat(mat, size, maskId) {
    const bits = bchFormatBits(maskId);
    const getBit = (i) => ((bits >>> i) & 1) === 1;
    // Copia superior-izquierda
    for (let i = 0; i <= 5; i++) mat[8][i] = getBit(i) ? 1 : -1;
    mat[8][7] = getBit(6) ? 1 : -1;
    mat[8][8] = getBit(7) ? 1 : -1;
    mat[7][8] = getBit(8) ? 1 : -1;
    for (let i = 9; i < 15; i++) mat[14 - i][8] = getBit(i) ? 1 : -1;
    // Copia dividida
    for (let i = 0; i < 7; i++) mat[size - 1 - i][8] = getBit(i) ? 1 : -1;
    for (let i = 7; i < 15; i++) mat[8][size - 15 + i] = getBit(i) ? 1 : -1;
  }

  function applyVersionInfo(mat, res, size, version) {
    if (version < 7) return;
    const bits = bchVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setModule(mat, res, b, a, dark);
      setModule(mat, res, a, b, dark);
    }
  }

  function maskCondition(maskId, r, c) {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function penaltyScore(mat, size) {
    let score = 0;
    const isDark = (r, c) => mat[r][c] === 1;

    // Regla 1: rachas horizontales y verticales
    for (let r = 0; r < size; r++) {
      let runLen = 1;
      for (let c = 1; c < size; c++) {
        if (isDark(r, c) === isDark(r, c - 1)) {
          runLen++;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else runLen = 1;
      }
    }
    for (let c = 0; c < size; c++) {
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        if (isDark(r, c) === isDark(r - 1, c)) {
          runLen++;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else runLen = 1;
      }
    }
    // Regla 2: bloques 2x2
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const d = isDark(r, c);
        if (d === isDark(r, c + 1) && d === isDark(r + 1, c) && d === isDark(r + 1, c + 1)) {
          score += 3;
        }
      }
    }
    // Regla 4: proporción de módulos oscuros
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) if (isDark(r, c)) darkCount++;
    }
    const pct = (darkCount * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function encodeQR(text) {
    const bytes = utf8Bytes(String(text || ''));
    const version = pickVersion(bytes.length);
    if (!version) return null;
    const spec = VERSION_SPECS[version];
    const size = spec.size;

    const baseMat = createMatrix(size);
    const res = createReserved(size);

    placeFinder(baseMat, res, 0, 0, size);
    placeFinder(baseMat, res, 0, size - 7, size);
    placeFinder(baseMat, res, size - 7, 0, size);

    // Patrones de sincronización
    for (let i = 8; i < size - 8; i++) {
      setModule(baseMat, res, 6, i, i % 2 === 0);
      setModule(baseMat, res, i, 6, i % 2 === 0);
    }

    // Patrones de alineación
    for (const r of spec.align) {
      for (const c of spec.align) {
        if (res[r][c]) continue;
        placeAlignment(baseMat, res, r, c);
      }
    }

    // Módulo oscuro fijo
    setModule(baseMat, res, 4 * version + 9, 8, true);

    // Reservar zonas de información de formato
    for (let i = 0; i < 9; i++) {
      res[8][i] = 1;
      res[i][8] = 1;
    }
    for (let i = 0; i < 8; i++) {
      res[8][size - 1 - i] = 1;
      res[size - 1 - i][8] = 1;
    }

    applyVersionInfo(baseMat, res, size, version);

    const dataCw = buildDataCodewords(bytes, spec);
    const stream = interleaveBlocks(dataCw, spec);
    const totalBits = stream.length * 8;

    let bestMat = null;
    let bestPenalty = Infinity;

    for (let mask = 0; mask < 8; mask++) {
      const mat = baseMat.map((row) => Int8Array.from(row));
      let bitIdx = 0;
      let upward = true;

      for (let col = size - 1; col > 0; col -= 2) {
        if (col === 6) col -= 1;
        for (let step = 0; step < size; step++) {
          const row = upward ? size - 1 - step : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = col - dx;
            if (res[row][c]) continue;
            let dark = false;
            if (bitIdx < totalBits) {
              const byteVal = stream[bitIdx >>> 3];
              dark = ((byteVal >>> (7 - (bitIdx & 7))) & 1) === 1;
              bitIdx++;
            }
            if (maskCondition(mask, row, c)) dark = !dark;
            mat[row][c] = dark ? 1 : -1;
          }
        }
        upward = !upward;
      }

      applyFormat(mat, size, mask);
      const p = penaltyScore(mat, size);
      if (p < bestPenalty) {
        bestPenalty = p;
        bestMat = mat;
      }
    }

    return { matrix: bestMat, size, version };
  }

  function renderQRToCanvas(canvas, text, options) {
    if (!canvas) return false;
    const opts = options || {};
    const displaySize = opts.size || 168;
    const fg = opts.fg || '#13222E';
    const bg = opts.bg || '#FFFFFF';
    const qr = encodeQR(text);
    if (!qr) return false;

    const quiet = 4;
    const modules = qr.size + quiet * 2;
    const scale = Math.max(1, Math.floor((displaySize * (window.devicePixelRatio || 1)) / modules));
    const px = modules * scale;

    canvas.width = px;
    canvas.height = px;
    canvas.style.width = displaySize + 'px';
    canvas.style.height = displaySize + 'px';

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = fg;

    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.matrix[r][c] === 1) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
    return true;
  }

  global.HagaClicQR = { encodeQR, renderQRToCanvas };
})(typeof window !== 'undefined' ? window : globalThis);
