(() => {
  'use strict';

  if (window.__pagePulseReaderLoaded) return;
  window.__pagePulseReaderLoaded = true;

  const SPEED_STEPS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEMPLATE',
    'SVG',
    'MATH',
    'TEXTAREA',
    'INPUT',
    'SELECT',
    'OPTION',
    'BUTTON',
    'IFRAME',
    'OBJECT',
    'EMBED',
    'CANVAS',
    'VIDEO',
    'AUDIO',
    'HEAD',
    'META',
    'LINK',
  ]);

  const BLOCK_TAGS = new Set([
    'P',
    'DIV',
    'SECTION',
    'ARTICLE',
    'MAIN',
    'HEADER',
    'FOOTER',
    'ASIDE',
    'BLOCKQUOTE',
    'PRE',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'UL',
    'OL',
    'DL',
    'DT',
    'DD',
    'TABLE',
    'TR',
    'TD',
    'TH',
    'FIGCAPTION',
    'ADDRESS',
    'HR',
    'BR',
  ]);

  const ABBREVIATIONS = new Set([
    'mr',
    'mrs',
    'ms',
    'dr',
    'prof',
    'sr',
    'jr',
    'st',
    'vs',
    'etc',
    'e.g',
    'i.e',
    'fig',
    'no',
    'vol',
    'inc',
    'ltd',
    'co',
    'corp',
    'jan',
    'feb',
    'mar',
    'apr',
    'jun',
    'jul',
    'aug',
    'sep',
    'sept',
    'oct',
    'nov',
    'dec',
  ]);

  const state = {
    pluginEnabled: true,
    status: 'idle', // 'idle' | 'playing' | 'paused'
    mode: null, // 'selection' | 'page' | null
    sentences: [], // [{ text, range, paragraphIndex, isFallbackOnly }]
    paragraphStarts: [],
    currentIndex: 0,
    pausedCharOffset: 0,
    pausedAudioTime: 0,
    lastAudioDuration: 0,
    isLoading: false,
    utteranceToken: 0,
    rate: 1.0,
    pitch: 1.0,
    pauseMs: 220,
    smartPhrasing: true,
    voiceURI: '',
    voiceProvider: 'browser', // 'browser' | 'openai' | 'elevenlabs' | 'custom'
    showFloatingPlayer: true,
    idleOpacity: 0.2,
    idleDelaySec: 3,
    floatingScale: 1.0,
    themeColor: '#10b981',
    includeListEnabled: true,
    includedSites: [],
    playerPos: null,
    lastCharIndexInUtterance: 0,
    currentUtteranceBaseOffset: 0,
    isHovered: false,
    isDragging: false,
    hasPendingSelection: false,
  };

  let overlayRoot = null;
  let shadowHost = null;
  let shadowRoot = null;
  let playerRefs = null;
  let resizeRaf = null;
  let toastTimer = null;
  let idleTimer = null;
  let pauseTimer = null;
  let selectionDebounceTimer = null;
  let lastHintedSelection = '';
  let activeAudio = null;
  let audioCtx = null;
  let activeSource = null;
  let activeSourceStartCtxTime = 0;
  let activeSourceOffsetSec = 0;

  const supportsCustomHighlight =
    typeof CSS !== 'undefined' &&
    typeof CSS.highlights !== 'undefined' &&
    typeof Highlight !== 'undefined';

  // ---------------------------------------------------------------------------
  // Storage & Settings
  // ---------------------------------------------------------------------------

  async function loadSettings() {
    try {
      const data = await chrome.storage.local.get([
        'pluginEnabled',
        'rate',
        'pitch',
        'pauseMs',
        'smartPhrasing',
        'voiceURI',
        'voiceProvider',
        'showFloatingPlayer',
        'idleOpacity',
        'idleDelaySec',
        'floatingScale',
        'themeColor',
        'includeListEnabled',
        'includedSites',
        'playerPos',
      ]);
      if (typeof data.pluginEnabled === 'boolean') state.pluginEnabled = data.pluginEnabled;
      if (typeof data.rate === 'number' && Number.isFinite(data.rate)) {
        state.rate = clamp(data.rate, 0.5, 2.0);
      }
      if (typeof data.pitch === 'number' && Number.isFinite(data.pitch)) {
        state.pitch = clamp(data.pitch, 0.75, 1.3);
      }
      if (typeof data.pauseMs === 'number' && Number.isFinite(data.pauseMs)) {
        state.pauseMs = clamp(data.pauseMs, 0, 1200);
      }
      if (typeof data.smartPhrasing === 'boolean') state.smartPhrasing = data.smartPhrasing;
      if (typeof data.voiceURI === 'string') state.voiceURI = data.voiceURI;
      if (typeof data.voiceProvider === 'string') state.voiceProvider = data.voiceProvider;
      if (typeof data.showFloatingPlayer === 'boolean') {
        state.showFloatingPlayer = data.showFloatingPlayer;
      }
      if (typeof data.idleOpacity === 'number' && Number.isFinite(data.idleOpacity)) {
        state.idleOpacity = clamp(data.idleOpacity, 0.1, 1.0);
      }
      if (typeof data.idleDelaySec === 'number' && Number.isFinite(data.idleDelaySec)) {
        state.idleDelaySec = clamp(data.idleDelaySec, 1, 15);
      }
      if (typeof data.floatingScale === 'number' && Number.isFinite(data.floatingScale)) {
        state.floatingScale = clamp(data.floatingScale, 0.7, 1.6);
      }
      if (typeof data.themeColor === 'string' && /^#[0-9a-f]{6}$/i.test(data.themeColor)) {
        state.themeColor = data.themeColor;
      }
      if (typeof data.includeListEnabled === 'boolean') {
        state.includeListEnabled = data.includeListEnabled;
      }
      if (Array.isArray(data.includedSites)) {
        state.includedSites = data.includedSites;
      }
      if (
        data.playerPos &&
        typeof data.playerPos.left === 'number' &&
        typeof data.playerPos.top === 'number'
      ) {
        state.playerPos = data.playerPos;
      }
    } catch {
      // ignore
    }
  }

  async function saveSettings(partial) {
    try {
      await chrome.storage.local.set(partial);
    } catch {
      // ignore
    }
  }

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  function normalizeDomainInput(raw) {
    return String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .split('?')[0]
      .split('#')[0];
  }

  function isCurrentSiteIncluded() {
    if (!state.includeListEnabled) return true;
    const host = (window.location.hostname || '').toLowerCase().replace(/^www\./, '');
    if (!host) return false;
    return state.includedSites.some((entry) => {
      if (!entry || entry.enabled === false) return false;
      const d = normalizeDomainInput(entry.domain);
      if (!d) return false;
      return host === d || host.endsWith(`.${d}`) || host.includes(d);
    });
  }

  function shouldShowFloatingPill() {
    return Boolean(state.pluginEnabled && state.showFloatingPlayer && isCurrentSiteIncluded());
  }

  function hexToRgb(hex) {
    const clean = (hex || '#10b981').replace('#', '');
    if (clean.length !== 6) return { r: 16, g: 185, b: 129 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function getContrastText(hex) {
    const { r, g, b } = hexToRgb(hex);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? '#0a0a0c' : '#ffffff';
  }

  function applyThemeAndScale() {
    const hex = state.themeColor || '#10b981';
    const { r, g, b } = hexToRgb(hex);
    const onAccent = getContrastText(hex);
    const docRoot = document.documentElement;
    docRoot.style.setProperty('--wr-accent-bg', `rgba(${r}, ${g}, ${b}, 0.28)`);
    docRoot.style.setProperty('--wr-accent-soft', `rgba(${r}, ${g}, ${b}, 0.12)`);
    docRoot.style.setProperty('--wr-accent-border', `rgba(${r}, ${g}, ${b}, 0.42)`);

    if (shadowHost) {
      shadowHost.style.setProperty('--wr-accent', hex);
      shadowHost.style.setProperty('--wr-accent-text', onAccent);
      shadowHost.style.setProperty('--wr-accent-soft', `rgba(${r}, ${g}, ${b}, 0.16)`);
      shadowHost.style.setProperty('--wr-accent-border', `rgba(${r}, ${g}, ${b}, 0.38)`);
    }
    if (playerRefs && playerRefs.pill) {
      playerRefs.pill.style.transform = `scale(${state.floatingScale})`;
      playerRefs.pill.style.transformOrigin = 'center center';
    }
  }

  // ---------------------------------------------------------------------------
  // Smart Natural Speech Preprocessor
  // ---------------------------------------------------------------------------

  function formatTextForSpeech(raw) {
    if (!state.smartPhrasing) return raw;
    return raw
      // Ranges like "4–5" or "10-20" -> "4 to 5"
      .replace(/(\d+)\s*[–—-]\s*(\d+)/g, '$1 to $2')
      // Slashes between words like "trees/cacti/banyans" -> "trees or cacti or banyans"
      .replace(/(?<=[A-Za-z]{2})\/(?=[A-Za-z]{2})/g, ' or ')
      // Em-dashes -> natural pause
      .replace(/\s*[—–]\s*/g, ', ')
      // Parenthetical asides -> gentle comma pauses
      .replace(/\(\s*/g, ', ')
      .replace(/\s*\)/g, ', ')
      // Semicolons/colons -> natural breathing pause
      .replace(/:\s+/g, ', ')
      .replace(/;\s+/g, '. ')
      // Common abbreviations
      .replace(/\be\.g\.\s*/gi, 'for example, ')
      .replace(/\bi\.e\.\s*/gi, 'that is, ')
      .replace(/\betc\.\b/gi, 'etcetera')
      .replace(/\bvs\.\s*/gi, 'versus ')
      // Remove markdown/decorative bullets & extra punctuation
      .replace(/[•▪◦●■►]+/g, ' ')
      .replace(/\s+,\s*/g, ', ')
      .replace(/,{2,}/g, ',')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  // ---------------------------------------------------------------------------
  // DOM & Paragraph/Sentence Extraction
  // ---------------------------------------------------------------------------

  function isElementHidden(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.id === 'pagepulse-reader-host' || el.id === 'wr-highlight-overlay-root') {
      return true;
    }
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') {
      return true;
    }
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return true;
    if (parseFloat(style.opacity) === 0 && el.offsetHeight === 0) return true;
    return false;
  }

  function shouldSkipNode(node, isSelection) {
    let cur = node.parentElement;
    while (cur && cur !== document.documentElement) {
      if (cur.id === 'pagepulse-reader-host' || cur.id === 'wr-highlight-overlay-root') {
        return true;
      }
      if (SKIP_TAGS.has(cur.tagName)) return true;
      if (!isSelection && isElementHidden(cur)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function getNearestBlock(node) {
    let cur = node.parentElement;
    while (cur && cur !== document.body) {
      if (BLOCK_TAGS.has(cur.tagName)) return cur;
      cur = cur.parentElement;
    }
    return document.body;
  }

  function splitTextIntoSentenceSpans(text) {
    const spans = [];
    const len = text.length;
    if (len === 0) return spans;

    let start = 0;

    function pushSpan(rawStart, rawEnd) {
      let s = rawStart;
      let e = rawEnd;
      while (s < e && /\s/.test(text[s])) s++;
      while (e > s && /\s/.test(text[e - 1])) e--;
      if (e > s) {
        const piece = text.slice(s, e);
        if (/[\p{L}\p{N}]/u.test(piece)) {
          spans.push({ start: s, end: e });
        }
      }
    }

    for (let i = 0; i < len; i++) {
      const ch = text[i];

      if (ch === '\n' || ch === '\r') {
        pushSpan(start, i);
        start = i + 1;
        continue;
      }

      if (ch === '.' || ch === '!' || ch === '?') {
        let end = i + 1;
        while (end < len && '.!?'.includes(text[end])) end++;
        while (end < len && '"\')]}”’'.includes(text[end])) end++;

        const nextChar = end < len ? text[end] : '';
        const isBoundary = end === len || /\s/.test(nextChar);
        if (!isBoundary) {
          i = end - 1;
          continue;
        }

        if (ch === '.' && end === i + 1) {
          const before = text.slice(start, i).trimEnd();
          const lastWordMatch = before.match(/([A-Za-z.]+)$/);
          if (lastWordMatch) {
            const word = lastWordMatch[1].toLowerCase().replace(/^\.+/, '');
            if (ABBREVIATIONS.has(word) || word.length === 1) {
              continue;
            }
          }
        }

        pushSpan(start, end);
        start = end;
        i = end - 1;
      }
    }

    pushSpan(start, len);
    return spans;
  }

  function buildSentencesFromChunks(chunks) {
    if (chunks.length === 0) return { sentences: [], paragraphStarts: [] };

    const groups = [];
    let currentGroup = null;
    let currentBlock = null;

    for (const chunk of chunks) {
      const block = getNearestBlock(chunk.node);
      if (!currentGroup || block !== currentBlock) {
        currentGroup = [];
        groups.push(currentGroup);
        currentBlock = block;
      }
      currentGroup.push(chunk);
    }

    const sentences = [];
    const paragraphStarts = [];

    for (const group of groups) {
      let combined = '';
      const map = [];

      for (const item of group) {
        const cStart = combined.length;
        combined += item.text;
        const cEnd = combined.length;
        map.push({
          node: item.node,
          nodeOffsetStart: item.start,
          combinedStart: cStart,
          combinedEnd: cEnd,
        });
      }

      if (!combined.trim()) continue;

      const spans = splitTextIntoSentenceSpans(combined);
      if (spans.length === 0) continue;

      const paragraphIndex = paragraphStarts.length;
      const paraStartIndex = sentences.length;
      let addedInPara = 0;

      for (const span of spans) {
        const sentenceText = combined
          .slice(span.start, span.end)
          .replace(/\s+/g, ' ')
          .trim();
        if (!sentenceText) continue;

        const range = createRangeFromCombinedSpan(map, span.start, span.end);
        sentences.push({
          text: sentenceText,
          range,
          paragraphIndex,
          isFallbackOnly: false,
        });
        addedInPara++;
      }

      if (addedInPara > 0) {
        paragraphStarts.push(paraStartIndex);
      }
    }

    return { sentences, paragraphStarts };
  }

  function createRangeFromCombinedSpan(map, startIdx, endIdx) {
    let startEntry = null;
    let startOffset = 0;
    let endEntry = null;
    let endOffset = 0;

    for (const entry of map) {
      if (!startEntry && startIdx >= entry.combinedStart && startIdx < entry.combinedEnd) {
        startEntry = entry;
        startOffset = entry.nodeOffsetStart + (startIdx - entry.combinedStart);
      }
      if (endIdx > entry.combinedStart && endIdx <= entry.combinedEnd) {
        endEntry = entry;
        endOffset = entry.nodeOffsetStart + (endIdx - entry.combinedStart);
      }
    }

    if (!startEntry || !endEntry) return null;

    try {
      const range = document.createRange();
      range.setStart(
        startEntry.node,
        clamp(startOffset, 0, startEntry.node.nodeValue.length)
      );
      range.setEnd(
        endEntry.node,
        clamp(endOffset, 0, endEntry.node.nodeValue.length)
      );
      return range;
    } catch {
      return null;
    }
  }

  function extractFromSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

    const selectedTextCheck = sel.toString().trim();
    if (!selectedTextCheck) return null;

    const allChunks = [];

    for (let r = 0; r < sel.rangeCount; r++) {
      const range = sel.getRangeAt(r);
      if (range.collapsed) continue;

      const common =
        range.commonAncestorContainer.nodeType === Node.TEXT_NODE
          ? range.commonAncestorContainer.parentNode
          : range.commonAncestorContainer;

      if (!common) continue;

      const walker = document.createTreeWalker(common, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.nodeValue || !node.nodeValue.length) continue;
        if (shouldSkipNode(node, true)) continue;
        if (!range.intersectsNode(node)) continue;

        let start = 0;
        let end = node.nodeValue.length;
        if (node === range.startContainer) start = range.startOffset;
        if (node === range.endContainer) end = range.endOffset;
        if (end <= start) continue;

        allChunks.push({
          node,
          start,
          end,
          text: node.nodeValue.slice(start, end),
        });
      }
    }

    const built = buildSentencesFromChunks(allChunks);
    if (built.sentences.length > 0) return built;

    return extractFromPlainText(selectedTextCheck);
  }

  function getMainContentRoot() {
    const candidates = ['article', 'main', '[role="main"]'];
    for (const selector of candidates) {
      const el = document.querySelector(selector);
      if (el && el.innerText && el.innerText.trim().length > 180) {
        return el;
      }
    }
    return document.body;
  }

  function extractFromPage() {
    const root = getMainContentRoot();
    if (!root) return { sentences: [], paragraphStarts: [] };

    const chunks = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;

    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      if (shouldSkipNode(node, false)) continue;

      chunks.push({
        node,
        start: 0,
        end: node.nodeValue.length,
        text: node.nodeValue,
      });
    }

    return buildSentencesFromChunks(chunks);
  }

  function extractFromPlainText(text) {
    const cleaned = (text || '').trim();
    if (!cleaned) return { sentences: [], paragraphStarts: [] };

    const rawParas = cleaned
      .split(/\n{2,}|\r\n\r\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    const sentences = [];
    const paragraphStarts = [];

    for (const para of rawParas) {
      const spans = splitTextIntoSentenceSpans(para);
      if (spans.length === 0) continue;
      const pIdx = paragraphStarts.length;
      const pStart = sentences.length;

      for (const sp of spans) {
        const sText = para.slice(sp.start, sp.end).replace(/\s+/g, ' ').trim();
        if (!sText) continue;
        sentences.push({
          text: sText,
          range: null,
          paragraphIndex: pIdx,
          isFallbackOnly: true,
        });
      }

      if (sentences.length > pStart) {
        paragraphStarts.push(pStart);
      }
    }

    return { sentences, paragraphStarts };
  }

  // ---------------------------------------------------------------------------
  // Non-invasive Highlighter (CSS.highlights + pointer-events: none fallback)
  // ---------------------------------------------------------------------------

  function ensureOverlayRoot() {
    if (overlayRoot && document.body.contains(overlayRoot)) return overlayRoot;
    overlayRoot = document.createElement('div');
    overlayRoot.id = 'wr-highlight-overlay-root';
    document.body.appendChild(overlayRoot);
    return overlayRoot;
  }

  function clearHighlight() {
    if (supportsCustomHighlight) {
      try {
        CSS.highlights.delete('wr-active-sentence');
      } catch {
        // ignore
      }
    }
    if (overlayRoot) {
      overlayRoot.textContent = '';
    }
  }

  function renderHighlight(range, shouldScroll = true) {
    clearHighlight();
    if (!range) return;

    try {
      if (
        !document.contains(range.startContainer) ||
        !document.contains(range.endContainer)
      ) {
        return;
      }

      if (supportsCustomHighlight) {
        CSS.highlights.set('wr-active-sentence', new Highlight(range));
      } else {
        const root = ensureOverlayRoot();
        const rects = Array.from(range.getClientRects());
        const scrollX = window.scrollX;
        const scrollY = window.scrollY;
        const frag = document.createDocumentFragment();
        for (const rect of rects) {
          if (rect.width < 1 || rect.height < 1) continue;
          const div = document.createElement('div');
          div.className = 'wr-highlight-rect';
          div.style.left = `${rect.left + scrollX - 2}px`;
          div.style.top = `${rect.top + scrollY - 1}px`;
          div.style.width = `${rect.width + 4}px`;
          div.style.height = `${rect.height + 2}px`;
          frag.appendChild(div);
        }
        root.appendChild(frag);
      }

      if (shouldScroll) {
        scrollRangeIntoViewIfNeeded(range);
      }
    } catch {
      // ignore
    }
  }

  function scrollToCurrentReading() {
    const item = state.sentences[state.currentIndex];
    if (!item || !item.range) {
      showToast('No reading location available.');
      return false;
    }
    try {
      if (
        !document.contains(item.range.startContainer) ||
        !document.contains(item.range.endContainer)
      ) {
        showToast('Reading location is no longer on this page.');
        return false;
      }

      const anchor =
        item.range.startContainer.nodeType === Node.ELEMENT_NODE
          ? item.range.startContainer
          : item.range.startContainer.parentElement;

      if (anchor && typeof anchor.scrollIntoView === 'function') {
        anchor.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      } else {
        const rect = item.range.getBoundingClientRect();
        const viewportH = window.innerHeight || document.documentElement.clientHeight;
        const targetTop = Math.max(0, window.scrollY + rect.top - Math.round(viewportH * 0.4));
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
      }

      renderHighlight(item.range, false);
      return true;
    } catch {
      return false;
    }
  }

  function scrollRangeIntoViewIfNeeded(range) {
    try {
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const marginTop = 80;
      const marginBottom = 100;
      const viewportH = window.innerHeight || document.documentElement.clientHeight;

      if (rect.top < marginTop || rect.bottom > viewportH - marginBottom) {
        const targetTop = Math.max(
          0,
          window.scrollY + rect.top - Math.round(viewportH * 0.28)
        );
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    } catch {
      // ignore
    }
  }

  window.addEventListener('resize', () => {
    if (supportsCustomHighlight || state.status === 'idle') return;
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      const item = state.sentences[state.currentIndex];
      if (item && item.range) renderHighlight(item.range, false);
    });
  });

  // ---------------------------------------------------------------------------
  // Voice Quality Ranking & Speech Engine (Browser + Optional AI Providers)
  // ---------------------------------------------------------------------------

  function scoreVoiceQuality(voice) {
    const n = `${voice.name} ${voice.voiceURI}`.toLowerCase();
    let score = 0;
    if (/natural|neural|wavenet|studio|premium|enhanced|samantha|aria|jenny|guy|neerja|prabhat/.test(n)) {
      score += 100;
    }
    if (!voice.localService) score += 30;
    if (/google/.test(n)) score += 25;
    if (/microsoft\s+(david|mark|zira)\b/.test(n)) score -= 40;
    if (voice.default) score += 5;
    return score;
  }

  function pickVoice() {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;
    if (state.voiceURI) {
      const found = voices.find((v) => v.voiceURI === state.voiceURI);
      if (found) return found;
    }
    const sorted = [...voices].sort((a, b) => scoreVoiceQuality(b) - scoreVoiceQuality(a));
    return sorted[0] || voices[0];
  }

  function cancelSpeechOnly() {
    state.utteranceToken++;
    state.isLoading = false;
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    }
    if (activeSource) {
      try {
        activeSource.onended = null;
        activeSource.stop();
        activeSource.disconnect();
      } catch {
        // ignore
      }
      activeSource = null;
    }
    if (activeAudio) {
      try {
        activeAudio.pause();
        activeAudio.src = '';
      } catch {
        // ignore
      }
      activeAudio = null;
    }
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  function dataUrlToArrayBuffer(dataUrl) {
    const comma = dataUrl.indexOf(',');
    const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function requestNeuralSpeech(payload) {
    return new Promise((resolve) => {
      let settled = false;
      let port = null;
      const done = (val) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      try {
        port = chrome.runtime.connect({ name: 'wr-neural-tts' });
      } catch (err) {
        done({
          ok: false,
          error: 'Extension was updated. Reload this tab to use neural voices.',
        });
        return;
      }

      port.onMessage.addListener((msg) => {
        try {
          port.disconnect();
        } catch {
          // ignore
        }
        done(msg);
      });

      port.onDisconnect.addListener(() => {
        const lastErr = chrome.runtime.lastError;
        const msg = lastErr?.message || '';
        if (msg.includes('Receiving end does not exist')) {
          // Fallback to one-shot sendMessage in case an older service worker only registered onMessage
          try {
            chrome.runtime.sendMessage(payload, (reply) => {
              if (chrome.runtime.lastError || !reply) {
                done({
                  ok: false,
                  error:
                    'Reload PagePulse Web Reader in chrome://extensions (↻), then refresh this tab.',
                });
                return;
              }
              done(reply);
            });
            return;
          } catch {
            // fall through to clear reload message
          }
        }
        done({
          ok: false,
          error:
            'Reload PagePulse Web Reader in chrome://extensions (↻), then refresh this tab.',
        });
      });

      try {
        port.postMessage(payload);
      } catch (err) {
        done({
          ok: false,
          error: 'Could not send text to voice helper. Reload this tab and try again.',
        });
      }
    });
  }

  async function speakWithNeuralHelper(voiceId, textToSpeak, myToken) {
    state.isLoading = true;
    updatePlayerUI();
    broadcastState();

    try {
      const res = await requestNeuralSpeech({
        type: 'WR_SPEAK_NEURAL',
        voiceId,
        text: textToSpeak,
        rate: state.rate,
        pitch: state.pitch,
      });

      if (myToken !== state.utteranceToken || state.status !== 'playing') {
        state.isLoading = false;
        updatePlayerUI();
        return;
      }

      if (!res || !res.ok || !res.dataUrl) {
        state.isLoading = false;
        const msg =
          res === undefined
            ? 'Extension was updated. Reload this tab to use neural voices.'
            : res?.error || 'Start start_voices.bat to use neural voices.';
        showToast(msg);
        pauseReading();
        return;
      }

      // Prefer Web Audio API (bypasses strict webpage media-src CSP blocks),
      // with HTMLAudioElement fallback if decodeAudioData fails on any stream.
      let playedViaWebAudio = false;
      try {
        if (!audioCtx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          audioCtx = new AudioCtx();
        }
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }

        const rawBuf = dataUrlToArrayBuffer(res.dataUrl);
        const audioBuffer = await audioCtx.decodeAudioData(rawBuf);

        if (myToken !== state.utteranceToken || state.status !== 'playing') {
          state.isLoading = false;
          updatePlayerUI();
          return;
        }

        const startOffset = clamp(state.pausedAudioTime || 0, 0, Math.max(0, audioBuffer.duration - 0.05));
        state.pausedAudioTime = 0;
        state.lastAudioDuration = audioBuffer.duration;

        const source = audioCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(audioCtx.destination);
        activeSource = source;
        activeSourceOffsetSec = startOffset;
        activeSourceStartCtxTime = audioCtx.currentTime;

        source.onended = () => {
          if (myToken !== state.utteranceToken || state.status !== 'playing') return;
          activeSource = null;
          scheduleNextSentence(myToken);
        };

        state.isLoading = false;
        updatePlayerUI();
        broadcastState();
        source.start(0, startOffset);
        playedViaWebAudio = true;
      } catch (decodeErr) {
        if (myToken !== state.utteranceToken || state.status !== 'playing') {
          state.isLoading = false;
          updatePlayerUI();
          return;
        }
        console.warn('Web Audio decode failed, falling back to Audio element:', decodeErr);
      }

      if (!playedViaWebAudio) {
        const audio = new Audio(res.dataUrl);
        activeAudio = audio;
        const startOffset = state.pausedAudioTime || 0;
        state.pausedAudioTime = 0;
        if (startOffset > 0) {
          audio.currentTime = startOffset;
        }
        audio.onplaying = () => {
          if (myToken !== state.utteranceToken || state.status !== 'playing') return;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            state.lastAudioDuration = audio.duration;
          }
          state.isLoading = false;
          updatePlayerUI();
          broadcastState();
        };
        audio.onended = () => {
          if (myToken !== state.utteranceToken || state.status !== 'playing') return;
          activeAudio = null;
          scheduleNextSentence(myToken);
        };
        audio.onerror = () => {
          if (myToken !== state.utteranceToken || state.status !== 'playing') return;
          activeAudio = null;
          state.isLoading = false;
          showToast('Could not play online audio stream.');
          pauseReading();
        };
        await audio.play();
      }
    } catch (err) {
      if (myToken !== state.utteranceToken) return;
      state.isLoading = false;
      showToast(err?.message || 'Neural voice playback failed.');
      pauseReading();
    }
  }

  function scheduleNextSentence(myToken) {
    if (state.currentIndex >= state.sentences.length - 1) {
      stopAndClear(true);
      return;
    }

    const curPara = state.sentences[state.currentIndex]?.paragraphIndex ?? 0;
    const nextPara = state.sentences[state.currentIndex + 1]?.paragraphIndex ?? curPara;
    const gap = nextPara !== curPara ? Math.max(state.pauseMs, 380) : state.pauseMs;

    if (gap <= 0) {
      advanceToNextSentence();
      return;
    }

    pauseTimer = setTimeout(() => {
      pauseTimer = null;
      if (myToken !== state.utteranceToken || state.status !== 'playing') return;
      advanceToNextSentence();
    }, gap);
  }

  function speakCurrentSentence(fromOffset = 0) {
    if (state.currentIndex < 0 || state.currentIndex >= state.sentences.length) {
      stopAndClear();
      return;
    }

    const item = state.sentences[state.currentIndex];
    const fullText = item.text;
    const safeOffset = clamp(fromOffset, 0, Math.max(0, fullText.length - 1));
    const sliceText = fullText.slice(safeOffset).trim();

    if (!sliceText) {
      advanceToNextSentence();
      return;
    }

    const textToSpeak = formatTextForSpeech(sliceText);

    cancelSpeechOnly();
    const myToken = state.utteranceToken;

    state.status = 'playing';
    state.currentUtteranceBaseOffset = safeOffset;
    state.lastCharIndexInUtterance = 0;

    renderHighlight(item.range, true);
    broadcastState();
    updatePlayerUI();

    // Use local free neural voice helper if selected voice is neural:<id>
    if (state.voiceURI && state.voiceURI.startsWith('neural:')) {
      const voiceId = state.voiceURI.slice('neural:'.length);
      speakWithNeuralHelper(voiceId, textToSpeak, myToken);
      return;
    }

    // Built-in browser/OS speechSynthesis
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.rate = state.rate;
    utterance.pitch = state.pitch;
    const voice = pickVoice();
    if (voice) utterance.voice = voice;

    utterance.onboundary = (event) => {
      if (myToken !== state.utteranceToken) return;
      if (typeof event.charIndex === 'number' && event.charIndex >= 0) {
        state.lastCharIndexInUtterance = event.charIndex;
      }
    };

    utterance.onend = () => {
      if (myToken !== state.utteranceToken) return;
      if (state.status !== 'playing') return;
      scheduleNextSentence(myToken);
    };

    utterance.onerror = (event) => {
      if (myToken !== state.utteranceToken) return;
      if (event && (event.error === 'canceled' || event.error === 'interrupted')) {
        return;
      }
      console.warn('Speech synthesis error:', event?.error);
      if (state.status === 'playing') {
        scheduleNextSentence(myToken);
      }
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn('speechSynthesis.speak failed:', err);
      stopAndClear();
    }
  }

  function advanceToNextSentence() {
    if (state.currentIndex < state.sentences.length - 1) {
      state.currentIndex++;
      state.pausedCharOffset = 0;
      state.pausedAudioTime = 0;
      speakCurrentSentence(0);
    } else {
      stopAndClear(true);
    }
  }

  function startFromSelectionOrPage(fallbackSelectionText = '') {
    if (!state.pluginEnabled) {
      showToast('PagePulse -  Webpages Reader is turned off in Settings.');
      return;
    }

    let extracted = extractFromSelection();
    let mode = 'selection';

    if (!extracted && fallbackSelectionText && fallbackSelectionText.trim()) {
      extracted = extractFromPlainText(fallbackSelectionText);
      mode = 'selection';
    }

    if (extracted && extracted.sentences.length > 0 && mode === 'selection') {
      try {
        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
      } catch {
        // ignore
      }
    }

    if (!extracted || extracted.sentences.length === 0) {
      extracted = extractFromPage();
      mode = 'page';
    }

    if (!extracted || extracted.sentences.length === 0) {
      showToast('No readable text found.');
      return;
    }

    state.sentences = extracted.sentences;
    state.paragraphStarts = extracted.paragraphStarts;
    state.mode = mode;
    state.currentIndex = 0;
    state.pausedCharOffset = 0;
    state.pausedAudioTime = 0;

    if (state.showFloatingPlayer) {
      ensureFloatingPlayer();
      setPlayerVisibility(true);
    }

    speakCurrentSentence(0);
  }

  function getActiveSelectionText() {
    try {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return '';
      return sel.toString().replace(/\s+/g, ' ').trim();
    } catch {
      return '';
    }
  }

  function hasActiveSession() {
    return state.status !== 'idle' && state.sentences.length > 0;
  }

  function updatePendingSelectionHint(showHintToast = false) {
    const selText = hasActiveSession() ? getActiveSelectionText() : '';
    const hasNew = selText.length >= 2;
    const changed = hasNew !== state.hasPendingSelection;
    state.hasPendingSelection = hasNew;

    if (!hasNew) {
      lastHintedSelection = '';
    }

    if (playerRefs && (changed || showHintToast)) {
      updatePlayerUI();
    }

    if (hasNew && (showHintToast || selText !== lastHintedSelection)) {
      lastHintedSelection = selText;
      wakeFloatingPill();
      showToast(
        'New text selected\nPress ■ Stop to clear & read it',
        4200,
        'warn'
      );
    }
  }

  function togglePlayPause() {
    if (!state.pluginEnabled) {
      showToast('PagePulse -  Webpages Reader is turned off in Settings.');
      return;
    }

    // Unlock Web Audio context inside the direct user gesture
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && !audioCtx) audioCtx = new AudioCtx();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch {
      // ignore
    }

    if (state.status === 'playing') {
      pauseReading();
      return;
    }

    if (state.status === 'paused' && state.sentences.length > 0) {
      const selText = getActiveSelectionText();
      if (selText.length >= 2) {
        state.hasPendingSelection = true;
        lastHintedSelection = selText;
        wakeFloatingPill();
        showToast(
          'Resuming previous text\nPress ■ Stop to read new selection',
          4200,
          'warn'
        );
      }
      resumeReading();
      return;
    }

    startFromSelectionOrPage();
  }

  function pauseReading() {
    if (state.status !== 'playing') return;

    if (activeSource && audioCtx) {
      state.pausedAudioTime =
        activeSourceOffsetSec + Math.max(0, audioCtx.currentTime - activeSourceStartCtxTime);
    } else if (activeAudio && !Number.isNaN(activeAudio.currentTime)) {
      state.pausedAudioTime = activeAudio.currentTime;
    } else {
      const rawOffset =
        state.currentUtteranceBaseOffset + state.lastCharIndexInUtterance;
      const item = state.sentences[state.currentIndex];
      if (item && rawOffset > 0 && rawOffset < item.text.length - 4) {
        let snapped = rawOffset;
        while (snapped > 0 && !/\s/.test(item.text[snapped - 1])) {
          snapped--;
        }
        state.pausedCharOffset = snapped;
      } else {
        state.pausedCharOffset = 0;
      }
    }

    state.status = 'paused';
    cancelSpeechOnly();
    const item = state.sentences[state.currentIndex];
    if (item && item.range) renderHighlight(item.range, false);
    broadcastState();
    updatePlayerUI();
  }

  function resumeReading() {
    if (state.sentences.length === 0) {
      startFromSelectionOrPage();
      return;
    }
    speakCurrentSentence(state.pausedCharOffset || 0);
  }

  function stopAndClear(finishedNaturally = false) {
    cancelSpeechOnly();
    clearHighlight();

    state.status = 'idle';
    state.mode = null;
    state.sentences = [];
    state.paragraphStarts = [];
    state.currentIndex = 0;
    state.pausedCharOffset = 0;
    state.pausedAudioTime = 0;
    state.lastAudioDuration = 0;
    state.lastCharIndexInUtterance = 0;
    state.currentUtteranceBaseOffset = 0;
    state.hasPendingSelection = false;
    lastHintedSelection = '';

    if (finishedNaturally) {
      showToast('Finished reading.');
    }

    broadcastState();
    updatePlayerUI();
  }

  function skipPrev() {
    if (state.sentences.length === 0) return;

    const currentItem = state.sentences[state.currentIndex];
    const currentPara = currentItem ? currentItem.paragraphIndex : 0;
    const paraStart = state.paragraphStarts[currentPara] ?? 0;

    state.currentIndex = paraStart;
    state.pausedCharOffset = 0;
    state.pausedAudioTime = 0;
    state.lastCharIndexInUtterance = 0;
    state.currentUtteranceBaseOffset = 0;

    if (state.status === 'playing') {
      speakCurrentSentence(0);
    } else {
      const item = state.sentences[state.currentIndex];
      renderHighlight(item?.range || null, true);
      broadcastState();
      updatePlayerUI();
    }
  }

  function getClauseStarts(text) {
    const starts = [0];
    const re = /[,.;:!?]\s+/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      const nextPos = m.index + m[0].length;
      if (nextPos < text.length && /\S/.test(text[nextPos])) {
        if (nextPos !== starts[starts.length - 1]) {
          starts.push(nextPos);
        }
      }
    }
    return starts;
  }

  function estimateCurrentCharOffset() {
    const item = state.sentences[state.currentIndex];
    if (!item) return 0;
    const textLen = item.text.length;
    const base = state.currentUtteranceBaseOffset || 0;
    const sliceLen = Math.max(0, textLen - base);

    if (activeSource && audioCtx && activeSource.buffer && activeSource.buffer.duration > 0) {
      const elapsed =
        activeSourceOffsetSec + Math.max(0, audioCtx.currentTime - activeSourceStartCtxTime);
      const ratio = clamp(elapsed / activeSource.buffer.duration, 0, 1);
      return clamp(base + Math.floor(ratio * sliceLen), 0, Math.max(0, textLen - 1));
    }

    if (activeAudio && Number.isFinite(activeAudio.duration) && activeAudio.duration > 0) {
      const ratio = clamp(activeAudio.currentTime / activeAudio.duration, 0, 1);
      return clamp(base + Math.floor(ratio * sliceLen), 0, Math.max(0, textLen - 1));
    }

    if (state.status === 'paused' && state.pausedAudioTime > 0 && state.lastAudioDuration > 0) {
      const ratio = clamp(state.pausedAudioTime / state.lastAudioDuration, 0, 1);
      return clamp(base + Math.floor(ratio * sliceLen), 0, Math.max(0, textLen - 1));
    }

    if (state.status === 'paused') {
      return clamp(state.pausedCharOffset || 0, 0, Math.max(0, textLen - 1));
    }

    return clamp(base + (state.lastCharIndexInUtterance || 0), 0, Math.max(0, textLen - 1));
  }

  function skipByClause(delta) {
    if (state.sentences.length === 0) return;

    let sentIdx = state.currentIndex;
    let clauses = getClauseStarts(state.sentences[sentIdx].text);
    const charOffset = estimateCurrentCharOffset();

    let clauseIdx = 0;
    for (let i = 0; i < clauses.length; i++) {
      if (clauses[i] <= charOffset) {
        clauseIdx = i;
      } else {
        break;
      }
    }

    if (delta > 0) {
      if (clauseIdx + 1 < clauses.length) {
        clauseIdx += 1;
      } else if (sentIdx < state.sentences.length - 1) {
        sentIdx += 1;
        clauses = getClauseStarts(state.sentences[sentIdx].text);
        clauseIdx = 0;
      } else {
        clauseIdx = clauses.length - 1;
      }
    } else if (delta < 0) {
      if (clauseIdx - 1 >= 0) {
        clauseIdx -= 1;
      } else if (sentIdx > 0) {
        sentIdx -= 1;
        clauses = getClauseStarts(state.sentences[sentIdx].text);
        clauseIdx = clauses.length - 1;
      } else {
        clauseIdx = 0;
      }
    }

    const targetCharOffset = clauses[clauseIdx] ?? 0;
    state.currentIndex = sentIdx;
    state.pausedCharOffset = targetCharOffset;
    state.pausedAudioTime = 0;
    state.lastAudioDuration = 0;
    state.lastCharIndexInUtterance = 0;
    state.currentUtteranceBaseOffset = targetCharOffset;

    if (state.status === 'playing') {
      speakCurrentSentence(targetCharOffset);
    } else {
      const item = state.sentences[state.currentIndex];
      renderHighlight(item?.range || null, true);
      broadcastState();
      updatePlayerUI();
    }
  }

  function skipNext() {
    if (state.sentences.length === 0) return;

    const currentItem = state.sentences[state.currentIndex];
    const currentPara = currentItem ? currentItem.paragraphIndex : 0;
    const nextPara = currentPara + 1;

    if (nextPara < state.paragraphStarts.length) {
      state.currentIndex = state.paragraphStarts[nextPara];
    } else {
      state.currentIndex = state.sentences.length - 1;
    }

    state.pausedCharOffset = 0;
    state.pausedAudioTime = 0;
    state.lastCharIndexInUtterance = 0;
    state.currentUtteranceBaseOffset = 0;

    if (state.status === 'playing') {
      speakCurrentSentence(0);
    } else {
      const item = state.sentences[state.currentIndex];
      renderHighlight(item?.range || null, true);
      broadcastState();
      updatePlayerUI();
    }
  }

  function jumpToSentence(index) {
    if (state.sentences.length === 0) return;
    const target = clamp(Number(index) || 0, 0, state.sentences.length - 1);
    state.currentIndex = target;
    state.pausedCharOffset = 0;
    state.pausedAudioTime = 0;
    state.lastCharIndexInUtterance = 0;
    state.currentUtteranceBaseOffset = 0;

    if (state.status === 'playing') {
      speakCurrentSentence(0);
    } else {
      const item = state.sentences[state.currentIndex];
      renderHighlight(item?.range || null, true);
      broadcastState();
      updatePlayerUI();
    }
  }

  async function setRate(newRate) {
    const r = clamp(Number(newRate) || 1.0, 0.5, 2.0);
    state.rate = Math.round(r * 100) / 100;
    await saveSettings({ rate: state.rate });

    if (state.status === 'playing') {
      const rawOffset =
        state.currentUtteranceBaseOffset + state.lastCharIndexInUtterance;
      speakCurrentSentence(state.voiceProvider === 'browser' ? rawOffset : 0);
    } else {
      broadcastState();
      updatePlayerUI();
    }
  }

  async function setVoice(voiceURI) {
    state.voiceURI = typeof voiceURI === 'string' ? voiceURI : '';
    await saveSettings({ voiceURI: state.voiceURI });

    if (state.status === 'playing' && state.voiceProvider === 'browser') {
      const rawOffset =
        state.currentUtteranceBaseOffset + state.lastCharIndexInUtterance;
      speakCurrentSentence(rawOffset);
    } else {
      broadcastState();
      updatePlayerUI();
    }
  }

  // ---------------------------------------------------------------------------
  // State Sync & Messaging
  // ---------------------------------------------------------------------------

  function getSnapshot() {
    const currentItem = state.sentences[state.currentIndex] || null;
    const totalParas = state.paragraphStarts.length;
    const currentPara = currentItem ? currentItem.paragraphIndex + 1 : 0;

    return {
      pluginEnabled: state.pluginEnabled,
      status: state.status,
      isLoading: state.isLoading,
      mode: state.mode,
      currentIndex: state.currentIndex,
      total: state.sentences.length,
      currentParagraph: currentPara,
      totalParagraphs: totalParas,
      currentSentence: currentItem ? currentItem.text : '',
      sentences: state.sentences.map((s, idx) => ({
        index: idx,
        text: s.text,
        paragraphIndex: s.paragraphIndex,
      })),
      rate: state.rate,
      voiceURI: state.voiceURI,
      voiceProvider: state.voiceProvider,
      showFloatingPlayer: state.showFloatingPlayer,
      idleOpacity: state.idleOpacity,
      idleDelaySec: state.idleDelaySec,
      voices: window.speechSynthesis.getVoices().map((v) => ({
        name: v.name,
        lang: v.lang,
        voiceURI: v.voiceURI,
        default: v.default,
        localService: v.localService,
        qualityScore: scoreVoiceQuality(v),
      })).sort((a, b) => b.qualityScore - a.qualityScore),
    };
  }

  function broadcastState() {
    try {
      chrome.runtime.sendMessage({
        type: 'WR_BADGE_UPDATE',
        status: state.status,
      });
    } catch {
      // ignore
    }
  }

  // ---------------------------------------------------------------------------
  // Slim Vertical Floating Pill (Studio Charcoal + Emerald, auto-fade to 20%)
  // ---------------------------------------------------------------------------

  const ICONS = {
    play: `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.8-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"/></svg>`,
    pause: `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1.4"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.4"/></svg>`,
    stop: `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="2.2"/></svg>`,
    prev: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="2.4" height="14" rx="1"/><path d="M18.6 5.6a.9.9 0 0 0-1.4-.75l-8.9 6.4a.9.9 0 0 0 0 1.5l8.9 6.4a.9.9 0 0 0 1.4-.75z"/></svg>`,
    rewind: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M11.6 6.4a.8.8 0 0 0-1.3-.62L3.5 11.38a.8.8 0 0 0 0 1.24l6.8 5.6a.8.8 0 0 0 1.3-.62V6.4z"/><path d="M20.6 6.4a.8.8 0 0 0-1.3-.62l-6.8 5.6a.8.8 0 0 0 0 1.24l6.8 5.6a.8.8 0 0 0 1.3-.62V6.4z"/></svg>`,
    forward: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M3.4 6.4a.8.8 0 0 1 1.3-.62l6.8 5.6a.8.8 0 0 1 0 1.24l-6.8 5.6a.8.8 0 0 1-1.3-.62V6.4z"/><path d="M12.4 6.4a.8.8 0 0 1 1.3-.62l6.8 5.6a.8.8 0 0 1 0 1.24l-6.8 5.6a.8.8 0 0 1-1.3-.62V6.4z"/></svg>`,
    next: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="16.6" y="5" width="2.4" height="14" rx="1"/><path d="M5.4 5.6a.9.9 0 0 1 1.4-.75l8.9 6.4a.9.9 0 0 1 0 1.5l-8.9 6.4a.9.9 0 0 1-1.4-.75z"/></svg>`,
    locate: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`,
    borderLoader: `<svg class="border-loader" viewBox="0 0 42 42" width="42" height="42" aria-hidden="true"><circle class="track" cx="21" cy="21" r="19" pathLength="100"/><circle class="runner" cx="21" cy="21" r="19" pathLength="100"/></svg>`,
  };

  function scheduleIdleFade() {
    if (idleTimer) clearTimeout(idleTimer);
    if (!playerRefs || !playerRefs.pill) return;

    if (state.isHovered || state.isDragging || state.hasPendingSelection) {
      playerRefs.pill.style.opacity = '1';
      return;
    }

    idleTimer = setTimeout(() => {
      if (!playerRefs || !playerRefs.pill) return;
      if (!state.isHovered && !state.isDragging && !state.hasPendingSelection) {
        playerRefs.pill.style.opacity = String(state.idleOpacity);
      }
    }, state.idleDelaySec * 1000);
  }

  function wakeFloatingPill() {
    if (!playerRefs || !playerRefs.pill) return;
    playerRefs.pill.style.opacity = '1';
    scheduleIdleFade();
  }

  function ensureFloatingPlayer() {
    if (shadowHost && document.documentElement.contains(shadowHost)) return;

    shadowHost = document.createElement('div');
    shadowHost.id = 'pagepulse-reader-host';
    shadowHost.style.cssText =
      'position: fixed; z-index: 2147483646; right: 14px; top: 50%; transform: translateY(-50%); margin: 0; padding: 0; border: none; background: transparent;';

    if (state.playerPos) {
      const clamped = clampPlayerPos(state.playerPos.left, state.playerPos.top);
      shadowHost.style.right = 'auto';
      shadowHost.style.top = `${clamped.top}px`;
      shadowHost.style.left = `${clamped.left}px`;
      shadowHost.style.transform = 'none';
    }

    shadowRoot = shadowHost.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      }
      * { box-sizing: border-box; }
      .wrap {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      .pill {
        width: 46px;
        padding: 7px 5px 8px;
        border-radius: 23px;
        background: rgba(17, 19, 23, 0.94);
        backdrop-filter: blur(10px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        user-select: none;
        opacity: 1;
        transition: opacity 0.28s ease;
      }
      .pill.hidden { display: none; }
      .grip {
        width: 26px;
        height: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
        cursor: grab;
        opacity: 0.55;
      }
      .grip:hover { opacity: 0.9; }
      .grip:active { cursor: grabbing; }
      .grip span {
        width: 3px;
        height: 3px;
        border-radius: 50%;
        background: #a1a1aa;
      }
      .btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.08);
        background: #1f2228;
        color: #e4e4e7;
        cursor: pointer;
        padding: 0;
        transition: background 0.14s ease, border-color 0.14s ease, transform 0.08s ease;
      }
      .btn:hover:not(:disabled) {
        background: #2b2f38;
        border-color: rgba(255, 255, 255, 0.18);
      }
      .btn:active:not(:disabled) { transform: scale(0.92); }
      .btn:disabled { opacity: 0.34; cursor: not-allowed; }
      .btn.primary {
        position: relative;
        width: 34px;
        height: 34px;
        background: var(--wr-accent, #10b981);
        border-color: var(--wr-accent, #10b981);
        color: var(--wr-accent-text, #052e16);
        overflow: visible;
      }
      .btn.primary .border-loader {
        position: absolute;
        inset: -5px;
        width: 42px;
        height: 42px;
        pointer-events: none;
        overflow: visible;
      }
      .btn.primary .border-loader circle.track {
        fill: none;
        stroke: var(--wr-accent-border, rgba(16, 185, 129, 0.4));
        stroke-width: 2;
        opacity: 0.45;
      }
      .btn.primary .border-loader circle.runner {
        fill: none;
        stroke: var(--wr-accent, #10b981);
        stroke-width: 2.3;
        stroke-linecap: round;
        stroke-dasharray: 26 74;
        stroke-dashoffset: 0;
        transform: rotate(-90deg);
        transform-origin: center;
        animation: wr-border-trace 1.05s linear infinite;
      }
      @keyframes wr-border-trace {
        from { stroke-dashoffset: 0; }
        to { stroke-dashoffset: -100; }
      }
      .btn.primary:hover:not(:disabled) {
        filter: brightness(1.12);
      }
      .btn.stop:hover:not(:disabled) {
        background: rgba(239, 68, 68, 0.18);
        border-color: rgba(248, 113, 113, 0.45);
        color: #fca5a5;
      }
      .btn.stop.attention {
        background: rgba(239, 68, 68, 0.22);
        border-color: #f87171;
        color: #fecaca;
        animation: wr-stop-pulse 1.25s ease-in-out infinite;
      }
      @keyframes wr-stop-pulse {
        0%, 100% {
          box-shadow: 0 0 0 0 rgba(248, 113, 113, 0.55);
          transform: scale(1);
        }
        50% {
          box-shadow: 0 0 0 6px rgba(248, 113, 113, 0);
          transform: scale(1.06);
        }
      }
      .divider {
        width: 20px;
        height: 1px;
        background: rgba(255, 255, 255, 0.08);
        margin: 1px 0;
      }
      .speed-btn {
        width: 34px;
        height: 22px;
        border-radius: 11px;
        border: 1px solid var(--wr-accent-border, rgba(16, 185, 129, 0.32));
        background: var(--wr-accent-soft, rgba(16, 185, 129, 0.14));
        color: var(--wr-accent, #6ee7b7);
        font-size: 9.5px;
        font-weight: 700;
        cursor: pointer;
        padding: 0;
        font-variant-numeric: tabular-nums;
      }
      .speed-btn:hover { filter: brightness(1.15); }
      .counter {
        font-size: 9.5px;
        font-weight: 600;
        color: #a1a1aa;
        font-variant-numeric: tabular-nums;
        text-align: center;
        line-height: 1;
      }
      .toast {
        position: absolute;
        right: calc(100% + 12px);
        top: 79px;
        transform: translateY(-50%);
        background: #111317;
        color: #f4f4f5;
        border: 1px solid var(--wr-accent-border, rgba(16, 185, 129, 0.45));
        font-size: 11px;
        line-height: 1.35;
        padding: 7px 11px;
        border-radius: 8px;
        max-width: 280px;
        width: max-content;
        white-space: pre-line;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.18s ease;
      }
      .toast.warn {
        border-color: rgba(248, 113, 113, 0.65);
        color: #fecaca;
      }
      .toast.show { opacity: 1; }
    `;

    const wrapper = document.createElement('div');
    wrapper.className = 'wrap';
    wrapper.innerHTML = `
      <div class="toast" id="wr-toast"></div>
      <div class="pill${shouldShowFloatingPill() ? '' : ' hidden'}" id="wr-pill" role="toolbar" aria-label="PagePulse -  Webpages Reader Controls" aria-orientation="vertical">
        <div class="grip" id="wr-drag-handle" title="Drag to move">
          <span></span><span></span><span></span>
        </div>
        <button class="btn primary" id="wr-play-pause" title="Play" aria-label="Play">${ICONS.play}</button>
        <button class="btn stop" id="wr-stop" title="Stop and clear" aria-label="Stop">${ICONS.stop}</button>
        <button class="btn" id="wr-prev" title="Restart current paragraph" aria-label="Previous paragraph">${ICONS.prev}</button>
        <button class="btn" id="wr-rewind" title="Previous clause (, / .)" aria-label="Previous clause">${ICONS.rewind}</button>
        <button class="btn" id="wr-forward" title="Next clause (, / .)" aria-label="Next clause">${ICONS.forward}</button>
        <button class="btn" id="wr-next" title="Next paragraph" aria-label="Next paragraph">${ICONS.next}</button>
        <button class="btn" id="wr-locate" title="Scroll to reading position" aria-label="Scroll to reading position">${ICONS.locate}</button>
        <div class="divider"></div>
        <button class="speed-btn" id="wr-speed" title="Change reading speed" aria-label="Reading speed">1x</button>
        <div class="counter" id="wr-counter" title="Paragraph progress">0/0</div>
      </div>
    `;

    shadowRoot.appendChild(style);
    shadowRoot.appendChild(wrapper);
    document.documentElement.appendChild(shadowHost);

    playerRefs = {
      pill: shadowRoot.getElementById('wr-pill'),
      toast: shadowRoot.getElementById('wr-toast'),
      dragHandle: shadowRoot.getElementById('wr-drag-handle'),
      playPauseBtn: shadowRoot.getElementById('wr-play-pause'),
      stopBtn: shadowRoot.getElementById('wr-stop'),
      prevBtn: shadowRoot.getElementById('wr-prev'),
      rewindBtn: shadowRoot.getElementById('wr-rewind'),
      forwardBtn: shadowRoot.getElementById('wr-forward'),
      nextBtn: shadowRoot.getElementById('wr-next'),
      locateBtn: shadowRoot.getElementById('wr-locate'),
      speedBtn: shadowRoot.getElementById('wr-speed'),
      counter: shadowRoot.getElementById('wr-counter'),
    };

    const controlButtons = [
      playerRefs.playPauseBtn,
      playerRefs.stopBtn,
      playerRefs.prevBtn,
      playerRefs.rewindBtn,
      playerRefs.forwardBtn,
      playerRefs.nextBtn,
      playerRefs.locateBtn,
      playerRefs.speedBtn,
    ];
    for (const btn of controlButtons) {
      btn.addEventListener('mousedown', (e) => e.preventDefault());
    }

    playerRefs.pill.addEventListener('mouseenter', () => {
      state.isHovered = true;
      wakeFloatingPill();
    });
    playerRefs.pill.addEventListener('mouseleave', () => {
      state.isHovered = false;
      scheduleIdleFade();
    });

    playerRefs.playPauseBtn.addEventListener('click', () => {
      wakeFloatingPill();
      togglePlayPause();
    });
    playerRefs.stopBtn.addEventListener('click', () => {
      wakeFloatingPill();
      stopAndClear(false);
    });
    playerRefs.prevBtn.addEventListener('click', () => {
      wakeFloatingPill();
      skipPrev();
    });
    playerRefs.rewindBtn.addEventListener('click', () => {
      wakeFloatingPill();
      skipByClause(-1);
    });
    playerRefs.forwardBtn.addEventListener('click', () => {
      wakeFloatingPill();
      skipByClause(1);
    });
    playerRefs.nextBtn.addEventListener('click', () => {
      wakeFloatingPill();
      skipNext();
    });
    playerRefs.locateBtn.addEventListener('click', () => {
      wakeFloatingPill();
      scrollToCurrentReading();
    });
    playerRefs.speedBtn.addEventListener('click', () => {
      wakeFloatingPill();
      const idx = SPEED_STEPS.findIndex((s) => s > state.rate + 0.01);
      const nextRate = idx === -1 ? SPEED_STEPS[0] : SPEED_STEPS[idx];
      setRate(nextRate);
    });

    attachDragBehavior(playerRefs.dragHandle);
    applyThemeAndScale();
    updatePlayerUI();
    scheduleIdleFade();
  }

  function clampPlayerPos(left, top) {
    const w = 52;
    const h = 364;
    const maxLeft = Math.max(6, window.innerWidth - w - 6);
    const maxTop = Math.max(6, window.innerHeight - h - 6);
    return {
      left: clamp(left, 6, maxLeft),
      top: clamp(top, 6, maxTop),
    };
  }

  function attachDragBehavior(handle) {
    let offsetX = 0;
    let offsetY = 0;

    handle.addEventListener('pointerdown', (e) => {
      state.isDragging = true;
      wakeFloatingPill();
      const rect = shadowHost.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', (e) => {
      if (!state.isDragging) return;
      const pos = clampPlayerPos(e.clientX - offsetX, e.clientY - offsetY);
      shadowHost.style.right = 'auto';
      shadowHost.style.transform = 'none';
      shadowHost.style.left = `${pos.left}px`;
      shadowHost.style.top = `${pos.top}px`;
      state.playerPos = pos;
    });

    handle.addEventListener('pointerup', async (e) => {
      if (!state.isDragging) return;
      state.isDragging = false;
      try {
        handle.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      scheduleIdleFade();
      if (state.playerPos) {
        await saveSettings({ playerPos: state.playerPos });
      }
    });
  }

  function setPlayerVisibility(visible) {
    state.showFloatingPlayer = Boolean(visible);
    const shouldShow = shouldShowFloatingPill();
    if (!shadowHost && shouldShow) {
      ensureFloatingPlayer();
    }
    if (playerRefs && playerRefs.pill) {
      playerRefs.pill.classList.toggle('hidden', !shouldShow);
      if (shouldShow) scheduleIdleFade();
    }
  }

  function showToast(text, durationMs = 2400, variant = 'default') {
    if (!state.pluginEnabled && !text.includes('turned off')) return;
    ensureFloatingPlayer();
    if (!playerRefs || !playerRefs.toast) return;
    playerRefs.toast.textContent = text;
    playerRefs.toast.classList.toggle('warn', variant === 'warn');

    if (playerRefs.stopBtn && shadowHost) {
      const wrapRect = shadowHost.getBoundingClientRect();
      const stopRect = playerRefs.stopBtn.getBoundingClientRect();
      if (stopRect.height > 0) {
        const centerY = stopRect.top - wrapRect.top + stopRect.height / 2;
        playerRefs.toast.style.top = `${centerY}px`;
      }
    }

    playerRefs.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (playerRefs?.toast) playerRefs.toast.classList.remove('show');
    }, durationMs);
  }

  function updatePlayerUI() {
    if (!playerRefs) return;

    const totalParas = state.paragraphStarts.length;
    const currentItem = state.sentences[state.currentIndex] || null;
    const curPara = currentItem ? currentItem.paragraphIndex + 1 : 0;

    const isLoading = Boolean(state.isLoading);
    if (state.status === 'playing') {
      playerRefs.playPauseBtn.innerHTML = `${ICONS.pause}${isLoading ? ICONS.borderLoader : ''}`;
      playerRefs.playPauseBtn.title = isLoading ? 'Loading voice… (click to pause)' : 'Pause';
      playerRefs.playPauseBtn.setAttribute('aria-label', playerRefs.playPauseBtn.title);
    } else if (state.status === 'paused') {
      playerRefs.playPauseBtn.innerHTML = ICONS.play;
      playerRefs.playPauseBtn.title = 'Resume';
      playerRefs.playPauseBtn.setAttribute('aria-label', 'Resume');
    } else {
      playerRefs.playPauseBtn.innerHTML = ICONS.play;
      playerRefs.playPauseBtn.title = 'Play';
      playerRefs.playPauseBtn.setAttribute('aria-label', 'Play');
    }

    const hasSession = state.sentences.length > 0;
    const stopAttention = hasSession && state.hasPendingSelection;
    playerRefs.playPauseBtn.classList.toggle('loading', isLoading);
    playerRefs.prevBtn.disabled = !hasSession;
    playerRefs.rewindBtn.disabled = !hasSession;
    playerRefs.forwardBtn.disabled = !hasSession;
    playerRefs.rewindBtn.title = 'Previous clause (, / .)';
    playerRefs.rewindBtn.setAttribute('aria-label', playerRefs.rewindBtn.title);
    playerRefs.forwardBtn.title = 'Next clause (, / .)';
    playerRefs.forwardBtn.setAttribute('aria-label', playerRefs.forwardBtn.title);
    playerRefs.nextBtn.disabled = !hasSession;
    playerRefs.locateBtn.disabled = !hasSession || !currentItem?.range;
    playerRefs.stopBtn.disabled = state.status === 'idle' && !hasSession;
    playerRefs.stopBtn.classList.toggle('attention', stopAttention);
    playerRefs.stopBtn.title = stopAttention
      ? 'Stop & clear previous reading to read new selection'
      : 'Stop and clear';
    playerRefs.stopBtn.setAttribute('aria-label', playerRefs.stopBtn.title);
    playerRefs.speedBtn.textContent = `${Number(state.rate.toFixed(2))}x`;
    playerRefs.counter.textContent = `${curPara}/${totalParas}`;
  }

  // ---------------------------------------------------------------------------
  // Message Listener
  // ---------------------------------------------------------------------------

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    switch (message.type) {
      case 'WR_PING':
        sendResponse({ ok: true });
        return false;

      case 'WR_GET_STATE':
        sendResponse(getSnapshot());
        return false;

      case 'WR_TOGGLE_PLAY_PAUSE':
        togglePlayPause();
        sendResponse(getSnapshot());
        return false;

      case 'WR_PLAY_SELECTION_FALLBACK':
        startFromSelectionOrPage(message.fallbackText || '');
        sendResponse(getSnapshot());
        return false;

      case 'WR_STOP':
        stopAndClear(false);
        sendResponse(getSnapshot());
        return false;

      case 'WR_SKIP_NEXT':
        skipNext();
        sendResponse(getSnapshot());
        return false;

      case 'WR_SKIP_PREV':
        skipPrev();
        sendResponse(getSnapshot());
        return false;

      case 'WR_SCROLL_TO_CURRENT':
        scrollToCurrentReading();
        sendResponse(getSnapshot());
        return false;

      case 'WR_JUMP_TO_SENTENCE':
        jumpToSentence(message.index);
        sendResponse(getSnapshot());
        return false;

      case 'WR_SET_RATE':
        setRate(message.rate).then(() => sendResponse(getSnapshot()));
        return true;

      case 'WR_SET_VOICE':
        setVoice(message.voiceURI).then(() => sendResponse(getSnapshot()));
        return true;

      case 'WR_SET_PLAYER_VISIBLE': {
        const visible = Boolean(message.visible);
        setPlayerVisibility(visible);
        saveSettings({ showFloatingPlayer: visible }).then(() =>
          sendResponse(getSnapshot())
        );
        return true;
      }

      case 'WR_TOGGLE_PLAYER': {
        const nextVisible = !state.showFloatingPlayer;
        setPlayerVisibility(nextVisible);
        saveSettings({ showFloatingPlayer: nextVisible }).then(() =>
          sendResponse(getSnapshot())
        );
        return true;
      }

      case 'WR_APPLY_SETTINGS': {
        const s = message.settings || {};
        if (typeof s.pluginEnabled === 'boolean') {
          state.pluginEnabled = s.pluginEnabled;
          if (!state.pluginEnabled) stopAndClear(false);
          setPlayerVisibility(state.showFloatingPlayer);
        }
        if (typeof s.rate === 'number' && Number.isFinite(s.rate)) {
          state.rate = clamp(s.rate, 0.5, 2.0);
        }
        if (typeof s.pitch === 'number' && Number.isFinite(s.pitch)) {
          state.pitch = clamp(s.pitch, 0.75, 1.3);
        }
        if (typeof s.pauseMs === 'number' && Number.isFinite(s.pauseMs)) {
          state.pauseMs = clamp(s.pauseMs, 0, 1200);
        }
        if (typeof s.smartPhrasing === 'boolean') {
          state.smartPhrasing = s.smartPhrasing;
        }
        if (typeof s.voiceURI === 'string') {
          state.voiceURI = s.voiceURI;
        }
        if (typeof s.showFloatingPlayer === 'boolean') {
          setPlayerVisibility(s.showFloatingPlayer);
        }
        if (typeof s.idleOpacity === 'number' && Number.isFinite(s.idleOpacity)) {
          state.idleOpacity = clamp(s.idleOpacity, 0.1, 1.0);
          scheduleIdleFade();
        }
        if (typeof s.idleDelaySec === 'number' && Number.isFinite(s.idleDelaySec)) {
          state.idleDelaySec = clamp(s.idleDelaySec, 1, 15);
          scheduleIdleFade();
        }
        if (typeof s.floatingScale === 'number' && Number.isFinite(s.floatingScale)) {
          state.floatingScale = clamp(s.floatingScale, 0.7, 1.6);
        }
        if (typeof s.themeColor === 'string' && /^#[0-9a-f]{6}$/i.test(s.themeColor)) {
          state.themeColor = s.themeColor;
        }
        if (typeof s.includeListEnabled === 'boolean') {
          state.includeListEnabled = s.includeListEnabled;
        }
        if (Array.isArray(s.includedSites)) {
          state.includedSites = s.includedSites;
        }
        setPlayerVisibility(state.showFloatingPlayer);
        if (s.resetPos && shadowHost) {
          state.playerPos = null;
          shadowHost.style.left = '';
          shadowHost.style.right = '14px';
          shadowHost.style.top = '50%';
          shadowHost.style.transform = 'translateY(-50%)';
        } else if (
          s.playerPos &&
          typeof s.playerPos.left === 'number' &&
          typeof s.playerPos.top === 'number' &&
          shadowHost
        ) {
          const clamped = clampPlayerPos(s.playerPos.left, s.playerPos.top);
          state.playerPos = clamped;
          shadowHost.style.right = 'auto';
          shadowHost.style.transform = 'none';
          shadowHost.style.left = `${clamped.left}px`;
          shadowHost.style.top = `${clamped.top}px`;
        }
        applyThemeAndScale();
        updatePlayerUI();
        sendResponse({ ok: true });
        return false;
      }

      case 'WR_LIVE_SCALE': {
        if (typeof message.floatingScale === 'number') {
          state.floatingScale = clamp(message.floatingScale, 0.7, 1.6);
          applyThemeAndScale();
        }
        sendResponse({ ok: true });
        return false;
      }

      case 'WR_LIVE_THEME': {
        if (typeof message.themeColor === 'string') {
          state.themeColor = message.themeColor;
          applyThemeAndScale();
        }
        sendResponse({ ok: true });
        return false;
      }

      default:
        return false;
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;

    if (changes.pluginEnabled && typeof changes.pluginEnabled.newValue === 'boolean') {
      state.pluginEnabled = changes.pluginEnabled.newValue;
      if (!state.pluginEnabled) stopAndClear(false);
      setPlayerVisibility(state.showFloatingPlayer);
    }
    if (changes.rate && typeof changes.rate.newValue === 'number') {
      state.rate = clamp(changes.rate.newValue, 0.5, 2.0);
      updatePlayerUI();
    }
    if (changes.pitch && typeof changes.pitch.newValue === 'number') {
      state.pitch = clamp(changes.pitch.newValue, 0.75, 1.3);
    }
    if (changes.pauseMs && typeof changes.pauseMs.newValue === 'number') {
      state.pauseMs = clamp(changes.pauseMs.newValue, 0, 1200);
    }
    if (changes.smartPhrasing && typeof changes.smartPhrasing.newValue === 'boolean') {
      state.smartPhrasing = changes.smartPhrasing.newValue;
    }
    if (changes.voiceURI && typeof changes.voiceURI.newValue === 'string') {
      state.voiceURI = changes.voiceURI.newValue;
    }
    if (changes.voiceProvider && typeof changes.voiceProvider.newValue === 'string') {
      state.voiceProvider = changes.voiceProvider.newValue;
    }
    if (
      changes.showFloatingPlayer &&
      typeof changes.showFloatingPlayer.newValue === 'boolean'
    ) {
      setPlayerVisibility(changes.showFloatingPlayer.newValue);
    }
    if (changes.idleOpacity && typeof changes.idleOpacity.newValue === 'number') {
      state.idleOpacity = clamp(changes.idleOpacity.newValue, 0.1, 1.0);
      scheduleIdleFade();
    }
    if (changes.idleDelaySec && typeof changes.idleDelaySec.newValue === 'number') {
      state.idleDelaySec = clamp(changes.idleDelaySec.newValue, 1, 15);
      scheduleIdleFade();
    }
    if (changes.floatingScale && typeof changes.floatingScale.newValue === 'number') {
      state.floatingScale = clamp(changes.floatingScale.newValue, 0.7, 1.6);
      applyThemeAndScale();
    }
    if (changes.themeColor && typeof changes.themeColor.newValue === 'string') {
      state.themeColor = changes.themeColor.newValue;
      applyThemeAndScale();
    }
    if (changes.includeListEnabled && typeof changes.includeListEnabled.newValue === 'boolean') {
      state.includeListEnabled = changes.includeListEnabled.newValue;
      setPlayerVisibility(state.showFloatingPlayer);
    }
    if (changes.includedSites && Array.isArray(changes.includedSites.newValue)) {
      state.includedSites = changes.includedSites.newValue;
      setPlayerVisibility(state.showFloatingPlayer);
    }
  });

  document.addEventListener('selectionchange', () => {
    if (selectionDebounceTimer) clearTimeout(selectionDebounceTimer);
    selectionDebounceTimer = setTimeout(() => {
      selectionDebounceTimer = null;
      if (!shouldShowFloatingPill()) return;
      updatePendingSelectionHint(false);
    }, 260);
  });

  window.addEventListener('beforeunload', () => {
    cancelSpeechOnly();
  });

  loadSettings().then(() => {
    applyThemeAndScale();
    if (shouldShowFloatingPill()) {
      ensureFloatingPlayer();
    }
  });
})();
