/**
 * HagaClic — Generador autónomo de cartas oficiales en PDF 1.4 en el cliente.
 * Permite descargar PDFs legales A4 de alta calidad incluso en despliegues
 * estáticos (Cloudflare Pages / GitHub Pages) sin depender del servidor Python.
 *
 * Codificación WinAnsiEncoding con soporte completo para acentos y caracteres españoles
 * (áéíóúñüÁÉÍÓÚÑÜ¿¡€«»–—•).
 */
(function (global) {
  'use strict';

  const WINANSI_MAP = {
    '\u20ac': 0x80, // €
    '\u201a': 0x82,
    '\u201e': 0x84,
    '\u2026': 0x85, // …
    '\u2030': 0x89,
    '\u2018': 0x91, // ‘
    '\u2019': 0x92, // ’
    '\u201c': 0x93, // “
    '\u201d': 0x94, // ”
    '\u2022': 0x95, // •
    '\u2013': 0x96, // –
    '\u2014': 0x97, // —
  };

  function toWinAnsiBytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const code = str.charCodeAt(i);
      if (code >= 32 && code <= 126) out.push(code);
      else if (code >= 160 && code <= 255) out.push(code);
      else if (WINANSI_MAP[ch] !== undefined) out.push(WINANSI_MAP[ch]);
      else if (ch === '\t') out.push(32);
    }
    return out;
  }

  function escapePdfString(str) {
    const bytes = toWinAnsiBytes(str);
    let escaped = '';
    for (const b of bytes) {
      if (b === 0x28 || b === 0x29 || b === 0x5c) {
        escaped += '\\' + String.fromCharCode(b);
      } else if (b >= 32 && b <= 126) {
        escaped += String.fromCharCode(b);
      } else {
        escaped += '\\' + b.toString(8).padStart(3, '0');
      }
    }
    return escaped;
  }

  function cleanText(val, maxLen, preserveNewlines) {
    if (val === null || val === undefined) return '';
    let s = String(val).trim();
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    if (preserveNewlines) {
      return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n{3,}/g, '\n\n');
    }
    return s.replace(/\s+/g, ' ');
  }

  // Estimación conservadora de ancho de carácter para Helvetica (proporción sobre fontSize)
  function estWidth(text, size, bold) {
    let w = 0;
    const factor = bold ? 1.04 : 1.0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if ('iljtI.,:;!| '.includes(ch)) w += 0.27;
      else if ('fkr()-[]{}\\/"'.includes(ch)) w += 0.34;
      else if ('mwMW@%€'.includes(ch)) w += 0.82;
      else if (ch >= 'A' && ch <= 'Z') w += 0.66;
      else w += 0.52;
    }
    return w * size * factor;
  }

  function wrapLines(text, maxWidth, fontSize, bold) {
    const paragraphs = String(text || '').split('\n');
    const result = [];
    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) {
        result.push('');
        continue;
      }
      const words = trimmed.split(/\s+/);
      let line = '';
      for (const word of words) {
        const candidate = line ? line + ' ' + word : word;
        if (estWidth(candidate, fontSize, bold) <= maxWidth) {
          line = candidate;
        } else {
          if (line) result.push(line);
          if (estWidth(word, fontSize, bold) > maxWidth) {
            // Partir palabras excesivamente largas
            let chunk = '';
            for (const ch of word) {
              if (estWidth(chunk + ch, fontSize, bold) > maxWidth && chunk) {
                result.push(chunk);
                chunk = ch;
              } else chunk += ch;
            }
            line = chunk;
          } else {
            line = word;
          }
        }
      }
      if (line) result.push(line);
    }
    return result;
  }

  function buildLetterContent(templateType, data) {
    const solNombre = cleanText(data.solicitante_nombre || 'N/D', 140);
    const solNif = cleanText(data.solicitante_nif || 'N/D', 30);
    const solDir = cleanText(data.solicitante_direccion || 'N/D', 240);
    const solTel = cleanText(data.solicitante_telefono || 'N/D', 40);
    const solEmail = cleanText(data.solicitante_email || 'N/D', 120);
    const desNombre = cleanText(data.destinatario_nombre || 'N/D', 160);
    const desCif = cleanText(data.destinatario_cif, 30);
    const desDir = cleanText(data.destinatario_direccion || 'Servicio de Atención al Cliente', 240);
    const ref = cleanText(data.referencia_contrato, 200);
    const fechaHecho = cleanText(data.fecha_hecho, 80);
    const cuantia = cleanText(data.cuantia, 40);
    const exp = cleanText(data.explicacion_hechos, 4000, true);
    const ciudad = cleanText(data.ciudad_firma || 'España', 80);
    const fechaHoy = cleanText(data.fecha_carta || new Date().toLocaleDateString('es-ES'), 40);

    let kicker, title, asunto, sections;

    if (templateType === 'baja_suministro') {
      kicker = 'ESCRITO EXTRAJUDICIAL · RD 899/2009 Y TRLGDCU ART. 68';
      title = 'COMUNICACIÓN FORMAL DE RESOLUCIÓN CONTRACTUAL Y BAJA DE SERVICIO';
      asunto = 'ASUNTO: Solicitud fehaciente de baja definitiva de servicio / suministro y cese de facturación.' + (ref ? ' Contrato/Ref.: ' + ref : '');
      sections = [
        { type: 'p', text: `Por medio del presente escrito, yo, ${solNombre}, con documento ${solNif}, en mi condición de titular del contrato suscrito con su entidad${ref ? ' bajo la referencia ' + ref : ''}${fechaHecho ? ' con fecha solicitada de baja ' + fechaHecho : ''}, comparezco y comunico formalmente mi voluntad irrevocable de causar BAJA DEFINITIVA en el servicio contratado.` },
        { type: 'h', text: 'FUNDAMENTOS JURÍDICOS Y NORMATIVA DE APLICACIÓN' },
        { type: 'cite', text: 'Esta solicitud se ampara en el artículo 68 del RDL 1/2007 (TRLGDCU), así como en el artículo 7 del RD 899/2009 (Carta de derechos del usuario de comunicaciones electrónicas) y legislación sectorial energética. La normativa garantiza el derecho a darse de baja por el mismo canal de contratación, siendo efectiva en un plazo máximo de dos (2) días hábiles en telecomunicaciones.' },
      ];
      if (exp) sections.push({ type: 'h', text: 'MOTIVACIÓN Y DETALLES' }, { type: 'p', text: exp });
      sections.push(
        { type: 'h', text: 'POR TODO ELLO, SOLICITO Y REQUIERO' },
        { type: 'p', text: '1. Que se tramite de forma inmediata la baja definitiva del contrato referenciado dentro del plazo legal.' },
        { type: 'p', text: '2. El cese inmediato de cuotas periódicas y facturación ordinaria tras dicho plazo legal.' },
        { type: 'p', text: '3. Indicación por escrito del punto y modo de devolución sin coste de los equipos cedidos (routers o terminales), en su caso.' },
        { type: 'p', text: '4. Remisión del comprobante o número de referencia fehaciente que acredite la baja.' },
        { type: 'p', text: 'Advierto que el mantenimiento de cargos indebidos o la inclusión en ficheros de solvencia patrimonial motivará reclamaciones ante Consumo, Usuarios Teleco y la AEPD.' }
      );
    } else if (templateType === 'reclamar_fianza') {
      kicker = 'REQUERIMIENTO LEGAL · ARTÍCULO 36.4 DE LA LAU';
      title = 'REQUERIMIENTO FEHACIENTE DE DEVOLUCIÓN DE FIANZA DE ARRENDAMIENTO';
      asunto = 'ASUNTO: Reclamación extrajudicial previa de devolución de fianza legal (Art. 36.4 LAU).' + (ref ? ' Inmueble: ' + ref : '');
      sections = [
        { type: 'p', text: `Por medio del presente escrito, yo, ${solNombre}, con documento ${solNif}, en mi condición de anterior arrendatario del inmueble sito en ${ref || 'la vivienda arrendada'}, le REQUIERO la devolución íntegra de la fianza legal depositada${cuantia ? ', por importe de ' + cuantia + ' €' : ''}.` },
        { type: 'h', text: 'HECHOS Y FUNDAMENTO JURÍDICO' },
        { type: 'p', text: (fechaHecho ? `Con fecha ${fechaHecho} ` : 'Habiéndose producido ') + 'la resolución del arrendamiento y la entrega efectiva de las llaves, la vivienda quedó desocupada, en debidas condiciones de conservación y con las rentas y suministros liquidados hasta dicha fecha.' },
        { type: 'cite', text: 'Artículo 36.4 de la Ley 29/1994 (LAU): «El saldo de la fianza en metálico que deba ser restituido al arrendatario al final del arriendo, devengará el interés legal, transcurrido un mes desde la entrega de las llaves por el mismo sin que se hubiere hecho efectiva dicha restitución».' },
      ];
      if (exp) sections.push({ type: 'h', text: 'OBSERVACIONES ADICIONALES' }, { type: 'p', text: exp });
      sections.push(
        { type: 'h', text: 'POR TODO ELLO, LE REQUIERO FORMALMENTE' },
        { type: 'p', text: `En el plazo improrrogable de siete (7) días naturales desde la recepción de este escrito, proceda al abono íntegro de la fianza depositada${cuantia ? ' (' + cuantia + ' €)' : ''} mediante transferencia bancaria.` },
        { type: 'p', text: 'Transcurrido dicho plazo sin reembolso ni justificación con facturas oficiales con IVA (no bastando presupuestos), interpondré demanda de Juicio Verbal por reclamación de cantidad ante el Juzgado de Primera Instancia competente, exigiendo principal, intereses legales y costas.' }
      );
    } else if (templateType === 'instancia_general') {
      kicker = 'ESCRITO ADMINISTRATIVO · ARTÍCULO 66 LEY 39/2015';
      title = 'SOLICITUD / INSTANCIA GENERAL ADMINISTRATIVA';
      asunto = 'ASUNTO: Solicitud formulada al amparo del artículo 66 de la Ley 39/2015 (LPAC).' + (ref ? ' Asunto/Ref.: ' + ref : '');
      const expText = exp || 'Que concurren en el/la interesado/a los requisitos legalmente exigibles para formular la presente solicitud, adjuntando la documentación acreditativa correspondiente.';
      sections = [
        { type: 'p', text: `El/La abajo firmante, ${solNombre}, mayor de edad, con documento ${solNif} y domicilio a efectos de notificaciones en ${solDir}, comparece ante ${desNombre} y, como mejor proceda en Derecho, manifiesta:` },
        { type: 'h', text: 'I. EXPONE' },
        { type: 'p', text: (fechaHecho ? `Con fecha/referencia ${fechaHecho}: ` : '') + expText },
        { type: 'cite', text: 'Se formula este escrito al amparo del artículo 66 de la Ley 39/2015, de 1 de octubre, del Procedimiento Administrativo Común de las Administraciones Públicas (LPAC), y del derecho a presentar solicitudes por los registros previstos en el artículo 16.' },
        { type: 'h', text: 'II. SOLICITA' },
        { type: 'p', text: `1. Que teniendo por presentado este escrito en tiempo y forma, sea admitido a trámite.` },
        { type: 'p', text: `2. Petición concreta: ${ref || 'Que se resuelva de conformidad con lo expuesto y documentación adjunta.'}` },
        { type: 'p', text: `3. Que se dicte y notifique resolución expresa motivada en el plazo legalmente previsto.` },
      ];
    } else {
      kicker = 'RECLAMACIÓN DE CONSUMO · RDL 1/2007 (TRLGDCU)';
      title = 'RECLAMACIÓN FORMAL PREVIA EN MATERIA DE CONSUMO';
      asunto = 'ASUNTO: Reclamación previa formal y solicitud de subsanación / resolución contractual.' + (ref ? ' Ref./Pedido: ' + ref : '');
      sections = [
        { type: 'p', text: `Por medio del presente escrito, yo, ${solNombre}, con documento ${solNif}, en mi condición de consumidor y usuario, formulo RECLAMACIÓN FORMAL EXTRAJUDICIAL${ref ? ' en relación con el pedido/contrato ' + ref : ''}.` },
        { type: 'h', text: 'EXPOSICIÓN DE LOS HECHOS' },
        { type: 'p', text: (fechaHecho ? `Fecha de compra/incidencia: ${fechaHecho}. ` : '') + (exp || 'El producto o servicio contratado presenta falta de conformidad, avería o incumplimiento sin que hasta la fecha se haya otorgado solución satisfactoria.') },
        { type: 'cite', text: 'El RDL 1/2007 (TRLGDCU), reformado por el RDL 7/2021, garantiza 3 años de conformidad en bienes nuevos (presunción de origen en los 2 primeros años) y obliga al vendedor a responder por escrito en el plazo máximo de 30 días.' },
        { type: 'h', text: 'POR ELLO, SOLICITO Y REQUIERO' },
        { type: 'p', text: `1. La subsanación inmediata mediante reparación, sustitución o reembolso íntegro${cuantia ? ' (' + cuantia + ' €)' : ''}.` },
        { type: 'p', text: '2. Respuesta motivada por escrito en un plazo máximo de diez (10) días hábiles desde la recepción de esta reclamación.' },
        { type: 'p', text: 'De no obtener solución satisfactoria, elevaré la reclamación ante la OMIC, los Servicios de Consumo autonómicos y la Junta Arbitral de Consumo.' },
      ];
    }

    return {
      kicker, title, asunto, sections,
      solNombre, solNif, solDir, solTel, solEmail,
      desNombre, desCif, desDir, ciudad, fechaHoy,
    };
  }

  function parseJpegDataUrl(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
    if (!match || dataUrl.length > 120000) return null;
    try {
      const binStr = atob(match[1]);
      if (binStr.length < 4 || binStr.length > 80 * 1024) return null;
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;

      // Buscar marcador SOF0/SOF1/SOF2 para leer dimensiones reales
      let i = 2;
      let width = 0;
      let height = 0;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xff) { i++; continue; }
        const marker = bytes[i + 1];
        if (marker === 0xd8 || marker === 0xd9) { i += 2; continue; }
        const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          height = (bytes[i + 5] << 8) | bytes[i + 6];
          width = (bytes[i + 7] << 8) | bytes[i + 8];
          break;
        }
        if (segLen < 2) break;
        i += 2 + segLen;
      }
      if (width < 10 || height < 10 || width > 1600 || height > 800) return null;
      return { bytes, width, height };
    } catch {
      return null;
    }
  }

  function generatePdfBlob(templateType, data) {
    const content = buildLetterContent(templateType, data || {});
    const sigJpeg = parseJpegDataUrl(data && data.signature_data);
    const W = 595.28;
    const H = 841.89;
    const M = 62;
    const CW = W - M * 2;
    const BOTTOM = 58;

    const pages = [];
    let cmds = [];
    let y = H - 56;

    const pushPage = () => {
      pages.push(cmds);
      cmds = [];
      y = H - 56;
    };

    const ensureSpace = (needed) => {
      if (y - needed < BOTTOM) pushPage();
    };

    const addRect = (x, ry, rw, rh, fillRgb, strokeRgb, lineW) => {
      let s = '';
      if (fillRgb) s += `${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg `;
      if (strokeRgb) s += `${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${lineW || 0.75} w `;
      s += `${x.toFixed(2)} ${ry.toFixed(2)} ${rw.toFixed(2)} ${rh.toFixed(2)} `;
      s += fillRgb && strokeRgb ? 'B' : fillRgb ? 'f' : 'S';
      cmds.push(s);
    };

    const addLine = (x1, y1, x2, y2, rgb, w) => {
      cmds.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${(w || 0.75).toFixed(2)} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    };

    const addText = (txt, x, ty, fontKey, size, rgb) => {
      cmds.push(`BT /${fontKey} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x.toFixed(2)} ${ty.toFixed(2)} Tm (${escapePdfString(txt)}) Tj ET`);
    };

    const INK = [0.075, 0.133, 0.180];
    const INK_SOFT = [0.227, 0.275, 0.322];
    const MUTED = [0.357, 0.396, 0.435];
    const ACCENT = [0.769, 0.259, 0.145];
    const PAPER = [0.965, 0.949, 0.918];
    const BORDER = [0.847, 0.816, 0.753];

    // Cabecera de página 1
    addText(content.kicker, M, y, 'F2', 8, ACCENT);
    y -= 18;
    const titleLines = wrapLines(content.title, CW, 14, true);
    for (const tl of titleLines) {
      addText(tl, M, y, 'F2', 14, INK);
      y -= 18;
    }
    addLine(M, y + 6, W - M, y + 6, INK, 1.5);
    y -= 10;

    // Bloque Remitente / Destinatario
    const colW = CW / 2 - 10;
    const leftLines = [
      { txt: 'DE · REMITENTE / INTERESADO/A', f: 'F2', s: 8, c: ACCENT },
      { txt: `Nombre: ${content.solNombre}`, f: 'F1', s: 8.6, c: INK_SOFT },
      { txt: `DNI/NIE/Pas.: ${content.solNif}`, f: 'F1', s: 8.6, c: INK_SOFT },
      { txt: `Dirección: ${content.solDir}`, f: 'F1', s: 8.6, c: INK_SOFT },
      { txt: `Teléfono: ${content.solTel}`, f: 'F1', s: 8.6, c: INK_SOFT },
      { txt: `Correo: ${content.solEmail}`, f: 'F1', s: 8.6, c: INK_SOFT },
    ];
    const rightLines = [
      { txt: 'A · DESTINATARIO / REQUERIDO/A', f: 'F2', s: 8, c: ACCENT },
      { txt: `Entidad/Persona: ${content.desNombre}`, f: 'F1', s: 8.6, c: INK_SOFT },
    ];
    if (content.desCif) rightLines.push({ txt: `CIF/NIF: ${content.desCif}`, f: 'F1', s: 8.6, c: INK_SOFT });
    rightLines.push(
      { txt: `Domicilio/Dpto.: ${content.desDir}`, f: 'F1', s: 8.6, c: INK_SOFT },
      { txt: `Lugar y fecha: ${content.ciudad}, ${content.fechaHoy}`, f: 'F1', s: 8.6, c: INK_SOFT }
    );

    const wrapCol = (arr) => {
      const out = [];
      for (const item of arr) {
        const ls = wrapLines(item.txt, colW - 8, item.s, item.f === 'F2');
        for (const l of ls) out.push({ ...item, txt: l });
      }
      return out;
    };
    const lCol = wrapCol(leftLines);
    const rCol = wrapCol(rightLines);
    const boxRows = Math.max(lCol.length, rCol.length);
    const boxH = boxRows * 12.5 + 18;
    addRect(M, y - boxH, CW, boxH, PAPER, BORDER, 0.75);
    addLine(M + CW / 2, y, M + CW / 2, y - boxH, BORDER, 0.5);

    let ly = y - 15;
    for (const item of lCol) {
      addText(item.txt, M + 9, ly, item.f, item.s, item.c);
      ly -= 12.5;
    }
    let ry = y - 15;
    for (const item of rCol) {
      addText(item.txt, M + CW / 2 + 10, ry, item.f, item.s, item.c);
      ry -= 12.5;
    }
    y -= boxH + 14;

    // Caja de Asunto
    const asuntoLines = wrapLines(content.asunto, CW - 18, 9.6, true);
    const asuntoH = asuntoLines.length * 13.5 + 14;
    ensureSpace(asuntoH + 10);
    addRect(M, y - asuntoH, CW, asuntoH, PAPER, ACCENT, 0.75);
    let ay = y - 16;
    for (const al of asuntoLines) {
      addText(al, M + 9, ay, 'F2', 9.6, INK);
      ay -= 13.5;
    }
    y -= asuntoH + 16;

    // Secciones del cuerpo
    for (const sec of content.sections) {
      if (sec.type === 'h') {
        ensureSpace(24);
        y -= 4;
        addText(sec.text, M, y, 'F2', 9.6, INK);
        y -= 15;
      } else if (sec.type === 'cite') {
        const ls = wrapLines(sec.text, CW - 22, 9, false);
        ensureSpace(ls.length * 13 + 12);
        const startY = y + 9;
        for (const l of ls) {
          addText(l, M + 14, y, 'F3', 9, INK_SOFT);
          y -= 13;
        }
        addLine(M + 4, startY, M + 4, y + 8, ACCENT, 1.5);
        y -= 6;
      } else {
        const ls = wrapLines(sec.text, CW, 9.7, false);
        for (const l of ls) {
          if (l === '') {
            y -= 8;
            continue;
          }
          ensureSpace(16);
          addText(l, M, y, 'F1', 9.7, INK_SOFT);
          y -= 14;
        }
        y -= 5;
      }
    }

    // Bloque de cierre y firma
    ensureSpace(sigJpeg ? 148 : 118);
    y -= 12;
    addText(`En ${content.ciudad}, a ${content.fechaHoy}.`, M, y, 'F1', 9.8, INK_SOFT);
    y -= 22;
    addText('Firma del/de la solicitante:', M, y, 'F2', 9.6, INK);
    if (sigJpeg) {
      const maxW = 148;
      const maxH = 50;
      const ratio = Math.min(maxW / sigJpeg.width, maxH / sigJpeg.height);
      const drawW = sigJpeg.width * ratio;
      const drawH = sigJpeg.height * ratio;
      y -= drawH + 8;
      cmds.push(`q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${M.toFixed(2)} ${y.toFixed(2)} cm /ImSig Do Q`);
      y -= 5;
    } else {
      y -= 36;
    }
    addLine(M, y, M + 190, y, INK_SOFT, 0.7);
    y -= 14;
    addText(`Fdo.: ${content.solNombre}`, M, y, 'F2', 9.6, INK);
    y -= 12.5;
    addText(`DNI/NIE/Pasaporte: ${content.solNif}`, M, y, 'F1', 8.8, MUTED);
    y -= 18;
    const noteLines = wrapLines(
      'Aviso: Conserve resguardo fehaciente de envío (burofax, correo certificado con acuse o registro electrónico con CSV).',
      CW, 7.6, false
    );
    for (const nl of noteLines) {
      addText(nl, M, y, 'F3', 7.6, MUTED);
      y -= 10;
    }

    pages.push(cmds);

    // Añadir filete superior y pie de paginación a cada página
    const totalPages = pages.length;
    const finalizedStreams = pages.map((pageCmds, idx) => {
      const chrome = [
        `0.769 0.259 0.145 rg 0 ${(H - 10).toFixed(2)} ${W.toFixed(2)} 10 f`,
        `0.847 0.816 0.753 RG 0.5 w ${M} 44 m ${W - M} 44 l S`,
        `BT /F1 7.5 Tf 0.357 0.396 0.435 rg 1 0 0 1 ${M} 30 Tm (${escapePdfString('HagaClic · Escrito ciudadano generado conforme a la normativa española vigente')}) Tj ET`,
        `BT /F1 7.5 Tf 0.357 0.396 0.435 rg 1 0 0 1 ${(W - M - 46).toFixed(2)} 30 Tm (${escapePdfString(`Página ${idx + 1} de ${totalPages}`)}) Tj ET`,
      ];
      return chrome.concat(pageCmds).join('\n');
    });

    // Construir objetos PDF 1.4 como chunks binarios para offsets exactos (incl. JPEG)
    const objChunks = [];
    const addObj = (parts) => {
      objChunks.push(parts);
      return objChunks.length;
    };
    const strBytes = (s) => {
      const b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
      return b;
    };

    const catalogId = addObj(['']);
    const pagesId = addObj(['']);
    const f1Id = addObj(['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']);
    const f2Id = addObj(['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>']);
    const f3Id = addObj(['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>']);

    let xobjResource = '';
    if (sigJpeg) {
      const sigId = addObj([
        `<< /Type /XObject /Subtype /Image /Width ${sigJpeg.width} /Height ${sigJpeg.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${sigJpeg.bytes.length} >>\nstream\n`,
        sigJpeg.bytes,
        '\nendstream',
      ]);
      xobjResource = ` /XObject << /ImSig ${sigId} 0 R >>`;
    }

    const pageIds = [];
    for (const stream of finalizedStreams) {
      const contentId = addObj([`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`]);
      const pId = addObj([
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] ` +
        `/Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R /F3 ${f3Id} 0 R >>${xobjResource} >> /Contents ${contentId} 0 R >>`,
      ]);
      pageIds.push(pId);
    }

    objChunks[catalogId - 1] = [`<< /Type /Catalog /Pages ${pagesId} 0 R >>`];
    objChunks[pagesId - 1] = [`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`];

    const outParts = [];
    let totalBytes = 0;
    const pushPart = (p) => {
      const arr = typeof p === 'string' ? strBytes(p) : p;
      outParts.push(arr);
      totalBytes += arr.length;
    };

    pushPart('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const offsets = [0];
    for (let i = 0; i < objChunks.length; i++) {
      offsets.push(totalBytes);
      pushPart(`${i + 1} 0 obj\n`);
      for (const part of objChunks[i]) pushPart(part);
      pushPart('\nendobj\n');
    }
    const xrefPos = totalBytes;
    let trailer = `xref\n0 ${objChunks.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objChunks.length; i++) {
      trailer += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    trailer += `trailer\n<< /Size ${objChunks.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    pushPart(trailer);

    return new Blob(outParts, { type: 'application/pdf' });
  }

  global.HagaClicPDF = { generatePdfBlob, buildLetterContent };
})(typeof window !== 'undefined' ? window : globalThis);
