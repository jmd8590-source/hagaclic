/**
 * HagaClic — Lógica principal de interfaz (Editorial Civic Press)
 * Seguridad:
 *  - Cero eval(), cero inline onclick/onchange con interpolación.
 *  - Escape HTML estricto en cualquier cadena renderizada y validación de URLs (http/https).
 *  - Paridad 100% entre servidor Flask y modo estático (Cloudflare/GitHub Pages).
 */
(function () {
  'use strict';

  const STORAGE_KEYS = {
    saved: 'hagaclic_saved_tramites',
    checked: 'hagaclic_checked_docs',
    chat: 'hagaclic_chat_history',
    fontLarge: 'hagaclic_font_large',
    highContrast: 'hagaclic_high_contrast',
    theme: 'color-scheme',
    ccaa: 'hagaclic_ccaa',
    profile: 'hagaclic_my_profile',
    signature: 'hagaclic_my_signature',
  };

  function readStorageJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorageJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Modo privado / almacenamiento restringido: degradación silenciosa
    }
  }

  function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(raw) {
    if (!raw || typeof raw !== 'string') return 'https://sede.gob.es';
    try {
      const parsed = new URL(raw, window.location.origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch {
      // Fallback seguro
    }
    return 'https://sede.gob.es';
  }

  // Iconos vectoriales minimalistas (estilo línea técnica, bloqueados a currentColor)
  function categoryVectorIcon(category) {
    const c = (category || '').toLowerCase();
    if (c.includes('document')) {
      return '<svg class="card-vector-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="8.5" cy="11" r="2"/><path d="M13 10h5M13 13.5h4M6 16c.6-1.5 1.8-2 2.5-2s1.9.5 2.5 2"/></svg>';
    }
    if (c.includes('consumo')) {
      return '<svg class="card-vector-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M9.5 13l1.8 1.8 3.2-3.3"/></svg>';
    }
    if (c.includes('vivienda')) {
      return '<svg class="card-vector-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5L12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-6h4v6"/></svg>';
    }
    if (c.includes('trabajo')) {
      return '<svg class="card-vector-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="1.5"/><path d="M8 7V5a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 5v2"/><path d="M3 12.5h18"/></svg>';
    }
    if (c.includes('extranjer')) {
      return '<svg class="card-vector-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3.2 2.8 14.8 0 18M12 3c-2.8 3.2-2.8 14.8 0 18"/></svg>';
    }
    if (c.includes('tráfico') || c.includes('trafico')) {
      return '<svg class="card-vector-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 14l1.6-5h10.8L19 14"/><rect x="3.5" y="14" width="17" height="5" rx="1.2"/><circle cx="7.5" cy="19" r="1.6"/><circle cx="16.5" cy="19" r="1.6"/></svg>';
    }
    return '<svg class="card-vector-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>';
  }

  const State = {
    allTramites: [],
    ccaaList: [],
    selectedCcaa: '',
    signatureData: '',
    currentCategory: 'todas',
    searchQuery: '',
    activeTramite: null,
    activeAssisted: null,
    savedTramites: Array.isArray(readStorageJSON(STORAGE_KEYS.saved, [])) ? readStorageJSON(STORAGE_KEYS.saved, []) : [],
    checkedDocs: typeof readStorageJSON(STORAGE_KEYS.checked, {}) === 'object' ? readStorageJSON(STORAGE_KEYS.checked, {}) : {},
    chatHistory: Array.isArray(readStorageJSON(STORAGE_KEYS.chat, [])) ? readStorageJSON(STORAGE_KEYS.chat, []) : [],
    chatOpen: false,
    shareData: null,
    calcResult: null,
    isStatic: Boolean(window.__HAGACLIC_DATA__),
  };

  // ========================================================================
  // Arranque
  // ========================================================================
  document.addEventListener('DOMContentLoaded', () => {
    initDialogFallbacks();
    initAccessibilityAndTheme();
    initCcaaSelector();
    initNavigation();
    initSearchAndFilters();
    initLetterGenerator();
    initProfileBar();
    initSignaturePad();
    initCalculator();
    initChatbot();
    initShareDialog();
    initSaveDialog();
    initSavedActions();
    initGlobalShortcuts();
    loadInitialTramites();
    updateSavedBadge();
    renderSavedTramites();
  });

  // Fallback ligero para closedby="any" en navegadores sin soporte (p. ej. Safari)
  function initDialogFallbacks() {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const outside = (e, dlg) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dlg) => {
      let downOut = false;
      dlg.addEventListener('pointerdown', (e) => { downOut = outside(e, dlg); });
      dlg.addEventListener('pointerup', (e) => { if (downOut && outside(e, dlg)) dlg.close(); });
    });
  }

  function showToast(message) {
    const region = document.getElementById('toastRegion');
    if (!region) return;
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.textContent = message;
    region.appendChild(item);
    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transition = 'opacity 0.22s ease';
      setTimeout(() => item.remove(), 240);
    }, 3000);
  }

  function showConfirm(title, message, okLabel) {
    const dlg = document.getElementById('confirmDialog');
    if (!dlg) return Promise.resolve(false);
    document.getElementById('confirmDialogHeading').textContent = title;
    document.getElementById('confirmDialogMessage').textContent = message;
    document.getElementById('btnConfirmOk').textContent = okLabel || 'Confirmar';
    return new Promise((resolve) => {
      const onClose = () => {
        dlg.removeEventListener('close', onClose);
        const val = dlg.returnValue;
        dlg.returnValue = '';
        resolve(val === 'confirm');
      };
      dlg.addEventListener('close', onClose);
      dlg.showModal();
    });
  }

  // ========================================================================
  // 1. Accesibilidad y Tema (color-scheme meta + Letra Grande + Alto Contraste)
  // ========================================================================
  function initAccessibilityAndTheme() {
    const btnFont = document.getElementById('btnToggleFont');
    const btnContrast = document.getElementById('btnToggleContrast');
    const btnDark = document.getElementById('btnToggleDark');
    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');

    const syncThemeColor = () => {
      if (!themeColorMeta) return;
      const isDark = getEffectiveScheme() === 'dark' && !document.documentElement.classList.contains('high-contrast');
      themeColorMeta.content = isDark ? '#11161a' : '#f6f2ea';
    };

    const getEffectiveScheme = () => {
      const cur = schemeMeta ? schemeMeta.content : 'light dark';
      if (cur === 'dark' || cur === 'light') return cur;
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    };

    const applyFont = (active) => {
      document.documentElement.classList.toggle('font-large', active);
      if (btnFont) {
        btnFont.setAttribute('aria-pressed', String(active));
        const lbl = btnFont.querySelector('.util-btn-label');
        const glyph = btnFont.querySelector('.util-btn-glyph');
        if (glyph) glyph.textContent = active ? 'A-' : 'A+';
        if (lbl) lbl.textContent = active ? 'Letra normal' : 'Letra grande';
      }
    };

    const applyContrast = (active) => {
      document.documentElement.classList.toggle('high-contrast', active);
      if (btnContrast) btnContrast.setAttribute('aria-pressed', String(active));
      syncThemeColor();
    };

    try {
      if (localStorage.getItem(STORAGE_KEYS.fontLarge) === 'true') applyFont(true);
      if (localStorage.getItem(STORAGE_KEYS.highContrast) === 'true') applyContrast(true);
    } catch {
      // ignore
    }
    syncThemeColor();

    if (btnFont) {
      btnFont.addEventListener('click', () => {
        const next = !document.documentElement.classList.contains('font-large');
        applyFont(next);
        try { localStorage.setItem(STORAGE_KEYS.fontLarge, String(next)); } catch {}
        showToast(next ? 'Letra grande activada' : 'Tamaño estándar restablecido');
      });
    }

    if (btnContrast) {
      btnContrast.addEventListener('click', () => {
        const next = !document.documentElement.classList.contains('high-contrast');
        applyContrast(next);
        try { localStorage.setItem(STORAGE_KEYS.highContrast, String(next)); } catch {}
        showToast(next ? 'Modo alto contraste activado' : 'Modo alto contraste desactivado');
      });
    }

    if (btnDark && schemeMeta) {
      btnDark.addEventListener('click', () => {
        if (document.documentElement.classList.contains('high-contrast')) {
          applyContrast(false);
          try { localStorage.setItem(STORAGE_KEYS.highContrast, 'false'); } catch {}
        }
        const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        const sysScheme = sysDark ? 'dark' : 'light';
        const target = getEffectiveScheme() === 'dark' ? 'light' : 'dark';
        if (target === sysScheme) {
          try { localStorage.removeItem(STORAGE_KEYS.theme); } catch {}
          schemeMeta.content = 'light dark';
        } else {
          try { localStorage.setItem(STORAGE_KEYS.theme, target); } catch {}
          schemeMeta.content = target;
        }
        syncThemeColor();
        showToast(target === 'dark' ? 'Tema oscuro activado' : 'Tema claro activado');
      });
    }

    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEYS.theme && schemeMeta) {
        schemeMeta.content = e.newValue === 'dark' || e.newValue === 'light' ? e.newValue : 'light dark';
        syncThemeColor();
      }
    });
  }

  // ========================================================================
  // 1b. Selector de Comunidad Autónoma (Mejora 1)
  // ========================================================================
  function getActiveCcaa() {
    if (!State.selectedCcaa) return null;
    return State.ccaaList.find((c) => c.code === State.selectedCcaa) || null;
  }

  function populateCcaaSelects() {
    const gSel = document.getElementById('globalCcaaSelect');
    const cSel = document.getElementById('calcCcaaSelect');
    const buildOptions = (sel, defaultLabel) => {
      if (!sel) return;
      sel.innerHTML = '';
      const defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = defaultLabel;
      sel.appendChild(defOpt);
      State.ccaaList.forEach((ccaa) => {
        const opt = document.createElement('option');
        opt.value = ccaa.code;
        opt.textContent = ccaa.name;
        sel.appendChild(opt);
      });
      sel.value = State.selectedCcaa;
    };
    buildOptions(gSel, 'España (general)');
    buildOptions(cSel, 'España (solo festivos nacionales fijos + Viernes Santo)');
    syncCcaaUi();
  }

  function syncCcaaUi() {
    const gSel = document.getElementById('globalCcaaSelect');
    const cSel = document.getElementById('calcCcaaSelect');
    if (gSel) gSel.value = State.selectedCcaa;
    if (cSel) cSel.value = State.selectedCcaa;

    const hint = document.getElementById('calcCcaaHint');
    const active = getActiveCcaa();
    if (hint) {
      if (active) {
        const extras = [];
        if (active.jueves_santo) extras.push('Jueves Santo');
        if (active.lunes_pascua) extras.push('Lunes de Pascua');
        (active.festivos_fijos || []).forEach(([mmdd, label]) => extras.push(`${label} (${mmdd.slice(3)}/${mmdd.slice(0, 2)})`));
        hint.textContent = `Festivos autonómicos incluidos: ${extras.join(' · ')}.`;
      } else {
        hint.textContent = 'Elige tu comunidad para descontar automáticamente sus festivos autonómicos y ver tasas e información regional.';
      }
    }

    // Refrescar ficha o calculadora si están visibles
    const detailEl = document.getElementById('viewDetail');
    if (detailEl && !detailEl.hidden && State.activeTramite) {
      renderTramiteDetail(State.activeTramite);
    }
    const calcResultBox = document.getElementById('calcResultBox');
    if (calcResultBox && !calcResultBox.hidden) calculateDeadline();
    const costBox = document.getElementById('costResultBox');
    if (costBox && !costBox.hidden) calculateCosts();
  }

  function setSelectedCcaa(code, notify) {
    const valid = State.ccaaList.some((c) => c.code === code) ? code : '';
    State.selectedCcaa = valid;
    try {
      if (valid) localStorage.setItem(STORAGE_KEYS.ccaa, valid);
      else localStorage.removeItem(STORAGE_KEYS.ccaa);
    } catch {
      // ignore
    }
    syncCcaaUi();
    if (notify) {
      const active = getActiveCcaa();
      showToast(active ? `Comunidad activa: ${active.name}` : 'Ámbito restablecido a España (general)');
    }
  }

  function initCcaaSelector() {
    let saved = '';
    try { saved = localStorage.getItem(STORAGE_KEYS.ccaa) || ''; } catch { saved = ''; }

    const applyList = (list) => {
      State.ccaaList = Array.isArray(list) ? list : [];
      State.selectedCcaa = State.ccaaList.some((c) => c.code === saved) ? saved : '';
      populateCcaaSelects();
    };

    document.getElementById('globalCcaaSelect')?.addEventListener('change', (e) => {
      setSelectedCcaa(e.target.value, true);
    });
    document.getElementById('calcCcaaSelect')?.addEventListener('change', (e) => {
      setSelectedCcaa(e.target.value, true);
    });

    if (State.isStatic && window.__HAGACLIC_DATA__ && Array.isArray(window.__HAGACLIC_DATA__.ccaa)) {
      applyList(window.__HAGACLIC_DATA__.ccaa);
      return;
    }

    fetch('/api/ccaa')
      .then((r) => r.json())
      .then((d) => applyList(d.ccaa || []))
      .catch(() => applyList([]));
  }

  function buildRegionalCalloutHtml(tramite) {
    const ccaa = getActiveCcaa();
    if (!ccaa) {
      return `
        <div class="regional-callout">
          <div>
            <span class="regional-callout-kicker">Información por Comunidad Autónoma</span>
            <p>Selecciona tu comunidad en la barra superior para ver tu servicio de empleo (DARDE), sede autonómica e impuestos locales.</p>
          </div>
        </div>
      `;
    }
    let title = `Sede autonómica en ${ccaa.name}`;
    let body = `Accede a los trámites y registros electrónicos oficiales de ${ccaa.name}.`;
    let linkUrl = ccaa.sede_url;
    let linkText = `Abrir sede de ${ccaa.name}`;

    if (tramite.id === 'prestacion-desempleo-sepe') {
      title = `DARDE en ${ccaa.name}: ${ccaa.empleo_nombre}`;
      body = 'Recuerda inscribirte y renovar la demanda de empleo en tu servicio autonómico antes de solicitar la prestación estatal en el SEPE.';
      linkUrl = ccaa.empleo_url;
      linkText = 'Ir a empleo autonómico';
    } else if (tramite.id === 'transferencia-vehiculo-dgt') {
      title = `ITP en ${ccaa.name}: ${ccaa.itp_general}`;
      body = ccaa.itp_nota;
      linkUrl = ccaa.sede_url;
      linkText = `Hacienda / Sede ${ccaa.name}`;
    } else if (tramite.id === 'herencia-sucesiones') {
      title = `Sucesiones en ${ccaa.name}`;
      body = ccaa.sucesiones_nota;
      linkUrl = ccaa.sede_url;
      linkText = `Hacienda / Sede ${ccaa.name}`;
    }

    return `
      <div class="regional-callout">
        <div>
          <span class="regional-callout-kicker">${escapeHtml(title)}</span>
          <p>${escapeHtml(body)}</p>
        </div>
        <a href="${escapeHtml(safeUrl(linkUrl))}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-sm">${escapeHtml(linkText)} ↗</a>
      </div>
    `;
  }

  // ========================================================================
  // 2. Navegación y View Transitions
  // ========================================================================
  function initNavigation() {
    document.getElementById('btnBrandHome')?.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('catalog');
    });

    document.querySelectorAll('.nav-btn[data-target], .mobile-nav-btn[data-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchView(btn.getAttribute('data-target'));
      });
    });

    document.querySelectorAll('.dossier-link[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dest = btn.getAttribute('data-jump');
        if (dest === 'chat') {
          setChatOpen(true);
        } else {
          switchView(dest);
        }
      });
    });

    document.getElementById('btnMobileChat')?.addEventListener('click', () => {
      setChatOpen(!State.chatOpen);
    });

    document.getElementById('btnAddAnother')?.addEventListener('click', () => switchView('catalog'));
  }

  function applyViewDOM(viewName) {
    const hero = document.querySelector('.hero');
    const views = {
      catalog: document.getElementById('viewCatalog'),
      detail: document.getElementById('viewDetail'),
      generator: document.getElementById('viewGenerator'),
      saved: document.getElementById('viewSaved'),
      calculator: document.getElementById('viewCalculator'),
    };
    Object.values(views).forEach((el) => { if (el) el.hidden = true; });
    if (views[viewName]) views[viewName].hidden = false;
    if (hero) hero.hidden = viewName !== 'catalog';

    document.querySelectorAll('.nav-btn[data-target], .mobile-nav-btn[data-target]').forEach((btn) => {
      const isCurrent = btn.getAttribute('data-target') === viewName;
      btn.classList.toggle('active', isCurrent);
      if (isCurrent) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    if (viewName === 'saved') renderSavedTramites();
    if (viewName === 'generator') renderLivePreview();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function switchView(viewName) {
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (document.startViewTransition && !prefersReduced) {
      document.startViewTransition(() => applyViewDOM(viewName));
    } else {
      applyViewDOM(viewName);
    }
  }

  function initGlobalShortcuts() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && State.chatOpen) {
        setChatOpen(false);
        return;
      }
      const tag = (e.target && e.target.tagName) || '';
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.key === '/' && !inField) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        switchView('catalog');
        const input = document.getElementById('searchInput');
        if (input) {
          input.focus();
          input.select();
        }
      }
    });
  }

  // ========================================================================
  // 3. Buscador en Lenguaje Natural, Filtros y Orientación
  // ========================================================================
  function initSearchAndFilters() {
    const form = document.getElementById('searchForm');
    const input = document.getElementById('searchInput');
    const clearBtn = document.getElementById('btnClearSearch');
    let timer = null;

    const syncClearBtn = () => {
      if (clearBtn) clearBtn.hidden = !input.value.trim();
    };

    input.addEventListener('input', () => {
      syncClearBtn();
      clearTimeout(timer);
      timer = setTimeout(() => {
        State.searchQuery = input.value.trim();
        performSearch(false);
      }, 220);
    });

    clearBtn?.addEventListener('click', () => {
      resetSearch();
      input.focus();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      State.searchQuery = input.value.trim();
      switchView('catalog');
      performSearch(true);
    });

    document.querySelectorAll('.query-chip[data-query]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const q = chip.getAttribute('data-query') || '';
        input.value = q;
        syncClearBtn();
        State.searchQuery = q;
        switchView('catalog');
        performSearch(true);
      });
    });

    document.querySelectorAll('#filterPills .filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#filterPills .filter-btn').forEach((b) => {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
        State.currentCategory = btn.getAttribute('data-cat') || 'todas';
        performSearch(false);
      });
    });
  }

  function loadInitialTramites() {
    const handleLoaded = (list) => {
      State.allTramites = list || [];
      const heroCount = document.getElementById('heroStatCount');
      if (heroCount) heroCount.textContent = String(State.allTramites.length);
      renderTramitesGrid(State.allTramites, null, false);
      checkDeepLink();
    };

    if (State.isStatic && window.__HAGACLIC_DATA__) {
      handleLoaded(window.__HAGACLIC_DATA__.tramites);
      return;
    }

    fetch('/api/tramites')
      .then((res) => res.json())
      .then((data) => handleLoaded(data.tramites || []))
      .catch(() => {
        showToast('No se pudo conectar con el catálogo de trámites');
      });
  }

  function checkDeepLink() {
    try {
      const params = new URLSearchParams(window.location.search);
      const id = params.get('tramite');
      if (id && /^[a-z0-9-]{1,64}$/.test(id)) {
        const found = State.allTramites.find((t) => t.id === id);
        if (found) openTramiteDetail(found.id);
      }
    } catch {
      // ignore
    }
  }

  function performSearch(shouldScroll) {
    const scrollToCatalog = () => {
      if (!shouldScroll) return;
      const header = document.getElementById('catalogHeader');
      if (header) {
        const y = header.getBoundingClientRect().top + window.scrollY - 76;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    };

    if (State.isStatic && window.HagaClicEngine) {
      const data = window.HagaClicEngine.queryCatalog(window.__HAGACLIC_DATA__, State.searchQuery, State.currentCategory);
      renderTramitesGrid(data.tramites, data.orientacion_asistida, data.priorizar_orientacion);
      scrollToCatalog();
      return;
    }

    const url = `/api/tramites?q=${encodeURIComponent(State.searchQuery)}&categoria=${encodeURIComponent(State.currentCategory)}`;
    fetch(url)
      .then((r) => r.json())
      .then((data) => {
        renderTramitesGrid(data.tramites || [], data.orientacion_asistida, Boolean(data.priorizar_orientacion));
        scrollToCatalog();
      })
      .catch(() => {
        showToast('Error al consultar el buscador');
      });
  }

  function attachCardSpotlight(container) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    container.querySelectorAll('.tramite-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    });
  }

  function renderTramitesGrid(tramites, orientacion, priorizarOrientacion) {
    const grid = document.getElementById('tramitesGrid');
    const countLabel = document.getElementById('catalogCount');
    if (!grid || !countLabel) return;

    State.activeAssisted = orientacion || null;

    if (priorizarOrientacion && orientacion && State.searchQuery.length >= 3) {
      countLabel.textContent = 'Orientación oficial asistida en tiempo real';
      renderAssistedFull(orientacion, grid);
      return;
    }

    if (!tramites || tramites.length === 0) {
      countLabel.textContent = '0 trámites en catálogo';
      grid.innerHTML = `
        <div class="empty-search-box">
          <h3 class="detail-subhead">No hay una ficha exacta en el catálogo</h3>
          <p class="panel-lead" style="margin:0 auto 1.25rem;">
            Puedes redactar una <strong>Instancia General Administrativa (Ley 39/2015)</strong> válida ante cualquier organismo o consultar al asistente.
          </p>
          <div style="display:flex;gap:0.6rem;justify-content:center;flex-wrap:wrap;">
            <button type="button" class="btn-primary" data-empty-act="instancia">Generar Instancia PDF</button>
            <button type="button" class="btn-secondary" data-empty-act="chat">Preguntar al asistente</button>
            <button type="button" class="btn-ghost" data-empty-act="reset">Ver todo el catálogo</button>
          </div>
        </div>
      `;
      grid.querySelector('[data-empty-act="instancia"]')?.addEventListener('click', () => openGeneratorWithTemplate('instancia_general'));
      grid.querySelector('[data-empty-act="chat"]')?.addEventListener('click', () => {
        setChatOpen(true);
        if (State.searchQuery) sendChatMessage(State.searchQuery);
      });
      grid.querySelector('[data-empty-act="reset"]')?.addEventListener('click', resetSearch);
      return;
    }

    countLabel.textContent = `${tramites.length} trámite${tramites.length !== 1 ? 's' : ''} disponible${tramites.length !== 1 ? 's' : ''}`;

    const savedSet = new Set(State.savedTramites.map((x) => x.id));
    let bannerHtml = '';
    if (orientacion && State.searchQuery.length >= 3 && orientacion.tipo !== 'instancia-general-ciudadana') {
      bannerHtml = `
        <div class="assisted-banner">
          <span class="section-kicker">Orientación complementaria · ${escapeHtml(orientacion.organismo)}</span>
          <h3 class="card-title" style="margin-bottom:0.3rem;">${escapeHtml(orientacion.titulo)}</h3>
          <p class="card-desc" style="margin-bottom:0;">${escapeHtml(orientacion.resumen)}</p>
          <div class="assisted-banner-actions">
            <button type="button" class="btn-primary" id="btnShowAssistedFull">Ver guía asistida completa</button>
            <a href="${escapeHtml(safeUrl(orientacion.enlace_oficial))}" target="_blank" rel="noopener noreferrer" class="btn-secondary">${escapeHtml(orientacion.enlace_texto || 'Web oficial')} ↗</a>
          </div>
        </div>
      `;
    }

    const cardsHtml = tramites.map((t, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const isSaved = savedSet.has(t.id);
      const verifShort = t.fecha_verificacion ? t.fecha_verificacion.split('(')[0].trim() : 'Normativa vigente';
      return `
        <article class="tramite-card" style="--i:${idx}" data-open-id="${escapeHtml(t.id)}" tabindex="0" aria-label="${escapeHtml(t.titulo)}">
          <div>
            <div class="card-top-row">
              <span class="card-cat">${escapeHtml(t.categoria)}</span>
              <span class="card-index">[${num}]</span>
            </div>
            <div class="card-icon-row">
              ${categoryVectorIcon(t.categoria)}
              <h3 class="card-title">${escapeHtml(t.titulo)}</h3>
            </div>
            <p class="card-desc">${escapeHtml(t.resumen)}</p>
            <div class="card-facts">
              <div class="fact-row"><span class="fact-key">Coste</span><span class="fact-val">${escapeHtml(t.coste)}</span></div>
              <div class="fact-row"><span class="fact-key">Plazo</span><span class="fact-val">${escapeHtml(t.plazo)}</span></div>
            </div>
            <div class="verified-line">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              <span>Verificado: ${escapeHtml(verifShort)}</span>
            </div>
          </div>
          <div class="card-actions">
            <button type="button" class="card-cta" data-open-btn="${escapeHtml(t.id)}">
              <span>Ver guía paso a paso</span>
              <svg class="arrow-shift" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
            </button>
            <button type="button" class="card-save-btn ${isSaved ? 'is-saved' : ''}" data-save-id="${escapeHtml(t.id)}" aria-label="${isSaved ? 'Actualizar en Mis Trámites' : 'Guardar en Mis Trámites'}" title="${isSaved ? 'Guardado' : 'Guardar trámite'}">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
            </button>
          </div>
        </article>
      `;
    }).join('');

    grid.innerHTML = bannerHtml + cardsHtml;

    grid.querySelector('#btnShowAssistedFull')?.addEventListener('click', () => {
      if (State.activeAssisted) renderAssistedFull(State.activeAssisted, grid);
    });

    grid.querySelectorAll('.tramite-card[data-open-id]').forEach((card) => {
      const id = card.getAttribute('data-open-id');
      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        openTramiteDetail(id);
      });
      card.addEventListener('keydown', (e) => {
        if (e.target === card && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          openTramiteDetail(id);
        }
      });
    });

    grid.querySelectorAll('[data-open-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openTramiteDetail(btn.getAttribute('data-open-btn'));
      });
    });

    grid.querySelectorAll('[data-save-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-save-id');
        const item = State.allTramites.find((x) => x.id === id);
        if (item) openSaveDialog(item.id, item.titulo, item.plazo_dias_sugerido || 30, 'Iniciado desde el catálogo.');
      });
    });

    attachCardSpotlight(grid);
  }

  function renderAssistedFull(o, grid) {
    const pasosHtml = (o.pasos || []).map((p) => `
      <div class="step-row">
        <div class="step-num">${escapeHtml(String(p.numero).padStart(2, '0'))}</div>
        <div><h4>${escapeHtml(p.titulo)}</h4><p>${escapeHtml(p.descripcion)}</p></div>
      </div>
    `).join('');

    const docsHtml = (o.documentos || []).map((d) => `
      <label class="checklist-item">
        <input type="checkbox">
        <span>${escapeHtml(d)}</span>
      </label>
    `).join('');

    const tipsHtml = o.consejos && o.consejos.length
      ? `<div class="tips-box"><h4>Claves prácticas</h4><ul>${o.consejos.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul></div>`
      : '';

    grid.innerHTML = `
      <article class="assisted-full">
        <div class="detail-nav-row">
          <span class="section-kicker" style="margin:0;">Orientación oficial asistida</span>
          <button type="button" class="btn-secondary" id="btnResetAssisted">Volver al catálogo</button>
        </div>
        <h2 class="detail-title">${escapeHtml(o.titulo)}</h2>
        <p class="detail-summary">${escapeHtml(o.resumen)}</p>
        <div class="detail-facts-grid">
          <div class="detail-fact-cell"><h3>Organismo</h3><p>${escapeHtml(o.organismo)}</p></div>
          <div class="detail-fact-cell"><h3>Plazo oficial</h3><p>${escapeHtml(o.plazo)}</p></div>
          <div class="detail-fact-cell"><h3>Coste / Tasas</h3><p>${escapeHtml(o.coste)}</p></div>
        </div>
        <h3 class="detail-subhead">Pasos recomendados</h3>
        <div class="steps-list">${pasosHtml}</div>
        <h3 class="detail-subhead">Documentación</h3>
        <div class="checklist-panel"><div class="checklist-items">${docsHtml}</div></div>
        ${tipsHtml}
        <div class="detail-actions">
          <button type="button" class="btn-primary" id="btnAssistedPdf">Redactar Instancia Oficial en PDF</button>
          <button type="button" class="btn-secondary" id="btnAssistedSave">Guardar en Mis Trámites</button>
          <a href="${escapeHtml(safeUrl(o.enlace_oficial))}" target="_blank" rel="noopener noreferrer" class="btn-secondary">${escapeHtml(o.enlace_texto || 'Sede oficial')} ↗</a>
        </div>
      </article>
    `;

    grid.querySelector('#btnResetAssisted')?.addEventListener('click', resetSearch);
    grid.querySelectorAll('.checklist-item input').forEach((cb) => {
      cb.addEventListener('change', () => cb.closest('.checklist-item')?.classList.toggle('checked', cb.checked));
    });
    grid.querySelector('#btnAssistedPdf')?.addEventListener('click', () => {
      openGeneratorWithTemplate('instancia_general');
      document.getElementById('destinatarioNombre').value = o.organismo || 'Organismo competente';
      document.getElementById('referenciaContrato').value = o.titulo || '';
      document.getElementById('explicacionHechos').value = `En relación con «${o.consulta_original || o.titulo}», expongo los hechos y solicito la tramitación y resolución expresa del expediente conforme a la Ley 39/2015.`;
      renderLivePreview();
    });
    grid.querySelector('#btnAssistedSave')?.addEventListener('click', () => {
      openSaveDialog('asistido-' + Date.now(), o.titulo, 60, 'Trámite guardado desde orientación asistida.');
    });
  }

  function resetSearch() {
    const input = document.getElementById('searchInput');
    const clearBtn = document.getElementById('btnClearSearch');
    if (input) input.value = '';
    if (clearBtn) clearBtn.hidden = true;
    State.searchQuery = '';
    State.currentCategory = 'todas';
    document.querySelectorAll('#filterPills .filter-btn').forEach((b) => {
      const all = b.getAttribute('data-cat') === 'todas';
      b.classList.toggle('active', all);
      b.setAttribute('aria-pressed', String(all));
    });
    performSearch(false);
  }

  // ========================================================================
  // 4. Vista de Detalle (Soporta API Flask y Modo Estático)
  // ========================================================================
  function openTramiteDetail(tramiteId) {
    const localMatch = State.allTramites.find((t) => t.id === tramiteId);
    if (State.isStatic || localMatch) {
      if (localMatch) {
        State.activeTramite = localMatch;
        renderTramiteDetail(localMatch);
        switchView('detail');
        return;
      }
    }
    fetch(`/api/tramite/${encodeURIComponent(tramiteId)}`)
      .then((r) => {
        if (!r.ok) throw new Error('not found');
        return r.json();
      })
      .then((t) => {
        State.activeTramite = t;
        renderTramiteDetail(t);
        switchView('detail');
      })
      .catch(() => showToast('No se encontró la ficha del trámite'));
  }

  function renderTramiteDetail(t) {
    const container = document.getElementById('viewDetail');
    if (!container) return;
    const checkedForThis = Array.isArray(State.checkedDocs[t.id]) ? State.checkedDocs[t.id] : [];

    const pasosHtml = (t.pasos || []).map((s) => `
      <div class="step-row">
        <div class="step-num">${escapeHtml(String(s.numero).padStart(2, '0'))}</div>
        <div><h4>${escapeHtml(s.titulo)}</h4><p>${escapeHtml(s.descripcion)}</p></div>
      </div>
    `).join('');

    const docsHtml = (t.documentos || []).map((doc, idx) => {
      const isChecked = checkedForThis.includes(idx);
      return `
        <label class="checklist-item ${isChecked ? 'checked' : ''}">
          <input type="checkbox" data-doc-idx="${idx}" ${isChecked ? 'checked' : ''}>
          <span>${escapeHtml(doc)}</span>
        </label>
      `;
    }).join('');

    container.innerHTML = `
      <div class="detail-nav-row">
        <button type="button" class="btn-secondary" id="btnBackCatalog">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
          <span>Volver al catálogo</span>
        </button>
        <span class="card-cat">${escapeHtml(t.categoria)}</span>
      </div>

      <div class="detail-header">
        <h2 class="detail-title">${escapeHtml(t.titulo)}</h2>
        <p class="detail-summary">${escapeHtml(t.resumen)}</p>
        <div class="detail-meta-strip">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <span><strong>Verificado:</strong> ${escapeHtml(t.fecha_verificacion || 'Normativa vigente')}</span>
        </div>
      </div>

      <div class="detail-facts-grid">
        <div class="detail-fact-cell"><h3>¿Cuánto cuesta?</h3><p>${escapeHtml(t.coste)}</p></div>
        <div class="detail-fact-cell"><h3>Plazo legal</h3><p>${escapeHtml(t.plazo)}</p></div>
        <div class="detail-fact-cell"><h3>¿Dónde se hace?</h3><p>${escapeHtml(t.donde)}</p></div>
        <div class="detail-fact-cell"><h3>Organismo</h3><p>${escapeHtml(t.organismo || t.fuente_oficial || 'Administración Pública')}</p></div>
      </div>

      ${buildRegionalCalloutHtml(t)}

      <h3 class="detail-subhead">Pasos a seguir</h3>
      <div class="steps-list">${pasosHtml}</div>

      <h3 class="detail-subhead">Documentos necesarios</h3>
      <div class="checklist-panel">
        <div class="checklist-head">
          <span>Marca lo que ya tienes preparado (se guarda en tu navegador):</span>
          <span class="checklist-progress-pill" id="docsProgressPill">${checkedForThis.length} de ${(t.documentos || []).length} listos</span>
        </div>
        <div class="checklist-items">${docsHtml}</div>
      </div>

      <div class="tips-box">
        <h4>Consejos para evitar incidencias</h4>
        <ul>${(t.consejos || []).map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
      </div>

      <div class="detail-actions">
        ${t.plantilla_carta ? `<button type="button" class="btn-primary" id="btnDetailPdf">Generar carta oficial en PDF</button>` : ''}
        <button type="button" class="btn-secondary" id="btnDetailSave">Guardar en Mis Trámites</button>
        ${t.calc_preset ? `<button type="button" class="btn-secondary" id="btnDetailCalc">Calcular fecha límite</button>` : ''}
        <button type="button" class="btn-secondary" id="btnDetailShare">Compartir / QR</button>
        <a href="${escapeHtml(safeUrl(t.enlace_oficial))}" target="_blank" rel="noopener noreferrer" class="btn-secondary">${escapeHtml(t.enlace_texto || 'Sede oficial')} ↗</a>
      </div>
    `;

    container.querySelector('#btnBackCatalog')?.addEventListener('click', () => switchView('catalog'));

    container.querySelectorAll('[data-doc-idx]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.getAttribute('data-doc-idx'));
        cb.closest('.checklist-item')?.classList.toggle('checked', cb.checked);
        let arr = Array.isArray(State.checkedDocs[t.id]) ? [...State.checkedDocs[t.id]] : [];
        if (cb.checked) {
          if (!arr.includes(idx)) arr.push(idx);
        } else {
          arr = arr.filter((n) => n !== idx);
        }
        State.checkedDocs[t.id] = arr;
        writeStorageJSON(STORAGE_KEYS.checked, State.checkedDocs);
        const pill = document.getElementById('docsProgressPill');
        if (pill) pill.textContent = `${arr.length} de ${(t.documentos || []).length} listos`;
      });
    });

    container.querySelector('#btnDetailPdf')?.addEventListener('click', () => openGeneratorWithTemplate(t.plantilla_carta));
    container.querySelector('#btnDetailSave')?.addEventListener('click', () => {
      openSaveDialog(t.id, t.titulo, t.plazo_dias_sugerido || 30, 'Iniciado desde la guía.');
    });
    container.querySelector('#btnDetailCalc')?.addEventListener('click', () => {
      openCalculatorWithPreset(t.calc_preset, t.plazo_dias_sugerido);
    });
    container.querySelector('#btnDetailShare')?.addEventListener('click', () => {
      openShareModal(t.titulo, t.resumen, t.id);
    });
  }

  // ========================================================================
  // 5. Generador de Cartas PDF + Validación DNI/NIE/CIF + Vista Previa A4
  // ========================================================================
  function validateSpanishId(raw) {
    const val = (raw || '').toUpperCase().replace(/[\s-]/g, '');
    if (!val) return { state: '', msg: '' };
    const letters = 'TRWAGMYFPDXBNJZSQVHLCKE';
    if (/^\d{8}[A-Z]$/.test(val)) {
      const ok = letters[parseInt(val.slice(0, 8), 10) % 23] === val[8];
      return ok ? { state: 'valid', msg: 'DNI válido' } : { state: 'invalid', msg: 'La letra del DNI no coincide con el número' };
    }
    if (/^[XYZ]\d{7}[A-Z]$/.test(val)) {
      const prefix = { X: '0', Y: '1', Z: '2' }[val[0]];
      const ok = letters[parseInt(prefix + val.slice(1, 8), 10) % 23] === val[8];
      return ok ? { state: 'valid', msg: 'NIE válido' } : { state: 'invalid', msg: 'La letra del NIE no coincide' };
    }
    if (/^[A-HJNP-SUVW]\d{7}[0-9A-J]$/.test(val)) {
      return { state: 'valid', msg: 'Formato CIF válido' };
    }
    if (/^[A-Z0-9]{5,20}$/.test(val)) {
      return { state: 'warn', msg: 'Se usará como pasaporte / documento extranjero' };
    }
    return { state: 'invalid', msg: 'Revisa el formato del documento' };
  }

  function getGeneratorPayload() {
    return {
      template_type: document.getElementById('templateType').value,
      solicitante_nombre: document.getElementById('solicitanteNombre').value.trim(),
      solicitante_nif: document.getElementById('solicitanteNif').value.trim(),
      solicitante_direccion: document.getElementById('solicitanteDireccion').value.trim(),
      solicitante_telefono: document.getElementById('solicitanteTelefono').value.trim(),
      solicitante_email: document.getElementById('solicitanteEmail').value.trim(),
      destinatario_nombre: document.getElementById('destinatarioNombre').value.trim(),
      destinatario_cif: document.getElementById('destinatarioCif').value.trim(),
      destinatario_direccion: document.getElementById('destinatarioDireccion').value.trim(),
      referencia_contrato: document.getElementById('referenciaContrato').value.trim(),
      fecha_hecho: document.getElementById('fechaHecho').value.trim(),
      cuantia: document.getElementById('cuantia').value.trim(),
      explicacion_hechos: document.getElementById('explicacionHechos').value.trim(),
      ciudad_firma: document.getElementById('ciudadFirma').value.trim(),
      fecha_carta: new Date().toLocaleDateString('es-ES'),
      signature_data: State.signatureData || '',
    };
  }

  // ========================================================================
  // 5b. Perfil privado «Mis Datos» y Firma Manuscrita (Mejora 2)
  // ========================================================================
  function refreshProfileUi() {
    const profile = readStorageJSON(STORAGE_KEYS.profile, null);
    const hasProfile = Boolean(profile && (profile.solicitante_nombre || profile.solicitante_nif));
    const fillBtn = document.getElementById('btnFillProfile');
    const delBtn = document.getElementById('btnDeleteProfile');
    const status = document.getElementById('profileStatus');
    if (fillBtn) fillBtn.disabled = !hasProfile;
    if (delBtn) delBtn.hidden = !hasProfile;
    if (status) {
      status.textContent = hasProfile
        ? `Guardado: ${profile.solicitante_nombre || 'Sin nombre'}${profile.solicitante_nif ? ' · ' + profile.solicitante_nif : ''}`
        : 'Sin datos guardados todavía';
    }
  }

  function initProfileBar() {
    refreshProfileUi();

    document.getElementById('btnSaveProfile')?.addEventListener('click', () => {
      const profile = {
        solicitante_nombre: document.getElementById('solicitanteNombre').value.trim(),
        solicitante_nif: document.getElementById('solicitanteNif').value.trim(),
        solicitante_direccion: document.getElementById('solicitanteDireccion').value.trim(),
        solicitante_telefono: document.getElementById('solicitanteTelefono').value.trim(),
        solicitante_email: document.getElementById('solicitanteEmail').value.trim(),
        ciudad_firma: document.getElementById('ciudadFirma').value.trim(),
      };
      if (!profile.solicitante_nombre && !profile.solicitante_nif) {
        return showToast('Escribe al menos tu nombre o DNI/NIE antes de guardar');
      }
      writeStorageJSON(STORAGE_KEYS.profile, profile);
      refreshProfileUi();
      showToast('Tus datos se guardaron solo en este navegador');
    });

    document.getElementById('btnFillProfile')?.addEventListener('click', () => {
      const profile = readStorageJSON(STORAGE_KEYS.profile, null);
      if (!profile) return;
      document.getElementById('solicitanteNombre').value = profile.solicitante_nombre || '';
      document.getElementById('solicitanteNif').value = profile.solicitante_nif || '';
      document.getElementById('solicitanteDireccion').value = profile.solicitante_direccion || '';
      document.getElementById('solicitanteTelefono').value = profile.solicitante_telefono || '';
      document.getElementById('solicitanteEmail').value = profile.solicitante_email || '';
      if (profile.ciudad_firma) document.getElementById('ciudadFirma').value = profile.ciudad_firma;
      const nifRes = validateSpanishId(profile.solicitante_nif || '');
      const nifStatus = document.getElementById('nifStatus');
      if (nifStatus) {
        nifStatus.className = 'field-status ' + nifRes.state;
        nifStatus.textContent = nifRes.msg;
      }
      renderLivePreview();
      showToast('Formulario rellenado con tus datos');
    });

    document.getElementById('btnDeleteProfile')?.addEventListener('click', async () => {
      const ok = await showConfirm('Borrar mis datos', 'Se eliminarán tus datos de remitente guardados en este navegador.', 'Borrar datos');
      if (!ok) return;
      try { localStorage.removeItem(STORAGE_KEYS.profile); } catch {}
      refreshProfileUi();
      showToast('Datos personales borrados del navegador');
    });
  }

  function initSignaturePad() {
    const canvas = document.getElementById('signaturePad');
    const clearBtn = document.getElementById('btnClearSignature');
    const rememberChk = document.getElementById('chkRememberSignature');
    const status = document.getElementById('signatureStatus');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const paintBackground = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#dfd8c8';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(22, canvas.height - 28);
      ctx.lineTo(canvas.width - 22, canvas.height - 28);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    const setStatus = (hasSig) => {
      if (!status) return;
      status.className = 'field-status ' + (hasSig ? 'valid' : '');
      status.textContent = hasSig ? 'Firma lista para el PDF' : 'Sin firma añadida';
    };

    const persistIfOptedIn = () => {
      try {
        if (rememberChk && rememberChk.checked && State.signatureData) {
          localStorage.setItem(STORAGE_KEYS.signature, State.signatureData);
        } else {
          localStorage.removeItem(STORAGE_KEYS.signature);
        }
      } catch {
        // ignore
      }
    };

    const exportSignature = () => {
      // Exportar JPEG compacto sobre fondo blanco (compatible con ReportLab y pdf_client.js)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      if (dataUrl.length <= 120000) {
        State.signatureData = dataUrl;
        setStatus(true);
        persistIfOptedIn();
        renderLivePreview();
      } else {
        showToast('La firma es demasiado grande; vuelve a intentarlo');
      }
    };

    paintBackground();

    // Restaurar firma si el usuario marcó explícitamente «Recordar»
    try {
      const savedSig = localStorage.getItem(STORAGE_KEYS.signature);
      if (savedSig && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(savedSig)) {
        const img = new Image();
        img.onload = () => {
          paintBackground();
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          State.signatureData = savedSig;
          if (rememberChk) rememberChk.checked = true;
          setStatus(true);
          renderLivePreview();
        };
        img.src = savedSig;
      }
    } catch {
      // ignore
    }

    let drawing = false;
    let lastX = 0;
    let lastY = 0;
    let dirty = false;

    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * canvas.width,
        y: ((e.clientY - r.top) / r.height) * canvas.height,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      const p = getPos(e);
      drawing = true;
      dirty = true;
      lastX = p.x;
      lastY = p.y;
      ctx.strokeStyle = '#13222e';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(lastX + 0.1, lastY + 0.1);
      ctx.stroke();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      lastX = p.x;
      lastY = p.y;
    });

    const stopDraw = () => {
      if (!drawing) return;
      drawing = false;
      if (dirty) {
        dirty = false;
        exportSignature();
      }
    };

    canvas.addEventListener('pointerup', stopDraw);
    canvas.addEventListener('pointercancel', stopDraw);
    canvas.addEventListener('pointerleave', stopDraw);

    clearBtn?.addEventListener('click', () => {
      paintBackground();
      State.signatureData = '';
      setStatus(false);
      persistIfOptedIn();
      renderLivePreview();
      showToast('Firma eliminada');
    });

    rememberChk?.addEventListener('change', () => {
      persistIfOptedIn();
      if (rememberChk.checked && State.signatureData) {
        showToast('Firma recordada en este navegador');
      } else if (!rememberChk.checked) {
        showToast('La firma dejará de guardarse en este navegador');
      }
    });
  }

  function initLetterGenerator() {
    const form = document.getElementById('letterForm');
    const select = document.getElementById('templateType');
    const nifInput = document.getElementById('solicitanteNif');
    const nifStatus = document.getElementById('nifStatus');
    const previewPane = document.getElementById('previewPane');
    const togglePreview = document.getElementById('btnTogglePreview');

    if (select) {
      select.addEventListener('change', () => {
        updateGeneratorFields(select.value);
        renderLivePreview();
      });
      updateGeneratorFields(select.value);
    }

    if (nifInput && nifStatus) {
      nifInput.addEventListener('input', () => {
        const res = validateSpanishId(nifInput.value);
        nifStatus.className = 'field-status ' + res.state;
        nifStatus.textContent = res.msg;
      });
    }

    form?.querySelectorAll('input, select, textarea').forEach((el) => {
      el.addEventListener('input', renderLivePreview);
    });

    // Un único listener submit (evita descargas duplicadas)
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      generateAndDownloadPdf();
    });

    document.getElementById('btnFillSample')?.addEventListener('click', fillSampleData);
    document.getElementById('btnClearForm')?.addEventListener('click', () => {
      form?.reset();
      if (nifStatus) { nifStatus.textContent = ''; nifStatus.className = 'field-status'; }
      updateGeneratorFields(document.getElementById('templateType').value);
      renderLivePreview();
      showToast('Formulario vaciado');
    });

    if (togglePreview && previewPane) {
      if (window.innerWidth <= 780) previewPane.classList.add('mobile-collapsed');
      togglePreview.addEventListener('click', () => {
        const hidden = previewPane.classList.toggle('mobile-collapsed');
        togglePreview.textContent = hidden ? 'Ver vista previa' : 'Ocultar vista previa';
        if (!hidden) previewPane.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    renderLivePreview();
  }

  function openGeneratorWithTemplate(templateType) {
    switchView('generator');
    const select = document.getElementById('templateType');
    if (select) {
      select.value = templateType;
      updateGeneratorFields(templateType);
      renderLivePreview();
    }
  }

  function updateGeneratorFields(templateType) {
    const refLabel = document.getElementById('lblRefContrato');
    const refHint = document.getElementById('hintRefContrato');
    const fechaLabel = document.getElementById('lblFechaHecho');
    const cuantiaLabel = document.getElementById('lblCuantia');
    const cuantiaGroup = document.getElementById('groupCuantia');

    if (templateType === 'baja_suministro') {
      refLabel.textContent = 'N.º de contrato, línea o CUPS';
      refHint.textContent = 'Aparece en la parte superior de tu factura.';
      fechaLabel.textContent = 'Fecha prevista para la baja (opcional)';
      cuantiaGroup.hidden = true;
    } else if (templateType === 'reclamar_fianza') {
      refLabel.textContent = 'Dirección del piso alquilado';
      refHint.textContent = 'Ej.: Calle Princesa 10, 4.º B, Madrid.';
      fechaLabel.textContent = 'Fecha de entrega de llaves';
      cuantiaLabel.textContent = 'Importe de la fianza (€)';
      cuantiaGroup.hidden = false;
    } else if (templateType === 'instancia_general') {
      refLabel.textContent = 'Petición concreta o asunto';
      refHint.textContent = 'Ej.: Solicitud de licencia, certificado o devolución.';
      fechaLabel.textContent = 'Fecha o referencia anterior (opcional)';
      cuantiaGroup.hidden = true;
    } else {
      refLabel.textContent = 'N.º de pedido, ticket o factura';
      refHint.textContent = 'Código identificativo de la compra o servicio.';
      fechaLabel.textContent = 'Fecha de compra o incidencia';
      cuantiaLabel.textContent = 'Importe reclamado (€, opcional)';
      cuantiaGroup.hidden = false;
    }
  }

  function renderLivePreview() {
    const box = document.getElementById('letterPreview');
    if (!box || !window.HagaClicPDF) return;
    const payload = getGeneratorPayload();
    const c = window.HagaClicPDF.buildLetterContent(payload.template_type, payload);

    const bodyHtml = c.sections.map((s) => {
      if (s.type === 'h') return `<div class="a4-sec-h">${escapeHtml(s.text)}</div>`;
      if (s.type === 'cite') return `<p class="a4-cite">${escapeHtml(s.text)}</p>`;
      return `<p style="margin-bottom:0.35rem;">${escapeHtml(s.text)}</p>`;
    }).join('');

    box.innerHTML = `
      <div class="a4-kicker">${escapeHtml(c.kicker)}</div>
      <div class="a4-title">${escapeHtml(c.title)}</div>
      <div class="a4-parties">
        <div>
          <div class="a4-party-h">DE · REMITENTE</div>
          <div><strong>Nombre:</strong> ${escapeHtml(c.solNombre)}</div>
          <div><strong>Doc.:</strong> ${escapeHtml(c.solNif)}</div>
          <div><strong>Dir.:</strong> ${escapeHtml(c.solDir)}</div>
          <div><strong>Tel.:</strong> ${escapeHtml(c.solTel)}</div>
          <div><strong>Email:</strong> ${escapeHtml(c.solEmail)}</div>
        </div>
        <div>
          <div class="a4-party-h">A · DESTINATARIO</div>
          <div><strong>Entidad:</strong> ${escapeHtml(c.desNombre)}</div>
          ${c.desCif ? `<div><strong>CIF/NIF:</strong> ${escapeHtml(c.desCif)}</div>` : ''}
          <div><strong>Dpto.:</strong> ${escapeHtml(c.desDir)}</div>
          <div><strong>Fecha:</strong> ${escapeHtml(c.ciudad)}, ${escapeHtml(c.fechaHoy)}</div>
        </div>
      </div>
      <div class="a4-asunto">${escapeHtml(c.asunto)}</div>
      ${bodyHtml}
      <div class="a4-sign">
        <p>En ${escapeHtml(c.ciudad)}, a ${escapeHtml(c.fechaHoy)}.</p>
        ${State.signatureData && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(State.signatureData)
          ? `<img class="a4-sig-img" src="${State.signatureData}" alt="Firma manuscrita">`
          : '<div class="a4-sign-line"></div>'}
        <div><strong>Fdo.: ${escapeHtml(c.solNombre)}</strong></div>
        <div style="color:#5b656f;">${escapeHtml(c.solNif)}</div>
      </div>
    `;

    const modeTag = document.getElementById('previewModeTag');
    if (modeTag) modeTag.textContent = State.isStatic ? 'PDF local en navegador' : 'PDF servidor + vista en vivo';
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 2500);
  }

  function generateAndDownloadPdf() {
    const errBox = document.getElementById('generatorError');
    const btn = document.getElementById('btnSubmitPdf');
    const payload = getGeneratorPayload();

    const showErr = (msg, focusId) => {
      if (errBox) {
        errBox.textContent = msg;
        errBox.hidden = false;
      }
      if (focusId) document.getElementById(focusId)?.focus();
    };
    if (errBox) errBox.hidden = true;

    if (!payload.solicitante_nombre) return showErr('Indica tu nombre y apellidos en «Tus datos».', 'solicitanteNombre');
    if (!payload.solicitante_nif) return showErr('Indica tu DNI, NIE o pasaporte en «Tus datos».', 'solicitanteNif');
    if (!payload.destinatario_nombre) return showErr('Indica el nombre de la empresa, casero u organismo destinatario.', 'destinatarioNombre');
    if (payload.solicitante_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.solicitante_email)) {
      return showErr('El correo electrónico no parece válido.', 'solicitanteEmail');
    }

    const filename = `carta_hagaclic_${payload.template_type}.pdf`;
    const downloadClientFallback = () => {
      const blob = window.HagaClicPDF.generatePdfBlob(payload.template_type, payload);
      triggerBlobDownload(blob, filename);
      showToast('Carta oficial generada en PDF');
    };

    if (State.isStatic) {
      downloadClientFallback();
      return;
    }

    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Generando PDF…';

    fetch('/api/generar-carta-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((res) => {
        if (!res.ok) return res.json().then((j) => { throw new Error(j.error || 'Error generando PDF'); });
        return res.blob();
      })
      .then((blob) => {
        triggerBlobDownload(blob, filename);
        showToast('Carta oficial descargada en PDF');
      })
      .catch((err) => {
        // Si falló la red o el servidor no responde, usamos el generador PDF autónomo
        if (err && err.name === 'TypeError' && window.HagaClicPDF) {
          downloadClientFallback();
        } else {
          showErr(err.message || 'No se pudo generar el PDF.');
        }
      })
      .finally(() => {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      });
  }

  function fillSampleData() {
    const tpl = document.getElementById('templateType').value;
    document.getElementById('solicitanteNombre').value = 'María García López';
    document.getElementById('solicitanteNif').value = '12345678Z';
    document.getElementById('solicitanteDireccion').value = 'Calle Gran Vía 24, 3.º B, 28013 Madrid';
    document.getElementById('solicitanteTelefono').value = '612 345 678';
    document.getElementById('solicitanteEmail').value = 'maria.garcia@ejemplo.es';
    document.getElementById('ciudadFirma').value = 'Madrid';

    const nifStatus = document.getElementById('nifStatus');
    if (nifStatus) { nifStatus.className = 'field-status valid'; nifStatus.textContent = 'DNI válido'; }

    if (tpl === 'baja_suministro') {
      document.getElementById('destinatarioNombre').value = 'Operadora Telecom S.A.';
      document.getElementById('destinatarioCif').value = 'A28015865';
      document.getElementById('destinatarioDireccion').value = 'Servicio de Bajas y Atención al Cliente';
      document.getElementById('referenciaContrato').value = 'TEL-889900 · Lín. 912345678';
      document.getElementById('fechaHecho').value = new Date().toLocaleDateString('es-ES');
      document.getElementById('explicacionHechos').value = 'Cumplido el periodo pactado, solicito la baja definitiva del servicio de fibra y línea fija en el plazo legal de 2 días hábiles, rogando instrucciones para devolver el router.';
    } else if (tpl === 'reclamar_fianza') {
      document.getElementById('destinatarioNombre').value = 'Juan Propietario Arrendador';
      document.getElementById('destinatarioCif').value = '';
      document.getElementById('destinatarioDireccion').value = 'Calle Alcalá 50, 1.º A, Madrid';
      document.getElementById('referenciaContrato').value = 'Calle Princesa 10, 4.º B, Madrid';
      document.getElementById('fechaHecho').value = '15 de noviembre de 2026';
      document.getElementById('cuantia').value = '850,00';
      document.getElementById('explicacionHechos').value = 'Transcurrido más de un mes natural desde la entrega de llaves sin facturas de desperfectos, requiero la devolución íntegra de la fianza legal depositada más los intereses devengados.';
    } else if (tpl === 'instancia_general') {
      document.getElementById('destinatarioNombre').value = 'Ayuntamiento de Madrid — Distrito Centro';
      document.getElementById('destinatarioCif').value = 'P2807900B';
      document.getElementById('destinatarioDireccion').value = 'Oficina de Atención a la Ciudadanía';
      document.getElementById('referenciaContrato').value = 'Autorización de vado / obra menor';
      document.getElementById('fechaHecho').value = new Date().toLocaleDateString('es-ES');
      document.getElementById('explicacionHechos').value = 'Que habiendo reunido la documentación técnica requerida, solicito que se admita este escrito y se conceda la autorización correspondiente.';
    } else {
      document.getElementById('destinatarioNombre').value = 'Comercial Electrodomésticos S.L.';
      document.getElementById('destinatarioCif').value = 'B12345678';
      document.getElementById('destinatarioDireccion').value = 'Departamento de Garantías y Postventa';
      document.getElementById('referenciaContrato').value = 'Factura FAC-2026-0045';
      document.getElementById('fechaHecho').value = '10 de septiembre de 2026';
      document.getElementById('cuantia').value = '349,00';
      document.getElementById('explicacionHechos').value = 'El televisor adquirido presenta un fallo en la pantalla dentro de la garantía legal de 3 años. Solicito reparación o sustitución sin coste en el plazo de 10 días hábiles.';
    }

    renderLivePreview();
    showToast('Datos de ejemplo cargados');
  }

  // ========================================================================
  // 6. Mis Trámites (Diálogo nativo + Timeline + Exportar / Limpiar)
  // ========================================================================
  function initSaveDialog() {
    const dlg = document.getElementById('saveTramiteDialog');
    const form = document.getElementById('saveTramiteForm');
    document.getElementById('btnCancelSaveTop')?.addEventListener('click', () => dlg?.close('cancel'));

    dlg?.addEventListener('close', () => {
      const rv = dlg.returnValue;
      dlg.returnValue = '';
      if (rv !== 'save') return;

      const id = document.getElementById('saveTramiteId').value.trim();
      const titulo = document.getElementById('saveTramiteTitle').value.trim();
      const days = Math.max(1, Math.min(3650, parseInt(document.getElementById('saveTramiteDays').value, 10) || 30));
      const notes = document.getElementById('saveTramiteNotes').value.trim();
      if (!titulo) return;

      saveTramiteToStorage(id, titulo, days, notes);
    });

    form?.addEventListener('submit', (e) => {
      const submitter = e.submitter;
      if (submitter && submitter.value === 'cancel') return;
      if (!document.getElementById('saveTramiteTitle').value.trim()) e.preventDefault();
    });
  }

  function openSaveDialog(id, titulo, days, notes) {
    const dlg = document.getElementById('saveTramiteDialog');
    if (!dlg) return;
    document.getElementById('saveTramiteId').value = id;
    document.getElementById('saveTramiteTitle').value = titulo;
    document.getElementById('saveTramiteDays').value = String(days || 30);
    document.getElementById('saveTramiteNotes').value = notes || '';
    const existing = State.savedTramites.find((x) => x.id === id);
    document.getElementById('saveDialogHeading').textContent = existing ? 'Editar trámite guardado' : 'Guardar en Mis Trámites';
    dlg.showModal();
  }

  function saveTramiteToStorage(id, titulo, daysDeadline, notes) {
    const now = new Date();
    const deadline = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysDeadline);
    const idx = State.savedTramites.findIndex((x) => x.id === id);

    if (idx >= 0) {
      State.savedTramites[idx] = {
        ...State.savedTramites[idx],
        titulo,
        fechaLimite: deadline.toISOString(),
        notas: notes,
      };
      showToast('Trámite actualizado');
    } else {
      State.savedTramites.unshift({
        id,
        titulo,
        fechaInicio: now.toISOString(),
        fechaLimite: deadline.toISOString(),
        notas: notes,
        completado: false,
        stepsCompleted: [],
      });
      showToast('Guardado en Mis Trámites');
    }

    writeStorageJSON(STORAGE_KEYS.saved, State.savedTramites);
    updateSavedBadge();
    renderSavedTramites();
    // Refrescar estado del botón de guardado en el catálogo
    if (!document.getElementById('viewCatalog').hidden) {
      performSearch(false);
    }
  }

  function initSavedActions() {
    document.getElementById('btnExportSaved')?.addEventListener('click', () => {
      if (!State.savedTramites.length) return showToast('No hay trámites para exportar');
      const blob = new Blob([JSON.stringify(State.savedTramites, null, 2)], { type: 'application/json' });
      triggerBlobDownload(blob, 'hagaclic_mis_tramites.json');
      showToast('Copia exportada en JSON');
    });

    document.getElementById('btnClearSaved')?.addEventListener('click', async () => {
      if (!State.savedTramites.length) return showToast('La lista ya está vacía');
      const ok = await showConfirm('Vaciar Mis Trámites', 'Se eliminarán todos tus expedientes guardados en este navegador. Esta acción no se puede deshacer.', 'Vaciar todo');
      if (!ok) return;
      State.savedTramites = [];
      writeStorageJSON(STORAGE_KEYS.saved, []);
      updateSavedBadge();
      renderSavedTramites();
      showToast('Lista vaciada');
    });
  }

  function updateSavedBadge() {
    const count = State.savedTramites.filter((x) => !x.completado).length;
    ['savedCountBadge', 'mobileSavedCountBadge'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = String(count);
      el.hidden = count === 0;
    });
  }

  function localDayDiff(targetDate) {
    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const targetMid = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate()).getTime();
    return Math.round((targetMid - todayMid) / 86400000);
  }

  function renderSavedTramites() {
    const container = document.getElementById('savedListContainer');
    if (!container) return;

    if (!State.savedTramites.length) {
      container.innerHTML = `
        <div class="empty-saved">
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
          <h3>Sin expedientes guardados todavía</h3>
          <p>Guarda cualquier guía del catálogo para seguir sus pasos, añadir notas y controlar cuántos días te quedan.</p>
          <button type="button" class="btn-primary" id="btnEmptyExplore">Explorar catálogo</button>
        </div>
      `;
      container.querySelector('#btnEmptyExplore')?.addEventListener('click', () => switchView('catalog'));
      return;
    }

    container.innerHTML = State.savedTramites.map((t, idx) => {
      const deadline = new Date(t.fechaLimite);
      const diffDays = localDayDiff(deadline);
      const catalogItem = State.allTramites.find((x) => x.id === t.id);
      const steps = catalogItem ? catalogItem.pasos || [] : [];
      const stepsCompleted = Array.isArray(t.stepsCompleted) ? t.stepsCompleted : [];
      const totalSteps = steps.length || 1;
      const doneCount = steps.length ? Math.min(stepsCompleted.length, totalSteps) : (t.completado ? 1 : 0);
      const pct = Math.round((doneCount / totalSteps) * 100);
      const isDone = Boolean(t.completado || (steps.length > 0 && doneCount === totalSteps));

      let pillClass = 'safe';
      let pillText = `En plazo · ${diffDays} días`;
      if (isDone) { pillClass = 'done'; pillText = 'Completado'; }
      else if (diffDays < 0) { pillClass = 'urgent'; pillText = `Vencido (${Math.abs(diffDays)} días)`; }
      else if (diffDays === 0) { pillClass = 'urgent'; pillText = 'Vence hoy'; }
      else if (diffDays <= 5) { pillClass = 'urgent'; pillText = `Urgente · ${diffDays} días`; }
      else if (diffDays <= 15) { pillClass = 'warning'; pillText = `Atención · ${diffDays} días`; }

      const r = 26;
      const circ = 2 * Math.PI * r;
      const offset = circ - (pct / 100) * circ;
      const strokeColor = isDone ? 'var(--success)' : 'var(--accent)';

      const stepsHtml = steps.length
        ? `<div class="timeline-steps">${steps.map((s, si) => {
            const checked = stepsCompleted.includes(si);
            return `
              <div class="t-step ${checked ? 'done' : ''}">
                <span class="t-step-label">${escapeHtml(s.titulo)}</span>
                <button type="button" class="t-step-btn" data-toggle-step="${idx}:${si}">${checked ? 'Deshacer' : 'Hecho'}</button>
              </div>
            `;
          }).join('')}</div>`
        : '';

      return `
        <article class="timeline-card ${isDone ? 'is-complete' : ''}">
          <div class="timeline-head">
            <div style="min-width:0;flex:1;">
              <h3 class="timeline-title">${escapeHtml(t.titulo)}</h3>
              <div class="timeline-meta">
                <span class="deadline-pill ${pillClass}">${escapeHtml(pillText)}</span>
                <span>Inicio: ${escapeHtml(new Date(t.fechaInicio).toLocaleDateString('es-ES'))}</span>
                <span>Límite: ${escapeHtml(deadline.toLocaleDateString('es-ES'))}</span>
              </div>
              ${t.notas ? `<p class="timeline-note"><strong>Nota:</strong> ${escapeHtml(t.notas)}</p>` : ''}
            </div>
            <div class="donut-wrap" aria-label="Progreso ${pct}%">
              <svg width="64" height="64">
                <circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--border)" stroke-width="5"></circle>
                <circle cx="32" cy="32" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="5"
                  stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" stroke-linecap="round"></circle>
              </svg>
              <span class="donut-num">${pct}%</span>
            </div>
          </div>
          ${stepsHtml}
          <div class="timeline-actions">
            ${catalogItem ? `<button type="button" class="btn-secondary" data-view-saved="${escapeHtml(t.id)}">Ver guía</button>` : ''}
            <button type="button" class="btn-secondary" data-edit-saved="${idx}">Editar</button>
            <button type="button" class="btn-secondary" data-ics-saved="${idx}">Calendario (.ics)</button>
            <button type="button" class="btn-secondary" data-complete-saved="${idx}">${isDone ? 'Reabrir' : 'Marcar completado'}</button>
            <button type="button" class="btn-ghost-danger" data-delete-saved="${idx}">Eliminar</button>
          </div>
        </article>
      `;
    }).join('');

    container.querySelectorAll('[data-toggle-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [ti, si] = btn.getAttribute('data-toggle-step').split(':').map(Number);
        const item = State.savedTramites[ti];
        if (!item) return;
        const arr = Array.isArray(item.stepsCompleted) ? [...item.stepsCompleted] : [];
        const p = arr.indexOf(si);
        if (p >= 0) arr.splice(p, 1);
        else arr.push(si);
        item.stepsCompleted = arr;
        const cat = State.allTramites.find((x) => x.id === item.id);
        const total = cat && cat.pasos ? cat.pasos.length : 0;
        // Fix: recalcular estado completado también al desmarcar
        item.completado = total > 0 && arr.length >= total;
        writeStorageJSON(STORAGE_KEYS.saved, State.savedTramites);
        updateSavedBadge();
        renderSavedTramites();
        if (item.completado) showToast('Trámite completado al 100%');
      });
    });

    container.querySelectorAll('[data-view-saved]').forEach((btn) => {
      btn.addEventListener('click', () => openTramiteDetail(btn.getAttribute('data-view-saved')));
    });

    container.querySelectorAll('[data-edit-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = State.savedTramites[Number(btn.getAttribute('data-edit-saved'))];
        if (!item) return;
        const rem = Math.max(1, localDayDiff(new Date(item.fechaLimite)));
        openSaveDialog(item.id, item.titulo, rem, item.notas || '');
      });
    });

    container.querySelectorAll('[data-ics-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = State.savedTramites[Number(btn.getAttribute('data-ics-saved'))];
        if (item) downloadICS(new Date(item.fechaLimite), item.titulo);
      });
    });

    container.querySelectorAll('[data-complete-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = State.savedTramites[Number(btn.getAttribute('data-complete-saved'))];
        if (!item) return;
        item.completado = !item.completado;
        const cat = State.allTramites.find((x) => x.id === item.id);
        if (item.completado && cat && cat.pasos) item.stepsCompleted = cat.pasos.map((_, i) => i);
        else if (!item.completado) item.stepsCompleted = [];
        writeStorageJSON(STORAGE_KEYS.saved, State.savedTramites);
        updateSavedBadge();
        renderSavedTramites();
      });
    });

    container.querySelectorAll('[data-delete-saved]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.getAttribute('data-delete-saved'));
        const item = State.savedTramites[idx];
        if (!item) return;
        const ok = await showConfirm('Eliminar trámite', `¿Seguro que quieres quitar «${item.titulo}» de Mis Trámites?`, 'Eliminar');
        if (!ok) return;
        State.savedTramites.splice(idx, 1);
        writeStorageJSON(STORAGE_KEYS.saved, State.savedTramites);
        updateSavedBadge();
        renderSavedTramites();
        showToast('Trámite eliminado');
      });
    });
  }

  // ========================================================================
  // 7. Calculadora de Plazos (con Pascua / Viernes Santo) y Costes Reales
  // ========================================================================
  const PLAZO_DATA = {
    fianza: { dias: 30, tipo: 'naturales', nombre: 'Devolución de fianza al casero' },
    sucesiones: { months: 6, tipo: 'meses', nombre: 'Impuesto de Sucesiones' },
    desempleo: { dias: 15, tipo: 'habiles', nombre: 'Solicitud prestación desempleo SEPE' },
    consumo: { dias: 30, tipo: 'naturales', nombre: 'Respuesta reclamación consumo' },
    dgt_transfer: { dias: 30, tipo: 'naturales', nombre: 'Transferencia de vehículo DGT' },
    baja_suministro: { dias: 2, tipo: 'habiles', nombre: 'Baja de suministro teleco' },
    multa_dgt: { dias: 20, tipo: 'naturales', nombre: 'Pago reducido / alegaciones multa DGT' },
    administracion: { months: 3, tipo: 'meses', nombre: 'Silencio administrativo general' },
  };

  // Festivos nacionales fijos comunes en toda España (sin festivos autonómicos como 19/03)
  const FIXED_HOLIDAYS_ES = {
    '01-01': 'Año Nuevo',
    '01-06': 'Reyes',
    '05-01': 'Fiesta del Trabajo',
    '08-15': 'Asunción',
    '10-12': 'Fiesta Nacional',
    '11-01': 'Todos los Santos',
    '12-06': 'Constitución',
    '12-08': 'Inmaculada',
    '12-25': 'Navidad',
  };

  // Cálculo del Domingo de Pascua (algoritmo gregoriano Meeus)
  function easterSunday(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
  }

  function getHolidayLabel(date, ccaa) {
    const y = date.getFullYear();
    const mmdd = String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    if (FIXED_HOLIDAYS_ES[mmdd]) return FIXED_HOLIDAYS_ES[mmdd];

    const easter = easterSunday(y);
    const sameDay = (d) => date.getMonth() === d.getMonth() && date.getDate() === d.getDate();

    const goodFriday = new Date(y, easter.getMonth(), easter.getDate() - 2);
    if (sameDay(goodFriday)) return 'Viernes Santo';

    if (ccaa) {
      if (ccaa.jueves_santo) {
        const maundyThursday = new Date(y, easter.getMonth(), easter.getDate() - 3);
        if (sameDay(maundyThursday)) return `Jueves Santo (${ccaa.name})`;
      }
      if (ccaa.lunes_pascua) {
        const easterMonday = new Date(y, easter.getMonth(), easter.getDate() + 1);
        if (sameDay(easterMonday)) return `Lunes de Pascua (${ccaa.name})`;
      }
      const regionalMatch = (ccaa.festivos_fijos || []).find(([d]) => d === mmdd);
      if (regionalMatch) return `${regionalMatch[1]} (${ccaa.name})`;
    }
    return null;
  }

  function parseLocalDate(str) {
    const parts = (str || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function addWorkingDaysWithLog(startDate, days, ccaa) {
    const cur = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const skipped = [];
    let added = 0;
    while (added < days) {
      cur.setDate(cur.getDate() + 1);
      const dow = cur.getDay();
      if (dow === 0 || dow === 6) continue;
      const hol = getHolidayLabel(cur, ccaa);
      if (hol) {
        skipped.push(`${cur.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })} ${hol}`);
        continue;
      }
      added++;
    }
    return { deadline: cur, skipped };
  }

  function addMonthsClamped(startDate, months) {
    const targetMonth = startDate.getMonth() + months;
    const d = new Date(startDate.getFullYear(), targetMonth, 1);
    const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(startDate.getDate(), maxDay));
    return d;
  }

  function initCalculator() {
    const dateInput = document.getElementById('calcFechaInicio');
    if (dateInput) {
      const now = new Date();
      dateInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }

    document.querySelectorAll('.seg-tab[data-calc-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-calc-tab');
        document.querySelectorAll('.seg-tab').forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        document.getElementById('calcPanelPlazos').hidden = target !== 'plazos';
        document.getElementById('calcPanelCostes').hidden = target !== 'costes';
      });
    });

    const select = document.getElementById('calcTramiteSelect');
    const syncCustom = () => {
      const isCustom = select.value === 'custom';
      document.getElementById('calcCustomGroup').hidden = !isCustom;
      document.getElementById('calcCustomTypeGroup').hidden = !isCustom;
    };
    select?.addEventListener('change', syncCustom);
    syncCustom();

    document.getElementById('btnCalcDeadline')?.addEventListener('click', calculateDeadline);
    document.getElementById('btnExportIcs')?.addEventListener('click', () => {
      if (State.calcResult) downloadICS(State.calcResult.deadline, State.calcResult.nombre);
    });
    document.getElementById('btnCalcCosts')?.addEventListener('click', calculateCosts);
  }

  function openCalculatorWithPreset(preset, dias) {
    switchView('calculator');
    document.querySelector('.seg-tab[data-calc-tab="plazos"]')?.click();
    const select = document.getElementById('calcTramiteSelect');
    if (select) {
      if (preset && PLAZO_DATA[preset]) {
        select.value = preset;
      } else {
        select.value = 'custom';
        const dInput = document.getElementById('calcCustomDias');
        if (dInput) dInput.value = String(dias || 30);
      }
      select.dispatchEvent(new Event('change'));
    }
    calculateDeadline();
  }

  function calculateDeadline() {
    const tramiteType = document.getElementById('calcTramiteSelect').value;
    const startDate = parseLocalDate(document.getElementById('calcFechaInicio').value);
    if (!startDate) return showToast('Selecciona una fecha válida');

    const ccaa = getActiveCcaa();
    let deadline, nombre, desc;
    let skipped = [];

    if (tramiteType === 'custom') {
      const dias = Math.max(1, Math.min(3650, parseInt(document.getElementById('calcCustomDias').value, 10) || 30));
      const tipo = document.getElementById('calcCustomTipo').value;
      nombre = 'Plazo personalizado';
      if (tipo === 'habiles') {
        const res = addWorkingDaysWithLog(startDate, dias, ccaa);
        deadline = res.deadline;
        skipped = res.skipped;
      } else {
        deadline = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + dias);
      }
      desc = `${dias} días ${tipo === 'habiles' ? 'hábiles' : 'naturales'} desde el ${startDate.toLocaleDateString('es-ES')}.`;
    } else {
      const cfg = PLAZO_DATA[tramiteType];
      nombre = cfg.nombre;
      if (cfg.tipo === 'meses') {
        deadline = addMonthsClamped(startDate, cfg.months);
        desc = `${cfg.months} meses naturales desde el ${startDate.toLocaleDateString('es-ES')}.`;
      } else if (cfg.tipo === 'habiles') {
        const res = addWorkingDaysWithLog(startDate, cfg.dias, ccaa);
        deadline = res.deadline;
        skipped = res.skipped;
        desc = `${cfg.dias} días hábiles desde el ${startDate.toLocaleDateString('es-ES')}${ccaa ? ` (con festivos de ${ccaa.name})` : ' (festivos nacionales + Viernes Santo)'}.`;
      } else {
        deadline = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + cfg.dias);
        desc = `${cfg.dias} días naturales desde el ${startDate.toLocaleDateString('es-ES')}.`;
      }
    }

    const diffDays = localDayDiff(deadline);
    State.calcResult = { deadline, nombre };

    const formattedDate = deadline.toLocaleDateString('es-ES', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    });
    document.getElementById('calcResultDate').textContent = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
    const daysEl = document.getElementById('calcResultDays');
    if (diffDays > 0) {
      daysEl.innerHTML = `<span style="color:var(--success);font-weight:700;">Quedan ${diffDays} día${diffDays !== 1 ? 's' : ''}</span> — ${escapeHtml(desc)}`;
    } else if (diffDays === 0) {
      daysEl.innerHTML = `<span style="color:var(--danger);font-weight:800;">El plazo vence hoy</span> — ${escapeHtml(desc)}`;
    } else {
      daysEl.innerHTML = `<span style="color:var(--danger);font-weight:800;">Vencido hace ${Math.abs(diffDays)} día${Math.abs(diffDays) !== 1 ? 's' : ''}</span> — ${escapeHtml(desc)}`;
    }
    document.getElementById('calcResultNote').textContent = ccaa
      ? `Incluye festivos habituales de ${ccaa.name}. Verifica el calendario laboral anual oficial y añade los 2 festivos locales de tu municipio (art. 30 Ley 39/2015).`
      : 'Nota: elige tu Comunidad Autónoma arriba para descontar también festivos autonómicos; añade manualmente los 2 festivos locales (art. 30 Ley 39/2015).';

    const skipEl = document.getElementById('calcSkippedHolidays');
    if (skipEl) {
      if (skipped.length) {
        skipEl.innerHTML = `<span>Festivos descontados:</span> ${skipped.map((s) => `<span class="holiday-chip">${escapeHtml(s)}</span>`).join('')}`;
        skipEl.hidden = false;
      } else {
        skipEl.hidden = true;
      }
    }
    document.getElementById('calcResultBox').hidden = false;
  }

  function escapeICS(str) {
    return String(str || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }

  function downloadICS(deadline, title) {
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    const fmtUtc = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

    const start = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate(), 9, 0, 0);
    const end = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate(), 10, 0, 0);
    const uid = `hagaclic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@hagaclic.es`;

    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//HagaClic//Plazos//ES',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${fmtUtc(new Date())}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${escapeICS('PLAZO: ' + title)}`,
      `DESCRIPTION:${escapeICS('Fecha límite estimada para "' + title + '". Generado con HagaClic.')}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeICS('Mañana vence el plazo: ' + title)}`,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const slug = (title || 'plazo').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').slice(0, 40);
    triggerBlobDownload(blob, `plazo_${slug}.ics`);
    showToast('Evento (.ics) descargado');
  }

  const COST_DATA = {
    dni: {
      nombre: 'Renovación del DNI',
      items: [
        ['Tasa oficial Policía Nacional', '12,00 €'],
        ['Fotografía carnet (fotomatón)', '4,00 – 6,00 €'],
        ['Volante empadronamiento (si cambio domicilio)', 'Gratuito'],
        ['Exención familia numerosa o cambio de datos', '0,00 €'],
        ['TOTAL HABITUAL ESTIMADO', '12,00 – 18,00 €'],
      ],
    },
    pasaporte: {
      nombre: 'Renovación del Pasaporte',
      items: [
        ['Tasa oficial Pasaporte', '30,00 €'],
        ['Fotografía carnet', '4,00 – 6,00 €'],
        ['Familia numerosa / mayores de 70 años', '0,00 €'],
        ['TOTAL HABITUAL ESTIMADO', '34,00 – 36,00 €'],
      ],
    },
    dgt_transfer: {
      nombre: 'Transferencia de vehículo (DGT)',
      items: [
        ['Tasa DGT 1.5 (turismos y motos)', '55,70 €'],
        ['Tasa DGT 1.2 (ciclomotores, alternativa)', '27,85 €'],
        ['Informe de vehículo DGT (opcional, recomendado)', '8,67 €'],
        ['Tasa DGT 4.1 (notificación de venta vendedor)', '8,67 €'],
        ['Impuesto ITP (modelo 620/621 autonómico)', 'Variable CC.AA.'],
        ['TOTAL SIN GESTORÍA (turismo)', '64,37 € + ITP'],
      ],
    },
    sucesiones: {
      nombre: 'Herencia y Sucesiones',
      items: [
        ['Certificado Literal de Defunción (Registro Civil)', 'Gratuito'],
        ['Últimas Voluntades (modelo 790-006)', '3,86 €'],
        ['Seguros de fallecimiento (modelo 790-006)', '3,86 €'],
        ['Notaría y Registro de la Propiedad', 'Según masa hereditaria'],
        ['Impuesto de Sucesiones y Plusvalía municipal', 'Variable CC.AA. / municipio'],
        ['COSTE MÍNIMO ADMINISTRATIVO', '7,72 € + notaría/imp.'],
      ],
    },
    empadronamiento: {
      nombre: 'Empadronamiento municipal',
      items: [
        ['Alta o cambio en el Padrón Municipal', 'Gratuito'],
        ['Volante / certificado de empadronamiento', 'Gratuito'],
        ['TOTAL', '0,00 €'],
      ],
    },
    extranjeria_nie: {
      nombre: 'Extranjería (NIE y TIE)',
      items: [
        ['Cita previa en sede icpplus', 'Gratuita'],
        ['Modelo 790-012 · Asignación de NIE', '9,84 €'],
        ['Modelo 790-012 · Certificado UE / Familiar UE', '12,00 €'],
        ['Modelo 790-012 · TIE primera concesión', '16,08 €'],
        ['Modelo 790-012 · TIE renovación', '19,30 €'],
        ['Modelo 790-012 · TIE larga duración', '21,87 €'],
        ['Modelo 790-052 · Autorización por arraigo', '38,28 €'],
      ],
    },
  };

  function calculateCosts() {
    const key = document.getElementById('calcCosteTramite').value;
    const data = COST_DATA[key];
    const box = document.getElementById('costResultBox');
    if (!data || !box) return;
    const ccaa = getActiveCcaa();
    const rows = data.items.map(([lbl, val]) => [lbl, val]);
    let extraNote = '';

    if (key === 'dgt_transfer' && ccaa) {
      rows[4] = [`ITP general orientativo en ${ccaa.name}`, ccaa.itp_general];
      extraNote = ` En ${ccaa.name}: ${ccaa.itp_nota}`;
    } else if (key === 'sucesiones' && ccaa) {
      extraNote = ` En ${ccaa.name}: ${ccaa.sucesiones_nota}`;
    }

    const linkHtml = ccaa && (key === 'dgt_transfer' || key === 'sucesiones')
      ? ` <a href="${escapeHtml(safeUrl(ccaa.sede_url))}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);font-weight:700;">Sede de ${escapeHtml(ccaa.name)} ↗</a>`
      : '';

    box.innerHTML = `
      <div class="cost-sheet-head">${escapeHtml(data.nombre)}${ccaa && (key === 'dgt_transfer' || key === 'sucesiones') ? ` · ${escapeHtml(ccaa.name)}` : ''}</div>
      ${rows.map(([lbl, val]) => `<div class="cost-row"><span>${escapeHtml(lbl)}</span><span class="cost-val">${escapeHtml(val)}</span></div>`).join('')}
      <div class="cost-foot">Tasas estatales contrastadas (diciembre 2026).${escapeHtml(extraNote)}${linkHtml}</div>
    `;
    box.hidden = false;
  }

  // ========================================================================
  // 8. Compartir (<dialog> nativo + QR real ISO 18004)
  // ========================================================================
  function getShareUrl(tramiteId) {
    const u = new URL(window.location.href);
    u.search = '';
    u.hash = '';
    if (tramiteId) u.searchParams.set('tramite', tramiteId);
    return u.toString();
  }

  function initShareDialog() {
    const dlg = document.getElementById('shareDialog');
    document.getElementById('btnCloseShare')?.addEventListener('click', () => dlg?.close());

    if (navigator.share) {
      document.getElementById('btnShareNative').hidden = false;
    }

    document.getElementById('btnShareNative')?.addEventListener('click', async () => {
      if (!State.shareData) return;
      try {
        await navigator.share({
          title: State.shareData.titulo,
          text: State.shareData.resumen,
          url: State.shareData.url,
        });
        dlg?.close();
      } catch {
        // Usuario canceló
      }
    });

    document.getElementById('btnShareWhatsApp')?.addEventListener('click', () => {
      if (!State.shareData) return;
      const text = `*${State.shareData.titulo}*\n${State.shareData.resumen}\n\n${State.shareData.url}\n(Vía HagaClic)`;
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
      dlg?.close();
    });

    document.getElementById('btnShareEmail')?.addEventListener('click', () => {
      if (!State.shareData) return;
      const subject = `Guía de trámite: ${State.shareData.titulo}`;
      const body = `Te comparto esta guía de HagaClic:\n\n${State.shareData.titulo}\n${State.shareData.resumen}\n\n${State.shareData.url}`;
      window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      dlg?.close();
    });

    document.getElementById('btnShareCopy')?.addEventListener('click', () => {
      if (!State.shareData) return;
      const url = State.shareData.url;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
          showToast('Enlace copiado al portapapeles');
          dlg?.close();
        }).catch(() => fallbackCopy(url));
      } else {
        fallbackCopy(url);
      }
    });

    document.getElementById('btnSharePrint')?.addEventListener('click', () => {
      dlg?.close();
      setTimeout(() => window.print(), 200);
    });
  }

  function fallbackCopy(text) {
    const input = document.getElementById('shareUrlReadonly');
    if (input) {
      input.select();
      showToast('Selecciona y copia el enlace (Ctrl+C)');
    }
  }

  function openShareModal(titulo, resumen, tramiteId) {
    const dlg = document.getElementById('shareDialog');
    if (!dlg) return;
    const url = getShareUrl(tramiteId);
    State.shareData = { titulo, resumen, url };

    document.getElementById('shareSubtitle').textContent = titulo;
    document.getElementById('shareUrlReadonly').value = url;

    const canvas = document.getElementById('shareQrCanvas');
    if (canvas && window.HagaClicQR) {
      const ok = window.HagaClicQR.renderQRToCanvas(canvas, url, { size: 148, fg: '#13222E', bg: '#FFFFFF' });
      canvas.hidden = !ok;
    }
    dlg.showModal();
  }

  // ========================================================================
  // 9. Asistente Conversacional (100% funcional en Flask y modo estático)
  // ========================================================================
  const QUICK_PROMPTS = [
    '¿Cómo pedir el Ingreso Mínimo Vital?',
    'Quiero recurrir una multa de la DGT',
    'Alta de autónomos en Hacienda y Seguridad Social',
    'Permiso de maternidad o paternidad',
    'Nacionalidad española por residencia',
    'El ayuntamiento no me contesta: silencio administrativo',
  ];

  function setChatOpen(open) {
    const panel = document.getElementById('chatbotPanel');
    const fab = document.getElementById('chatbotFab');
    if (!panel) return;
    State.chatOpen = open;
    panel.hidden = !open;
    fab?.setAttribute('aria-expanded', String(open));
    if (open) {
      if (!State.chatHistory.length) renderChatWelcome();
      else renderChatHistory();
      setTimeout(() => document.getElementById('chatbotInput')?.focus(), 80);
    }
  }

  function initChatbot() {
    document.getElementById('chatbotFab')?.addEventListener('click', () => setChatOpen(!State.chatOpen));
    document.getElementById('chatbotClose')?.addEventListener('click', () => setChatOpen(false));
    document.getElementById('chatbotClear')?.addEventListener('click', () => {
      State.chatHistory = [];
      writeStorageJSON(STORAGE_KEYS.chat, []);
      renderChatWelcome();
      showToast('Conversación reiniciada');
    });
    document.getElementById('chatbotSend')?.addEventListener('click', () => sendChatMessage());
    document.getElementById('chatbotInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendChatMessage();
      }
    });
  }

  function renderChatWelcome() {
    const box = document.getElementById('chatbotMessages');
    if (!box) return;
    box.innerHTML = '';
    appendChatDOM(
      'bot',
      'Hola, soy el **Asistente HagaClic**. Pregúntame sobre cualquier trámite, ayuda, pensión, tributo, gestión de tráfico, extranjería o ayuntamientos en España.'
    );
    const wrap = document.createElement('div');
    wrap.className = 'chat-chips-box';
    wrap.id = 'chatSuggestionsBox';

    const title = document.createElement('span');
    title.className = 'chat-chips-title';
    title.textContent = 'Consultas frecuentes';
    wrap.appendChild(title);

    const chips = document.createElement('div');
    chips.className = 'chat-chips';
    QUICK_PROMPTS.forEach((promptText) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chat-chip';
      btn.textContent = promptText;
      btn.addEventListener('click', () => {
        wrap.remove();
        sendChatMessage(promptText);
      });
      chips.appendChild(btn);
    });
    wrap.appendChild(chips);
    box.appendChild(wrap);
    box.scrollTop = box.scrollHeight;
  }

  function formatSafeChatMarkdown(raw) {
    let text = escapeHtml(raw || '');
    text = text.replace(/^### (.*)$/gm, '<h4>$1</h4>');
    text = text.replace(/^## (.*)$/gm, '<h3>$1</h3>');
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s"'<>)]+)\)/g, (_m, lbl, url) => {
      const cleanRawUrl = url.replace(/&amp;/g, '&');
      return `<a href="${escapeHtml(safeUrl(cleanRawUrl))}" target="_blank" rel="noopener noreferrer">${lbl}</a>`;
    });
    text = text.replace(/^(?:•|-|\d+\.)\s+(.*)$/gm, '<li>$1</li>');
    text = text.replace(/(<li>[\s\S]*?<\/li>)+/g, (m) => `<ul>${m}</ul>`);
    text = text.replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
    return text;
  }

  function appendChatDOM(role, text, actions) {
    const box = document.getElementById('chatbotMessages');
    if (!box) return;
    const msg = document.createElement('div');
    msg.className = `chat-msg ${role === 'bot' ? 'bot' : 'user'}`;
    if (role === 'bot') {
      msg.innerHTML = formatSafeChatMarkdown(text);
    } else {
      msg.textContent = text;
    }

    if (role === 'bot' && Array.isArray(actions) && actions.length) {
      const list = document.createElement('div');
      list.className = 'chat-action-list';
      actions.forEach((a, i) => {
        if (!a || typeof a !== 'object') return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `chat-action-btn ${i === 0 ? 'primary' : ''}`;
        btn.textContent = String(a.label || 'Abrir');
        btn.addEventListener('click', () => handleChatAction(a));
        list.appendChild(btn);
      });
      msg.appendChild(list);
    }

    box.appendChild(msg);
    box.scrollTop = box.scrollHeight;
  }

  function renderChatHistory() {
    const box = document.getElementById('chatbotMessages');
    if (!box) return;
    box.innerHTML = '';
    State.chatHistory.forEach((m) => appendChatDOM(m.role, m.text, m.actions));
  }

  function pushChat(role, text, actions) {
    State.chatHistory.push({ role, text, actions });
    if (State.chatHistory.length > 30) State.chatHistory = State.chatHistory.slice(-30);
    writeStorageJSON(STORAGE_KEYS.chat, State.chatHistory);
    appendChatDOM(role, text, actions);
  }

  function showTyping() {
    const box = document.getElementById('chatbotMessages');
    if (!box) return;
    const t = document.createElement('div');
    t.className = 'chat-typing';
    t.id = 'chatTypingDots';
    t.innerHTML = '<span></span><span></span><span></span>';
    box.appendChild(t);
    box.scrollTop = box.scrollHeight;
  }

  function hideTyping() {
    document.getElementById('chatTypingDots')?.remove();
  }

  function sendChatMessage(preset) {
    const input = document.getElementById('chatbotInput');
    const text = (preset !== undefined ? preset : input.value).trim();
    if (!text) return;
    input.value = '';
    document.getElementById('chatSuggestionsBox')?.remove();

    pushChat('user', text);
    showTyping();

    if (State.isStatic && window.HagaClicEngine) {
      setTimeout(() => {
        hideTyping();
        const res = window.HagaClicEngine.answerAssistant(window.__HAGACLIC_DATA__, text);
        pushChat('bot', res.respuesta, res.acciones);
      }, 180);
      return;
    }

    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text,
        history: State.chatHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
      }),
    })
      .then((r) => {
        if (!r.ok) throw new Error('server error');
        return r.json();
      })
      .then((data) => {
        hideTyping();
        if (data && data.respuesta) {
          pushChat('bot', data.respuesta, data.acciones);
        } else {
          pushChat('bot', 'No pude interpretar la consulta. Reformúlala o abre una Instancia General en PDF.', [
            { label: 'Redactar Instancia General PDF', tipo: 'generar_pdf', template: 'instancia_general' },
          ]);
        }
      })
      .catch(() => {
        hideTyping();
        // Degradación elegante: si no hay servidor pero tenemos motor local, responder igual
        if (window.HagaClicEngine && window.__HAGACLIC_DATA__) {
          const res = window.HagaClicEngine.answerAssistant(window.__HAGACLIC_DATA__, text);
          pushChat('bot', res.respuesta, res.acciones);
        } else {
          pushChat('bot', 'Error temporal de conexión. Puedes redactar una Instancia Oficial o explorar el catálogo.', [
            { label: 'Redactar Instancia General PDF', tipo: 'generar_pdf', template: 'instancia_general' },
            { label: 'Ver catálogo de trámites', tipo: 'ir_catalogo' },
          ]);
        }
      });
  }

  function handleChatAction(action) {
    if (!action || !action.tipo) return;
    switch (action.tipo) {
      case 'ver_tramite':
        if (action.id) {
          setChatOpen(false);
          openTramiteDetail(action.id);
        }
        break;
      case 'generar_pdf':
        setChatOpen(false);
        openGeneratorWithTemplate(action.template || 'instancia_general');
        break;
      case 'calculadora':
      case 'ir_calculadora':
        setChatOpen(false);
        openCalculatorWithPreset(action.preset || null, action.dias || 30);
        break;
      case 'link_externo':
        if (action.url) {
          window.open(safeUrl(action.url), '_blank', 'noopener,noreferrer');
        }
        break;
      case 'ir_catalogo':
        setChatOpen(false);
        switchView('catalog');
        break;
      default:
        break;
    }
  }
})();
