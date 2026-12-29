const els = {
  dot: document.getElementById('status-dot'),
  badge: document.getElementById('status-badge'),
  btnSettings: document.getElementById('btn-settings'),
  restrictedNotice: document.getElementById('restricted-notice'),
  disabledNotice: document.getElementById('disabled-notice'),
  controlsSection: document.getElementById('controls-section'),
  metaCounts: document.getElementById('meta-counts'),
  sentencesList: document.getElementById('sentences-list'),
  progressFill: document.getElementById('progress-fill'),
  btnPrev: document.getElementById('btn-prev'),
  btnPlayPause: document.getElementById('btn-play-pause'),
  iconPlay: document.getElementById('icon-play'),
  iconPause: document.getElementById('icon-pause'),
  btnStop: document.getElementById('btn-stop'),
  btnNext: document.getElementById('btn-next'),
  btnLocate: document.getElementById('btn-locate'),
  rateSlider: document.getElementById('rate-slider'),
  rateValue: document.getElementById('rate-value'),
  voiceSelect: document.getElementById('voice-select'),
  toggleIncludeSite: document.getElementById('toggle-include-site'),
  currentSiteHost: document.getElementById('current-site-host'),
  toggleFloating: document.getElementById('toggle-floating'),
};

let activeTabId = null;
let activeTabHost = '';
let pollTimer = null;
let voicesPopulated = false;
let lastRenderedSignature = '';
let lastActiveIndex = -1;

function isScriptableUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'WR_PING' });
    return true;
  } catch {
    try {
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ['content/content.css'],
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/content.js'],
      });
      return true;
    } catch {
      return false;
    }
  }
}

async function sendTabMessage(message) {
  if (activeTabId === null) return null;
  try {
    return await chrome.tabs.sendMessage(activeTabId, message);
  } catch {
    const ok = await ensureContentScript(activeTabId);
    if (!ok) return null;
    try {
      return await chrome.tabs.sendMessage(activeTabId, message);
    } catch {
      return null;
    }
  }
}

function populateVoices(voices, selectedURI) {
  if (!Array.isArray(voices) || voices.length === 0) return;
  if (voicesPopulated && els.voiceSelect.options.length > 1) {
    if (selectedURI !== undefined) els.voiceSelect.value = selectedURI || '';
    return;
  }

  const frag = document.createDocumentFragment();
  const def = document.createElement('option');
  def.value = '';
  def.textContent = 'Default browser voice';
  frag.appendChild(def);

  for (const v of voices) {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    opt.textContent = `${v.name} (${v.lang})`;
    frag.appendChild(opt);
  }

  els.voiceSelect.textContent = '';
  els.voiceSelect.appendChild(frag);
  els.voiceSelect.value = selectedURI || '';
  voicesPopulated = true;
}

function renderSentencesList(sentences, activeIndex) {
  const sig = `${sentences.length}:${sentences[0]?.text?.slice(0, 24) || ''}`;
  if (sig !== lastRenderedSignature) {
    lastRenderedSignature = sig;
    lastActiveIndex = -1;
    els.sentencesList.textContent = '';

    if (sentences.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-msg';
      empty.textContent =
        'Press Play to read the page from the beginning, or select any text first to read only that part. All sentences will appear here.';
      els.sentencesList.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const s of sentences) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sentence-item';
      btn.dataset.index = String(s.index);

      const tag = document.createElement('span');
      tag.className = 'p-tag';
      tag.textContent = `P${(s.paragraphIndex || 0) + 1}`;

      const txt = document.createElement('span');
      txt.className = 's-text';
      txt.textContent = s.text;

      btn.appendChild(tag);
      btn.appendChild(txt);
      btn.addEventListener('click', async () => {
        const snap = await sendTabMessage({
          type: 'WR_JUMP_TO_SENTENCE',
          index: s.index,
        });
        renderState(snap);
      });
      frag.appendChild(btn);
    }
    els.sentencesList.appendChild(frag);
  }

  if (sentences.length > 0 && activeIndex !== lastActiveIndex) {
    const prev = els.sentencesList.querySelector('.sentence-item.active');
    if (prev) prev.classList.remove('active');
    const cur = els.sentencesList.querySelector(
      `.sentence-item[data-index="${activeIndex}"]`
    );
    if (cur) {
      cur.classList.add('active');
      cur.scrollIntoView({ block: 'nearest' });
    }
    lastActiveIndex = activeIndex;
  }
}

function applyPopupTheme(hex) {
  const clean = (hex || '#10b981').replace('#', '');
  if (clean.length !== 6) return;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const textOnAccent = lum > 0.62 ? '#0a0a0c' : '#ffffff';
  const root = document.documentElement;
  root.style.setProperty('--accent', `#${clean}`);
  root.style.setProperty('--accent-text', textOnAccent);
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.13)`);
  root.style.setProperty('--accent-border', `rgba(${r}, ${g}, ${b}, 0.38)`);
  root.style.setProperty('--accent-glow', `rgba(${r}, ${g}, ${b}, 0.25)`);
}

function renderState(snapshot) {
  if (!snapshot) return;

  const isEnabled = snapshot.pluginEnabled !== false;
  els.disabledNotice.classList.toggle('hidden', isEnabled);
  els.controlsSection.classList.toggle('controls-disabled', !isEnabled);

  const total = snapshot.total || 0;
  const idx = total > 0 ? (snapshot.currentIndex || 0) + 1 : 0;
  const totalParas = snapshot.totalParagraphs || 0;
  const curPara = snapshot.currentParagraph || 0;
  const pct = total > 0 ? Math.round((idx / total) * 100) : 0;

  els.dot.classList.toggle('playing', snapshot.status === 'playing');
  els.dot.classList.toggle('paused', snapshot.status === 'paused');

  if (!isEnabled) {
    els.badge.textContent = 'Disabled';
    els.badge.classList.remove('selection');
  } else if (snapshot.status === 'playing') {
    els.badge.textContent =
      snapshot.mode === 'selection' ? 'Reading · Selection' : 'Reading · Page';
    els.badge.classList.toggle('selection', snapshot.mode === 'selection');
  } else if (snapshot.status === 'paused') {
    els.badge.textContent =
      snapshot.mode === 'selection' ? 'Paused · Selection' : 'Paused · Page';
    els.badge.classList.toggle('selection', snapshot.mode === 'selection');
  } else {
    els.badge.textContent = 'Ready';
    els.badge.classList.remove('selection');
  }

  if (snapshot.status === 'playing') {
    els.iconPlay.classList.add('hidden');
    els.iconPause.classList.remove('hidden');
    els.btnPlayPause.title = 'Pause';
    els.btnPlayPause.setAttribute('aria-label', 'Pause');
  } else {
    els.iconPlay.classList.remove('hidden');
    els.iconPause.classList.add('hidden');
    els.btnPlayPause.title = snapshot.status === 'paused' ? 'Resume' : 'Play';
    els.btnPlayPause.setAttribute('aria-label', snapshot.status === 'paused' ? 'Resume' : 'Play');
  }

  els.metaCounts.textContent = `P ${curPara}/${totalParas} · S ${idx}/${total}`;
  els.progressFill.style.width = `${pct}%`;

  renderSentencesList(snapshot.sentences || [], snapshot.currentIndex || 0);

  const hasSession = total > 0;
  els.btnPlayPause.classList.toggle('loading', Boolean(snapshot.isLoading));
  els.btnPrev.disabled = !hasSession || !isEnabled;
  els.btnNext.disabled = !hasSession || !isEnabled;
  els.btnLocate.disabled = !hasSession || !isEnabled;
  els.btnPlayPause.disabled = !isEnabled;
  els.btnStop.disabled = snapshot.status === 'idle' && !hasSession;

  if (typeof snapshot.rate === 'number') {
    els.rateSlider.value = String(snapshot.rate);
    els.rateValue.textContent = `${Number(snapshot.rate.toFixed(2))}x`;
  }

  if (typeof snapshot.showFloatingPlayer === 'boolean') {
    els.toggleFloating.checked = snapshot.showFloatingPlayer;
  }

  populateVoices(snapshot.voices, snapshot.voiceURI);
}

function normalizeDomain(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0];
}

function getHostFromUrl(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function syncIncludeToggle() {
  if (!activeTabHost) {
    els.currentSiteHost.textContent = '';
    els.toggleIncludeSite.checked = false;
    return;
  }
  els.currentSiteHost.textContent = activeTabHost;
  const { includedSites = [] } = await chrome.storage.local.get('includedSites');
  const match = includedSites.some((entry) => {
    if (!entry || entry.enabled === false) return false;
    const d = normalizeDomain(entry.domain);
    return d && (activeTabHost === d || activeTabHost.endsWith(`.${d}`) || activeTabHost.includes(d));
  });
  els.toggleIncludeSite.checked = match;
}

async function init() {
  const stored = await chrome.storage.local.get('themeColor');
  applyPopupTheme(stored.themeColor || '#10b981');

  const tab = await getActiveTab();
  if (!tab || typeof tab.id !== 'number' || !isScriptableUrl(tab.url)) {
    els.restrictedNotice.classList.remove('hidden');
    els.controlsSection.classList.add('hidden');
    els.badge.textContent = 'Unavailable';
    return;
  }

  activeTabId = tab.id;
  activeTabHost = getHostFromUrl(tab.url);
  await syncIncludeToggle();
  const ready = await ensureContentScript(activeTabId);
  if (!ready) {
    els.restrictedNotice.classList.remove('hidden');
    els.controlsSection.classList.add('hidden');
    els.badge.textContent = 'Unavailable';
    return;
  }

  const snapshot = await sendTabMessage({ type: 'WR_GET_STATE' });
  renderState(snapshot);

  pollTimer = setInterval(async () => {
    const snap = await sendTabMessage({ type: 'WR_GET_STATE' });
    renderState(snap);
  }, 450);
}

els.btnSettings.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

els.btnPlayPause.addEventListener('click', async () => {
  const snap = await sendTabMessage({ type: 'WR_TOGGLE_PLAY_PAUSE' });
  renderState(snap);
});

els.btnStop.addEventListener('click', async () => {
  const snap = await sendTabMessage({ type: 'WR_STOP' });
  renderState(snap);
});

els.btnPrev.addEventListener('click', async () => {
  const snap = await sendTabMessage({ type: 'WR_SKIP_PREV' });
  renderState(snap);
});

els.btnNext.addEventListener('click', async () => {
  const snap = await sendTabMessage({ type: 'WR_SKIP_NEXT' });
  renderState(snap);
});

els.btnLocate.addEventListener('click', async () => {
  const snap = await sendTabMessage({ type: 'WR_SCROLL_TO_CURRENT' });
  renderState(snap);
});

els.rateSlider.addEventListener('input', () => {
  const val = Number(els.rateSlider.value);
  els.rateValue.textContent = `${Number(val.toFixed(2))}x`;
});

els.rateSlider.addEventListener('change', async () => {
  const val = Number(els.rateSlider.value);
  const snap = await sendTabMessage({ type: 'WR_SET_RATE', rate: val });
  renderState(snap);
});

els.voiceSelect.addEventListener('change', async () => {
  const snap = await sendTabMessage({
    type: 'WR_SET_VOICE',
    voiceURI: els.voiceSelect.value,
  });
  renderState(snap);
});

els.toggleIncludeSite.addEventListener('change', async () => {
  if (!activeTabHost) return;
  const shouldInclude = els.toggleIncludeSite.checked;
  const { includedSites = [] } = await chrome.storage.local.get('includedSites');
  const next = Array.isArray(includedSites) ? [...includedSites] : [];

  const idx = next.findIndex((entry) => {
    if (!entry) return false;
    const d = normalizeDomain(entry.domain);
    return d && (activeTabHost === d || activeTabHost.endsWith(`.${d}`) || activeTabHost.includes(d));
  });

  if (shouldInclude) {
    if (idx >= 0) {
      next[idx] = { ...next[idx], enabled: true };
    } else {
      next.push({ domain: activeTabHost, enabled: true });
    }
  } else if (idx >= 0) {
    next.splice(idx, 1);
  }

  await chrome.storage.local.set({ includedSites: next });
  await sendTabMessage({
    type: 'WR_APPLY_SETTINGS',
    settings: { includedSites: next },
  });
});

els.toggleFloating.addEventListener('change', async () => {
  const snap = await sendTabMessage({
    type: 'WR_SET_PLAYER_VISIBLE',
    visible: els.toggleFloating.checked,
  });
  renderState(snap);
});

window.addEventListener('unload', () => {
  if (pollTimer) clearInterval(pollTimer);
});

init();
