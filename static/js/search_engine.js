/**
 * HagaClic — Motor de búsqueda semántica, orientación y asistente en cliente.
 * Replica fielmente la lógica de app.py, orientacion_service.py y asistente_service.py
 * usando window.__HAGACLIC_DATA__ para que la versión estática (Cloudflare/GitHub Pages)
 * tenga el 100% de funcionalidad sin requerir servidor Python.
 */
(function (global) {
  'use strict';

  function normalizeText(text) {
    if (!text || typeof text !== 'string') return '';
    return text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokenOrPhraseScore(normQuery, tokens, keywords) {
    let score = 0;
    const paddedQ = ' ' + normQuery + ' ';
    for (const kw of keywords || []) {
      const normKw = normalizeText(kw);
      if (!normKw) continue;
      const parts = normKw.split(' ');
      if (parts.length === 1) {
        const part = parts[0];
        if (paddedQ.includes(' ' + part + ' ')) score += 32;
        else if (part.length >= 5 && [...tokens].some((t) => t.startsWith(part))) score += 22;
      } else {
        if (paddedQ.includes(' ' + normKw + ' ')) score += 42;
        else if (parts.every((p) => paddedQ.includes(' ' + p + ' ') || (p.length >= 5 && [...tokens].some((t) => t.startsWith(p))))) {
          score += 24;
        }
      }
    }
    return score;
  }

  function searchTramitesScored(data, query, categoria) {
    const allTramites = data.tramites || [];
    const cat = (categoria || '').trim();
    const q = (query || '').trim();

    if (!q && (!cat || cat.toLowerCase() === 'todas')) {
      return allTramites.map((item) => [10, item]);
    }

    const stopwords = new Set(data.stopwords || []);
    const intentsMap = data.intentsMap || {};
    const stemMappings = data.stemMappings || [];

    const cleanQuery = normalizeText(q);
    const tokens = cleanQuery.split(' ').filter((t) => t.length > 1 && !stopwords.has(t));

    const scored = [];
    for (const item of allTramites) {
      if (cat && cat.toLowerCase() !== 'todas' && item.categoria.toLowerCase() !== cat.toLowerCase()) {
        continue;
      }

      let score = 0;
      const normTitle = normalizeText(item.titulo);
      const normResumen = normalizeText(item.resumen);
      const normKeywords = (item.palabras_clave || []).map(normalizeText);

      if (cleanQuery) {
        if (normTitle.includes(cleanQuery)) score += 50;
        if (normResumen.includes(cleanQuery)) score += 25;

        for (const [stem, targetId, weight] of stemMappings) {
          if (item.id === targetId && cleanQuery.includes(stem)) score += weight;
        }

        for (const token of tokens) {
          if ((' ' + normTitle + ' ').includes(' ' + token + ' ')) score += 22;
          else if (normTitle.includes(token)) score += 12;
          if ((' ' + normResumen + ' ').includes(' ' + token + ' ')) score += 10;

          for (const kw of normKeywords) {
            if (token === kw) score += 28;
            else if ((' ' + kw + ' ').includes(' ' + token + ' ')) score += 20;
            else if (token.length >= 5 && kw.includes(token)) score += 12;
          }

          if (intentsMap[token] && intentsMap[token].includes(item.id)) score += 45;
        }
      } else {
        score = 10;
      }

      if (score > 0 || !cleanQuery) scored.push([score, item]);
    }

    scored.sort((a, b) => b[0] - a[0]);
    return scored;
  }

  function findGuidance(data, rawQuery) {
    if (!rawQuery || typeof rawQuery !== 'string') return null;
    const cleaned = rawQuery.trim();
    if (cleaned.length < 3) return null;

    const normQ = normalizeText(cleaned);
    const tokens = new Set(normQ.split(' ').filter((t) => t.length > 1));
    const domains = data.knowledgeDomains || [];

    let bestDomain = null;
    let bestScore = 0;
    for (const domain of domains) {
      const score = tokenOrPhraseScore(normQ, tokens, domain.keywords);
      if (score > bestScore) {
        bestScore = score;
        bestDomain = domain;
      }
    }

    if (bestDomain && bestScore >= 22) {
      return {
        encontrado_en_catalogo: false,
        es_orientacion_oficial: true,
        score_orientacion: bestScore,
        tipo: bestDomain.id,
        titulo: bestDomain.titulo,
        organismo: bestDomain.organismo,
        resumen: bestDomain.resumen,
        coste: bestDomain.coste,
        plazo: bestDomain.plazo,
        donde: bestDomain.donde,
        enlace_oficial: bestDomain.enlace_oficial,
        enlace_texto: bestDomain.enlace_texto,
        pasos: bestDomain.pasos,
        documentos: bestDomain.documentos,
        consejos: bestDomain.consejos,
        consulta_original: cleaned,
      };
    }

    const cap = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    return {
      encontrado_en_catalogo: false,
      es_orientacion_oficial: true,
      score_orientacion: 0,
      tipo: 'instancia-general-ciudadana',
      titulo: `Orientación Oficial para: ${cap}`,
      organismo: 'Registro Electrónico General (redsara.es) / Punto de Acceso General',
      resumen: `Cómo canalizar tu solicitud sobre «${cleaned}» ante el organismo competente del Estado, Comunidad Autónoma o Ayuntamiento.`,
      coste: 'Presentar una instancia general ante la Administración es 100% gratuito.',
      plazo: 'Plazo máximo general de 3 meses para resolver y notificar (art. 21 Ley 39/2015).',
      donde: 'Registro Electrónico General (REC) con Cl@ve/certificado o presencialmente por ventanilla única.',
      enlace_oficial: 'https://rec.redsara.es',
      enlace_texto: 'Registro Electrónico General (redsara.es)',
      pasos: [
        { numero: 1, titulo: 'Identificar el organismo competente', descripcion: 'Determina si corresponde a tu Ayuntamiento, Comunidad Autónoma o Administración General del Estado (administracion.gob.es).' },
        { numero: 2, titulo: 'Generar tu Instancia Oficial en PDF', descripcion: 'Usa el generador de HagaClic para redactar el escrito formal EXPONE / SOLICITA al amparo del artículo 66 de la Ley 39/2015.' },
        { numero: 3, titulo: 'Presentar con acuse de recibo', descripcion: 'Envíala por rec.redsara.es o llévala por duplicado a registro para obtener copia sellada con fecha y número de entrada.' },
        { numero: 4, titulo: 'Vigilar el plazo en «Mis Trámites»', descripcion: 'Guarda la gestión para seguir los días restantes hasta el vencimiento del plazo de resolución.' },
      ],
      documentos: [
        'DNI, NIE o pasaporte en vigor.',
        'Instancia General oficial generada en HagaClic con fecha y firma.',
        'Documentos justificativos que respalden tu petición.',
      ],
      consejos: [
        'Por ventanilla única (art. 16 Ley 39/2015), puedes presentar escritos para cualquier administración desde tu ayuntamiento o rec.redsara.es.',
        'Conserva siempre el justificante de registro con fecha, hora y CSV o sello oficial.',
      ],
      consulta_original: cleaned,
    };
  }

  function queryCatalog(data, query, categoria) {
    const q = (query || '').trim();
    let scored = searchTramitesScored(data, q, categoria);
    if (!scored.length && categoria && categoria.toLowerCase() !== 'todas') {
      scored = searchTramitesScored(data, q, 'todas');
    }
    const results = scored.map((pair) => pair[1]);
    const topScore = scored.length ? scored[0][0] : 0;
    const orientacion = q ? findGuidance(data, q) : null;
    const orientScore = orientacion ? orientacion.score_orientacion || 0 : 0;

    const priorizar = Boolean(
      orientacion &&
        (!results.length ||
          (orientacion.tipo !== 'instancia-general-ciudadana' && topScore < 40 && orientScore >= 30))
    );

    return {
      total: results.length,
      query: q,
      categoria: categoria || 'todas',
      tramites: results,
      orientacion_asistida: orientacion,
      priorizar_orientacion: priorizar,
    };
  }

  function answerAssistant(data, message) {
    const cleanMsg = (message || '').trim();
    if (!cleanMsg) {
      return {
        respuesta: 'Cuéntame qué trámite, ayuda o papeleo necesitas resolver y te orientaré con pasos, plazos y requisitos.',
        acciones: [
          { label: 'Ver catálogo de trámites', tipo: 'ir_catalogo' },
          { label: 'Redactar Instancia General PDF', tipo: 'generar_pdf', template: 'instancia_general' },
        ],
      };
    }

    const normQ = normalizeText(cleanMsg);
    const tokens = new Set(normQ.split(' ').filter((t) => t.length > 2));

    let bestCatalog = null;
    let bestCatalogScore = 0;
    for (const tramite of data.tramites || []) {
      let score = 0;
      const normTitle = normalizeText(tramite.titulo);
      const titleTokens = new Set(normTitle.split(' ').filter((t) => t.length > 2));
      for (const tok of tokens) if (titleTokens.has(tok)) score += 14;
      if (normTitle && normQ.includes(normTitle)) score += 40;
      score += tokenOrPhraseScore(normQ, tokens, tramite.palabras_clave || []);
      if (score > bestCatalogScore) {
        bestCatalogScore = score;
        bestCatalog = tramite;
      }
    }

    let bestExpert = null;
    let bestExpertScore = 0;
    for (const item of data.tramitesExperto || []) {
      let score = 0;
      const normTitle = normalizeText(item.titulo);
      const titleTokens = new Set(normTitle.split(' ').filter((t) => t.length > 2));
      for (const tok of tokens) if (titleTokens.has(tok)) score += 14;
      if (normTitle && normQ.includes(normTitle)) score += 40;
      score += tokenOrPhraseScore(normQ, tokens, item.keywords || []);
      if (score > bestExpertScore) {
        bestExpertScore = score;
        bestExpert = item;
      }
    }

    if (bestCatalog && bestCatalogScore >= 30 && bestCatalogScore >= bestExpertScore) {
      const organismo = bestCatalog.organismo || bestCatalog.fuente_oficial || 'Administración Pública';
      const acciones = [
        { label: 'Ver guía completa en HagaClic', tipo: 'ver_tramite', id: bestCatalog.id },
        { label: 'Abrir sede electrónica oficial', tipo: 'link_externo', url: bestCatalog.enlace_oficial || 'https://administracion.gob.es' },
      ];
      if (bestCatalog.plantilla_carta) {
        acciones.push({ label: 'Generar carta oficial en PDF', tipo: 'generar_pdf', template: bestCatalog.plantilla_carta, titulo: bestCatalog.titulo });
      }
      acciones.push({
        label: 'Calcular plazo legal',
        tipo: 'calculadora',
        preset: bestCatalog.calc_preset || 'custom',
        dias: bestCatalog.plazo_dias_sugerido || 30,
      });
      return {
        respuesta:
          `**He localizado este trámite en nuestro catálogo guiado:**\n\n` +
          `### ${bestCatalog.titulo}\n${bestCatalog.resumen || ''}\n\n` +
          `**Organismo competente:** ${organismo}\n` +
          `**Coste:** ${bestCatalog.coste || 'Gratuito'}\n` +
          `**Plazo:** ${bestCatalog.plazo || 'Según normativa'}\n` +
          `**Dónde acudir:** ${bestCatalog.donde || 'Sede electrónica o cita previa'}\n\n` +
          `Pulsa en **«Ver guía completa»** para abrir el checklist interactivo paso a paso.`,
        acciones,
        fuente: 'catalogo_hagaclic',
      };
    }

    if (bestExpert && bestExpertScore >= 30) {
      const reqs = (bestExpert.requisitos || []).map((r) => `• ${r}`).join('\n');
      const docs = (bestExpert.documentos || []).map((d) => `• ${d}`).join('\n');
      const steps = (bestExpert.pasos || []).map((p, i) => `${i + 1}. ${p}`).join('\n');
      return {
        respuesta:
          `**Orientación oficial: ${bestExpert.titulo}**\n\n` +
          `**Organismo:** ${bestExpert.organismo} (${bestExpert.ambito || 'Estatal'})\n\n` +
          `**Requisitos clave:**\n${reqs}\n\n` +
          `**Documentación:**\n${docs}\n\n` +
          `**Cómo tramitarlo paso a paso:**\n${steps}\n\n` +
          `**Plazo:** ${bestExpert.plazo}\n` +
          `**Coste:** ${bestExpert.coste}\n\n` +
          `**Consejo práctico:** ${bestExpert.consejo}`,
        acciones: [
          { label: bestExpert.enlace_texto || 'Sede electrónica oficial', tipo: 'link_externo', url: bestExpert.enlace_oficial || 'https://administracion.gob.es' },
          { label: 'Redactar Instancia PDF (Ley 39/2015)', tipo: 'generar_pdf', template: bestExpert.plantilla_pdf || 'instancia_general', titulo: bestExpert.titulo },
          { label: 'Calcular plazo en HagaClic', tipo: 'calculadora', preset: 'custom', dias: 30 },
        ],
        fuente: 'conocimiento_experto_local',
      };
    }

    return {
      respuesta:
        `**Orientación ciudadana para: «${cleanMsg}»**\n\n` +
        `Según la **Ley 39/2015 del Procedimiento Administrativo Común**, puedes formular solicitudes, quejas o reclamaciones ante cualquier Administración Pública:\n\n` +
        `• **Asuntos locales** (vados, basuras, tasas, obras): tu **Ayuntamiento**.\n` +
        `• **Sanidad, educación, dependencia o vivienda protegida:** tu **Comunidad Autónoma**.\n` +
        `• **Empleo, pensiones, tráfico o extranjería:** la **Administración General del Estado**.\n\n` +
        `**Pasos con validez jurídica:**\n` +
        `1. Redacta una **Instancia General formal** (EXPONE / SOLICITA).\n` +
        `2. Adjunta tu DNI/NIE/pasaporte y la documentación justificativa.\n` +
        `3. Preséntala por el **Registro Electrónico General (redsara.es)** o presencialmente por ventanilla única.\n` +
        `4. Guarda siempre el justificante con fecha, hora y número de entrada.\n\n` +
        `**Plazo legal supletorio:** 3 meses para resolver y notificar (art. 21 Ley 39/2015).`,
      acciones: [
        { label: 'Redactar Instancia Oficial en PDF', tipo: 'generar_pdf', template: 'instancia_general', titulo: 'Solicitud sobre ' + cleanMsg.slice(0, 40) },
        { label: 'Registro Electrónico General (redsara.es)', tipo: 'link_externo', url: 'https://rec.redsara.es' },
        { label: 'Calcular plazo de 3 meses', tipo: 'calculadora', preset: 'custom', dias: 90 },
        { label: 'Explorar Catálogo HagaClic', tipo: 'ir_catalogo' },
      ],
      fuente: 'orientacion_general_ley39',
    };
  }

  global.HagaClicEngine = {
    normalizeText,
    queryCatalog,
    answerAssistant,
    findGuidance,
  };
})(typeof window !== 'undefined' ? window : globalThis);
