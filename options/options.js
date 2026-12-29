const HELPER_URL = 'http://127.0.0.1:8765';

// 40 curated accent color shades (whites, reds, oranges, yellows, greens, teals, sky blues, blues, navy, purples, pinks)
const THEME_COLORS = [
  { name: 'Pure White', hex: '#f8fafc' },
  { name: 'Warm Ivory', hex: '#e7e5e4' },
  { name: 'Cool Silver', hex: '#cbd5e1' },
  { name: 'Slate Mist', hex: '#94a3b8' },
  { name: 'Crimson', hex: '#dc2626' },
  { name: 'Red', hex: '#ef4444' },
  { name: 'Coral Red', hex: '#f87171' },
  { name: 'Rose', hex: '#f43f5e' },
  { name: 'Hot Pink', hex: '#ec4899' },
  { name: 'Blush Pink', hex: '#f472b6' },

  { name: 'Burnt Orange', hex: '#ea580c' },
  { name: 'Orange', hex: '#f97316' },
  { name: 'Tangerine', hex: '#fb923c' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Gold', hex: '#eab308' },
  { name: 'Yellow', hex: '#facc15' },
  { name: 'Lemon', hex: '#fde047' },
  { name: 'Chartreuse', hex: '#a3e635' },
  { name: 'Lime', hex: '#84cc16' },
  { name: 'Neon Mint', hex: '#4ade80' },

  { name: 'Forest', hex: '#15803d' },
  { name: 'Green', hex: '#22c55e' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Jade', hex: '#059669' },
  { name: 'Mint', hex: '#34d399' },
  { name: 'Teal', hex: '#14b8a6' },
  { name: 'Deep Teal', hex: '#0d9488' },
  { name: 'Aqua', hex: '#2dd4bf' },
  { name: 'Cyan', hex: '#06b6d4' },
  { name: 'Sky Blue', hex: '#38bdf8' },

  { name: 'Cerulean', hex: '#0ea5e9' },
  { name: 'Azure', hex: '#3b82f6' },
  { name: 'Royal Blue', hex: '#2563eb' },
  { name: 'Navy Blue', hex: '#1e3a8a' },
  { name: 'Deep Navy', hex: '#1e40af' },
  { name: 'Indigo', hex: '#6366f1' },
  { name: 'Violet', hex: '#8b5cf6' },
  { name: 'Purple', hex: '#a855f7' },
  { name: 'Fuchsia', hex: '#d946ef' },
  { name: 'Magenta', hex: '#c026d3' },
];

const els = {
  enabled: document.getElementById('opt-enabled'),
  enabledLabel: document.getElementById('enabled-label'),
  mainContainer: document.getElementById('main-container'),
  showBar: document.getElementById('opt-show-bar'),
  smart: document.getElementById('opt-smart'),
  rate: document.getElementById('opt-rate'),
  rateVal: document.getElementById('opt-rate-val'),
  pitch: document.getElementById('opt-pitch'),
  pitchVal: document.getElementById('opt-pitch-val'),
  pause: document.getElementById('opt-pause'),
  pauseVal: document.getElementById('opt-pause-val'),
  scale: document.getElementById('opt-scale'),
  scaleVal: document.getElementById('opt-scale-val'),
  opacity: document.getElementById('opt-opacity'),
  opacityVal: document.getElementById('opt-opacity-val'),
  delay: document.getElementById('opt-delay'),
  delayVal: document.getElementById('opt-delay-val'),
  previewPill: document.getElementById('preview-pill'),
  previewSpeed: document.getElementById('preview-speed'),
  floatingHost: document.getElementById('floating-host'),
  previewDragHandle: document.getElementById('preview-drag-handle'),
  swatchGrid: document.getElementById('swatch-grid'),
  themeHex: document.getElementById('theme-hex'),
  resetPos: document.getElementById('btn-reset-pos'),
  savedToast: document.getElementById('saved-toast'),
  storageInfo: document.getElementById('storage-info'),
  helperBanner: document.getElementById('helper-banner'),
  helperText: document.getElementById('helper-text'),
  retryHelper: document.getElementById('btn-retry-helper'),
  voiceSearch: document.getElementById('voice-search'),
  previewSample: document.getElementById('preview-sample'),
  voiceGroups: document.getElementById('voice-groups'),
  voicesBody: document.getElementById('voices-body'),
  voicesExpandFooter: document.getElementById('voices-expand-footer'),
  btnToggleVoices: document.getElementById('btn-toggle-voices'),
  voicesToggleLabel: document.getElementById('voices-toggle-label'),
  includeEnabled: document.getElementById('opt-include-enabled'),
  sitesCount: document.getElementById('sites-count'),
  siteInput: document.getElementById('include-site-input'),
  btnAddSite: document.getElementById('btn-add-site'),
  sitesList: document.getElementById('sites-list'),
  sitesExpandFooter: document.getElementById('sites-expand-footer'),
  btnToggleSites: document.getElementById('btn-toggle-sites'),
  sitesToggleLabel: document.getElementById('sites-toggle-label'),
  shortcutsList: document.getElementById('shortcuts-list'),
  btnOpenShortcuts: document.getElementById('btn-open-shortcuts'),
  btnRefreshShortcuts: document.getElementById('btn-refresh-shortcuts'),
};

const VOICES_COLLAPSED_LIMIT = 5;
const SITES_COLLAPSED_LIMIT = 10;

let voicesExpanded = false;
let sitesExpanded = false;

let currentSettings = {
  pluginEnabled: true,
  showFloatingPlayer: true,
  smartPhrasing: true,
  rate: 1.0,
  pitch: 1.0,
  pauseMs: 220,
  idleOpacity: 0.2,
  idleDelaySec: 3,
  floatingScale: 1.0,
  themeColor: '#10b981',
  voiceURI: '',
  includeListEnabled: true,
  includedSites: [],
};

let helperOffline = [];
let helperOnlineVoices = [];
let helperOnline = false;
let busyVoiceIds = new Set();

let activePreviewId = null;
let activePreviewLoading = false;
let activePreviewAudio = null;
let previewToken = 0;
let savedTimer = null;
let opacityPreviewTimer = null;
let liveSyncRaf = null;

async function broadcastToOpenTabs(message) {
  try {
    const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    for (const tab of tabs) {
      if (typeof tab.id === 'number') {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

function applyThemeColor(hex) {
  const clean = (hex || '#10b981').replace('#', '');
  if (clean.length !== 6) return;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const onAccent = lum > 0.62 ? '#0a0a0c' : '#ffffff';

  const root = document.documentElement;
  root.style.setProperty('--accent', `#${clean}`);
  root.style.setProperty('--accent-text', onAccent);
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
  root.style.setProperty('--accent-border', `rgba(${r}, ${g}, ${b}, 0.42)`);
  els.themeHex.textContent = `#${clean.toUpperCase()}`;

  for (const btn of els.swatchGrid.querySelectorAll('.swatch')) {
    btn.classList.toggle(
      'active',
      btn.dataset.hex.toLowerCase() === `#${clean}`.toLowerCase()
    );
  }
}

function renderSwatches() {
  els.swatchGrid.textContent = '';
  const frag = document.createDocumentFragment();
  for (const c of THEME_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.style.backgroundColor = c.hex;
    btn.dataset.hex = c.hex;
    btn.title = `${c.name} (${c.hex.toUpperCase()})`;
    btn.setAttribute('aria-label', c.name);
    if (c.hex.toLowerCase() === currentSettings.themeColor.toLowerCase()) {
      btn.classList.add('active');
    }
    btn.addEventListener('click', async () => {
      applyThemeColor(c.hex);
      broadcastToOpenTabs({ type: 'WR_LIVE_THEME', themeColor: c.hex });
      await save({ themeColor: c.hex }, `Theme: ${c.name}`);
    });
    frag.appendChild(btn);
  }
  els.swatchGrid.appendChild(frag);
}

function applyEnabledState() {
  const on = Boolean(currentSettings.pluginEnabled);
  els.enabledLabel.textContent = on ? 'Plugin ON' : 'Plugin OFF';
  els.mainContainer.classList.toggle('plugin-off', !on);
  els.floatingHost.classList.toggle('plugin-off', !on);
  els.floatingHost.classList.toggle('hidden', !currentSettings.showFloatingPlayer);
}

function applyPreviewScale() {
  els.previewPill.style.transform = `scale(${currentSettings.floatingScale})`;
  els.previewSpeed.textContent = `${Number(currentSettings.rate.toFixed(2))}x`;
}

function flashSaved(text = 'Saved') {
  els.savedToast.textContent = text;
  els.savedToast.classList.add('show');
  if (savedTimer) clearTimeout(savedTimer);
  savedTimer = setTimeout(() => {
    els.savedToast.classList.remove('show');
  }, 1600);
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function updateStorageUsage() {
  try {
    const extBytes = chrome.storage.local.getBytesInUse
      ? await chrome.storage.local.getBytesInUse(null)
      : 0;
    const voicesBytes = helperOffline.reduce(
      (sum, v) => sum + (v.downloaded ? v.sizeBytes || 0 : 0),
      0
    );
    els.storageInfo.textContent = `Voices: ${formatBytes(voicesBytes)} · Ext: ${formatBytes(extBytes)}`;
  } catch {
    els.storageInfo.textContent = 'Storage: ready';
  }
}

async function save(partial, label = 'Saved') {
  Object.assign(currentSettings, partial);
  await chrome.storage.local.set(partial);
  broadcastToOpenTabs({ type: 'WR_APPLY_SETTINGS', settings: partial });
  flashSaved(label);
  updateStorageUsage();
}

const V_ICONS = {
  play: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.8-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"/></svg>`,
  stop: `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="2"/></svg>`,
  star: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  download: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
  spinner: `<svg class="v-spin" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
  borderLoader: `<svg class="border-loader" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><rect class="track" x="2" y="2" width="36" height="36" rx="11" ry="11" pathLength="100"/><rect class="runner" x="2" y="2" width="36" height="36" rx="11" ry="11" pathLength="100"/></svg>`,
};

function makeSpacer() {
  const sp = document.createElement('span');
  sp.className = 'v-icon-spacer';
  sp.setAttribute('aria-hidden', 'true');
  return sp;
}

function updatePreviewButtons() {
  const buttons = els.voiceGroups.querySelectorAll('button[data-preview-key]');
  for (const btn of buttons) {
    const isThis = activePreviewId !== null && btn.dataset.previewKey === activePreviewId;
    const isLoading = isThis && activePreviewLoading;
    btn.classList.toggle('preview-active', isThis);
    btn.classList.toggle('preview-loading', isLoading);
    btn.innerHTML = isThis
      ? `${V_ICONS.stop}${isLoading ? V_ICONS.borderLoader : ''}`
      : V_ICONS.play;
    btn.title = isThis
      ? activePreviewLoading
        ? 'Loading preview… (click to cancel)'
        : 'Stop preview'
      : 'Preview voice';
    btn.setAttribute('aria-label', btn.title);
  }
}

function stopActivePreview(shouldUpdateUI = true) {
  previewToken++;
  activePreviewLoading = false;
  if (activePreviewAudio) {
    try {
      activePreviewAudio.pause();
      activePreviewAudio.src = '';
    } catch {
      // ignore
    }
    activePreviewAudio = null;
  }
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
  activePreviewId = null;
  if (shouldUpdateUI) updatePreviewButtons();
}

async function togglePreviewBrowser(voice) {
  const key = voice.voiceURI;
  if (activePreviewId === key) {
    stopActivePreview(true);
    return;
  }

  stopActivePreview(false);
  const myToken = previewToken;
  activePreviewId = key;
  activePreviewLoading = true;
  updatePreviewButtons();

  const text =
    els.previewSample.value.trim() ||
    'Hello! This is how PagePulse -  Webpages Reader sounds when reading a paragraph naturally.';
  const utt = new SpeechSynthesisUtterance(text);
  utt.rate = currentSettings.rate;
  utt.pitch = currentSettings.pitch;
  utt.voice = voice;

  utt.onstart = () => {
    if (myToken !== previewToken) return;
    activePreviewLoading = false;
    updatePreviewButtons();
  };
  utt.onend = () => {
    if (myToken !== previewToken) return;
    activePreviewLoading = false;
    activePreviewId = null;
    updatePreviewButtons();
  };
  utt.onerror = () => {
    if (myToken !== previewToken) return;
    activePreviewLoading = false;
    activePreviewId = null;
    updatePreviewButtons();
  };

  window.speechSynthesis.speak(utt);
}

async function togglePreviewNeural(voice) {
  const key = `neural:${voice.id}`;
  if (activePreviewId === key) {
    stopActivePreview(true);
    return;
  }

  stopActivePreview(false);
  const myToken = previewToken;
  activePreviewId = key;
  activePreviewLoading = true;
  updatePreviewButtons();

  const text =
    els.previewSample.value.trim() ||
    'Hello! This is how PagePulse -  Webpages Reader sounds when reading a paragraph naturally.';

  try {
    let res;
    if (voice.mode === 'offline' && !voice.downloaded) {
      res = await fetch(
        `${HELPER_URL}/voices/${encodeURIComponent(voice.id)}/sample`,
        { cache: 'no-store' }
      );
    } else {
      res = await fetch(`${HELPER_URL}/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voice_id: voice.id,
          text,
          rate: currentSettings.rate,
          pitch: currentSettings.pitch,
        }),
      });
    }
    if (myToken !== previewToken) return;
    if (!res.ok) throw new Error(`Server returned ${res.status}`);

    const blob = await res.blob();
    if (myToken !== previewToken) return;

    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    activePreviewAudio = audio;

    audio.onplaying = () => {
      if (myToken !== previewToken) return;
      activePreviewLoading = false;
      updatePreviewButtons();
    };
    audio.onended = () => {
      URL.revokeObjectURL(url);
      if (myToken !== previewToken) return;
      activePreviewLoading = false;
      activePreviewAudio = null;
      activePreviewId = null;
      updatePreviewButtons();
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      if (myToken !== previewToken) return;
      activePreviewLoading = false;
      activePreviewAudio = null;
      activePreviewId = null;
      updatePreviewButtons();
    };
    await audio.play();
  } catch {
    if (myToken !== previewToken) return;
    activePreviewLoading = false;
    activePreviewId = null;
    flashSaved('Could not play voice preview');
    updatePreviewButtons();
  }
}

async function fetchHelperVoices() {
  try {
    const res = await fetch(`${HELPER_URL}/voices`, { cache: 'no-store' });
    if (!res.ok) throw new Error('bad status');
    const data = await res.json();
    helperOffline = Array.isArray(data.offline) ? data.offline : [];
    helperOnlineVoices = Array.isArray(data.online) ? data.online : [];
    helperOnline = true;
    els.helperBanner.classList.remove('hidden');
    els.helperBanner.classList.add('ok');
    els.helperText.innerHTML =
      `Free Voice Engine connected · <strong>${helperOffline.length}</strong> downloadable Offline Piper models + <strong>${helperOnlineVoices.length}</strong> free Online Neural voices.`;
  } catch {
    helperOffline = [];
    helperOnlineVoices = [];
    helperOnline = false;
    els.helperBanner.classList.remove('hidden', 'ok');
    els.helperText.innerHTML =
      `To load the <strong>10 downloadable Offline Piper voices</strong> and <strong>18 free Online Neural voices</strong>, double-click <code>start_voices.bat</code> inside the project folder and click <strong>Refresh</strong>.`;
  }
  updateStorageUsage();
  renderVoices();
}

async function downloadNeuralVoice(voice) {
  busyVoiceIds.add(voice.id);
  renderVoices();
  try {
    const res = await fetch(
      `${HELPER_URL}/voices/${encodeURIComponent(voice.id)}/download`,
      { method: 'POST' }
    );
    if (!res.ok) throw new Error('Download failed');
    await fetchHelperVoices();
    flashSaved(`Downloaded ${voice.name}`);
  } catch {
    flashSaved('Download failed — check voice helper');
  } finally {
    busyVoiceIds.delete(voice.id);
    renderVoices();
  }
}

async function deleteNeuralVoice(voice) {
  busyVoiceIds.add(voice.id);
  renderVoices();
  try {
    const res = await fetch(
      `${HELPER_URL}/voices/${encodeURIComponent(voice.id)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) throw new Error('Delete failed');
    if (currentSettings.voiceURI === `neural:${voice.id}`) {
      await save({ voiceURI: '' }, 'Deleted & reset default');
    } else {
      flashSaved(`Deleted ${voice.name}`);
    }
    await fetchHelperVoices();
  } catch {
    flashSaved('Could not delete voice');
  } finally {
    busyVoiceIds.delete(voice.id);
    renderVoices();
  }
}

function classifyBrowserVoice(v) {
  const n = `${v.name} ${v.voiceURI}`.toLowerCase();
  const isLegacy = /microsoft\s+(david|mark|zira)\b/.test(n);
  const isNatural = /natural|neural|wavenet|studio|premium|enhanced|aria|jenny|guy|neerja|prabhat|google/.test(n);
  return { isLegacy, isNatural };
}

function buildBrowserVoiceCard(v) {
  const info = classifyBrowserVoice(v);
  const isDefault = currentSettings.voiceURI === v.voiceURI;
  const isPreviewing = activePreviewId === v.voiceURI;

  const row = document.createElement('div');
  row.className = `voice-item${isDefault ? ' selected' : ''}`;

  const meta = document.createElement('div');
  meta.className = 'voice-meta';

  const name = document.createElement('div');
  name.className = 'voice-name';
  name.textContent = v.name;

  const tags = document.createElement('div');
  tags.className = 'voice-tags';

  const langTag = document.createElement('span');
  langTag.className = 'tag';
  langTag.textContent = v.lang;
  tags.appendChild(langTag);

  const modeTag = document.createElement('span');
  modeTag.className = `tag ${v.localService ? 'offline' : 'online'}`;
  modeTag.textContent = v.localService ? 'Offline · Ready' : 'Online · Browser';
  tags.appendChild(modeTag);

  if (info.isLegacy) {
    const legTag = document.createElement('span');
    legTag.className = 'tag legacy';
    legTag.textContent = 'Legacy OS';
    tags.appendChild(legTag);
  } else if (info.isNatural) {
    const natTag = document.createElement('span');
    natTag.className = 'tag offline';
    natTag.textContent = 'Natural';
    tags.appendChild(natTag);
  }

  meta.appendChild(name);
  meta.appendChild(tags);

  const actions = document.createElement('div');
  actions.className = 'voice-actions';

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.dataset.previewKey = v.voiceURI;
  previewBtn.className = `v-icon-btn${isPreviewing ? ' preview-active' : ''}`;
  previewBtn.innerHTML = isPreviewing ? V_ICONS.stop : V_ICONS.play;
  previewBtn.title = isPreviewing ? 'Stop preview' : 'Preview voice';
  previewBtn.setAttribute('aria-label', previewBtn.title);
  previewBtn.addEventListener('click', () => togglePreviewBrowser(v));

  const defaultBtn = document.createElement('button');
  defaultBtn.type = 'button';
  defaultBtn.className = `v-icon-btn ${isDefault ? 'active-default' : 'primary'}`;
  defaultBtn.innerHTML = isDefault ? V_ICONS.check : V_ICONS.star;
  defaultBtn.title = isDefault ? 'Current default voice' : 'Set as default voice';
  defaultBtn.setAttribute('aria-label', defaultBtn.title);
  defaultBtn.disabled = isDefault;
  defaultBtn.addEventListener('click', async () => {
    await save({ voiceURI: v.voiceURI }, 'Default voice updated');
    renderVoices();
  });

  actions.appendChild(previewBtn);
  actions.appendChild(defaultBtn);
  actions.appendChild(makeSpacer());
  row.appendChild(meta);
  row.appendChild(actions);
  return row;
}

function buildOfflinePiperCard(v) {
  const uri = `neural:${v.id}`;
  const isDefault = currentSettings.voiceURI === uri;
  const isPreviewing = activePreviewId === uri;
  const isBusy = busyVoiceIds.has(v.id);

  const row = document.createElement('div');
  row.className = `voice-item${isDefault ? ' selected' : ''}`;

  const meta = document.createElement('div');
  meta.className = 'voice-meta';

  const name = document.createElement('div');
  name.className = 'voice-name';
  name.textContent = `${v.name} — ${v.region} (${v.gender})`;

  const tags = document.createElement('div');
  tags.className = 'voice-tags';

  const langTag = document.createElement('span');
  langTag.className = 'tag';
  langTag.textContent = v.lang;
  tags.appendChild(langTag);

  const styleTag = document.createElement('span');
  styleTag.className = 'tag offline';
  styleTag.textContent = `Offline Neural · ${v.style}`;
  tags.appendChild(styleTag);

  const statusTag = document.createElement('span');
  statusTag.className = 'tag';
  statusTag.textContent = v.downloaded
    ? `${formatBytes(v.sizeBytes)} · ${v.folder}`
    : `~${v.estMB} MB`;
  tags.appendChild(statusTag);

  meta.appendChild(name);
  meta.appendChild(tags);

  const actions = document.createElement('div');
  actions.className = 'voice-actions';

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.dataset.previewKey = uri;
  previewBtn.className = `v-icon-btn${isPreviewing ? ' preview-active' : ''}`;
  previewBtn.innerHTML = isPreviewing ? V_ICONS.stop : V_ICONS.play;
  previewBtn.title = isPreviewing ? 'Stop preview' : 'Preview voice';
  previewBtn.setAttribute('aria-label', previewBtn.title);
  previewBtn.addEventListener('click', () => togglePreviewNeural(v));
  actions.appendChild(previewBtn);

  if (v.downloaded) {
    const defaultBtn = document.createElement('button');
    defaultBtn.type = 'button';
    defaultBtn.className = `v-icon-btn ${isDefault ? 'active-default' : 'primary'}`;
    defaultBtn.innerHTML = isDefault ? V_ICONS.check : V_ICONS.star;
    defaultBtn.title = isDefault ? 'Current default voice' : 'Set as default voice';
    defaultBtn.setAttribute('aria-label', defaultBtn.title);
    defaultBtn.disabled = isDefault || isBusy;
    defaultBtn.addEventListener('click', async () => {
      await save({ voiceURI: uri }, `${v.name} set as default`);
      renderVoices();
    });
    actions.appendChild(defaultBtn);

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'v-icon-btn danger';
    deleteBtn.innerHTML = isBusy ? V_ICONS.spinner : V_ICONS.trash;
    deleteBtn.title = isBusy ? 'Deleting…' : `Delete ${v.name} (${v.folder})`;
    deleteBtn.setAttribute('aria-label', deleteBtn.title);
    deleteBtn.disabled = isBusy;
    deleteBtn.addEventListener('click', () => deleteNeuralVoice(v));
    actions.appendChild(deleteBtn);
  } else {
    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'v-icon-btn primary';
    dlBtn.innerHTML = isBusy ? V_ICONS.spinner : V_ICONS.download;
    dlBtn.title = isBusy ? 'Downloading…' : `Download offline model (~${v.estMB} MB)`;
    dlBtn.setAttribute('aria-label', dlBtn.title);
    dlBtn.disabled = isBusy;
    dlBtn.addEventListener('click', () => downloadNeuralVoice(v));
    actions.appendChild(dlBtn);
    actions.appendChild(makeSpacer());
  }

  row.appendChild(meta);
  row.appendChild(actions);
  return row;
}

function buildOnlineEdgeCard(v) {
  const uri = `neural:${v.id}`;
  const isDefault = currentSettings.voiceURI === uri;
  const isPreviewing = activePreviewId === uri;

  const row = document.createElement('div');
  row.className = `voice-item${isDefault ? ' selected' : ''}`;

  const meta = document.createElement('div');
  meta.className = 'voice-meta';

  const name = document.createElement('div');
  name.className = 'voice-name';
  name.textContent = `${v.name} — ${v.region} (${v.gender})`;

  const tags = document.createElement('div');
  tags.className = 'voice-tags';

  const langTag = document.createElement('span');
  langTag.className = 'tag';
  langTag.textContent = v.lang;
  tags.appendChild(langTag);

  const styleTag = document.createElement('span');
  styleTag.className = 'tag online';
  styleTag.textContent = `Online Stream · ${v.style}`;
  tags.appendChild(styleTag);

  meta.appendChild(name);
  meta.appendChild(tags);

  const actions = document.createElement('div');
  actions.className = 'voice-actions';

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.dataset.previewKey = uri;
  previewBtn.className = `v-icon-btn${isPreviewing ? ' preview-active' : ''}`;
  previewBtn.innerHTML = isPreviewing ? V_ICONS.stop : V_ICONS.play;
  previewBtn.title = isPreviewing ? 'Stop preview' : 'Preview voice';
  previewBtn.setAttribute('aria-label', previewBtn.title);
  previewBtn.addEventListener('click', () => togglePreviewNeural(v));
  actions.appendChild(previewBtn);

  const defaultBtn = document.createElement('button');
  defaultBtn.type = 'button';
  defaultBtn.className = `v-icon-btn ${isDefault ? 'active-default' : 'primary'}`;
  defaultBtn.innerHTML = isDefault ? V_ICONS.check : V_ICONS.star;
  defaultBtn.title = isDefault ? 'Current default voice' : 'Set as default voice';
  defaultBtn.setAttribute('aria-label', defaultBtn.title);
  defaultBtn.disabled = isDefault;
  defaultBtn.addEventListener('click', async () => {
    await save({ voiceURI: uri }, `${v.name} set as default`);
    renderVoices();
  });
  actions.appendChild(defaultBtn);
  actions.appendChild(makeSpacer());

  row.appendChild(meta);
  row.appendChild(actions);
  return row;
}

function renderSection(title, hint, cardElements, emptyText, totalCount = cardElements.length) {
  const section = document.createElement('div');

  const header = document.createElement('div');
  header.className = 'group-header';

  const left = document.createElement('span');
  left.textContent = `${title} (${totalCount})`;

  const right = document.createElement('span');
  right.className = 'group-hint';
  right.textContent = hint;

  header.appendChild(left);
  header.appendChild(right);
  section.appendChild(header);

  if (cardElements.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = emptyText;
    section.appendChild(empty);
    return section;
  }

  const list = document.createElement('div');
  list.className = 'group-list';
  for (const el of cardElements) list.appendChild(el);
  section.appendChild(list);
  return section;
}

function renderVoices() {
  const q = els.voiceSearch.value.trim().toLowerCase();
  const match = (str) => !q || str.toLowerCase().includes(q);
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

  const browserVoices = (window.speechSynthesis.getVoices() || []).filter((v) =>
    match(`${v.name} ${v.lang}`)
  );
  const offlineBrowser = browserVoices.filter((v) => v.localService);
  const onlineBrowser = browserVoices.filter((v) => !v.localService);

  const piperFiltered = helperOffline.filter((v) =>
    match(`${v.name} ${v.lang} ${v.region} ${v.gender} ${v.style}`)
  );

  const edgeFiltered = helperOnlineVoices.filter((v) =>
    match(`${v.name} ${v.lang} ${v.region} ${v.gender} ${v.style}`)
  );

  els.voiceGroups.textContent = '';

  // Offline: downloaded & ready-to-use A-Z on top, then undownloaded A-Z below
  const offlineReady = [
    ...piperFiltered.filter((v) => v.downloaded).map((v) => ({ name: v.name, el: buildOfflinePiperCard(v) })),
    ...offlineBrowser.map((v) => ({ name: v.name, el: buildBrowserVoiceCard(v) })),
  ].sort(byName);

  const offlinePending = piperFiltered
    .filter((v) => !v.downloaded)
    .map((v) => ({ name: v.name, el: buildOfflinePiperCard(v) }))
    .sort(byName);

  const offlineCards = [...offlineReady, ...offlinePending].map((item) => item.el);

  // Online: strictly A-Z
  const onlineCards = [
    ...edgeFiltered.map((v) => ({ name: v.name, el: buildOnlineEdgeCard(v) })),
    ...onlineBrowser.map((v) => ({ name: v.name, el: buildBrowserVoiceCard(v) })),
  ]
    .sort(byName)
    .map((item) => item.el);

  const visibleOffline = voicesExpanded
    ? offlineCards
    : offlineCards.slice(0, VOICES_COLLAPSED_LIMIT);
  const visibleOnline = voicesExpanded
    ? onlineCards
    : onlineCards.slice(0, VOICES_COLLAPSED_LIMIT);

  const hasMoreVoices =
    offlineCards.length > VOICES_COLLAPSED_LIMIT ||
    onlineCards.length > VOICES_COLLAPSED_LIMIT;
  els.voicesExpandFooter.classList.toggle('hidden', !hasMoreVoices);
  els.btnToggleVoices.setAttribute('aria-expanded', String(voicesExpanded));
  els.voicesToggleLabel.textContent = voicesExpanded ? 'Collapse' : 'Expand';

  els.voiceGroups.appendChild(
    renderSection(
      'Offline Models',
      'Download to voices/ for offline use · Instant & free',
      visibleOffline,
      'No offline voices match your filter.',
      offlineCards.length
    )
  );

  els.voiceGroups.appendChild(
    renderSection(
      'Online Models',
      'Streamed online · Preview or Set Default',
      visibleOnline,
      helperOnline
        ? 'No online voices match your filter.'
        : 'Start start_voices.bat to load the 18 online neural voices.',
      onlineCards.length
    )
  );
}

function attachFloatingDrag() {
  const host = els.floatingHost;
  const handle = els.previewDragHandle;
  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  handle.addEventListener('pointerdown', (e) => {
    dragging = true;
    const rect = host.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    handle.setPointerCapture(e.pointerId);
  });

  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const left = Math.min(Math.max(6, e.clientX - offsetX), window.innerWidth - 60);
    const top = Math.min(Math.max(6, e.clientY - offsetY), window.innerHeight - 250);
    host.style.right = 'auto';
    host.style.transform = 'none';
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
    currentSettings.playerPos = { left, top };
  });

  handle.addEventListener('pointerup', async (e) => {
    if (!dragging) return;
    dragging = false;
    try {
      handle.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (currentSettings.playerPos) {
      await save({ playerPos: currentSettings.playerPos }, 'Position saved');
    }
  });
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

function setVoicesExpanded(expanded) {
  voicesExpanded = expanded;
  els.btnToggleVoices.setAttribute('aria-expanded', String(expanded));
  els.voicesToggleLabel.textContent = expanded ? 'Collapse' : 'Expand';
  sessionStorage.setItem('pp_voices_expanded', expanded ? '1' : '0');
  renderVoices();
}

function setSitesExpanded(expanded) {
  sitesExpanded = expanded;
  els.btnToggleSites.setAttribute('aria-expanded', String(expanded));
  els.sitesToggleLabel.textContent = expanded ? 'Collapse' : 'Expand';
  sessionStorage.setItem('pp_sites_expanded', expanded ? '1' : '0');
  renderIncludedSites();
}

function renderIncludedSites() {
  const sites = Array.isArray(currentSettings.includedSites)
    ? currentSettings.includedSites
    : [];
  els.sitesCount.textContent = `${sites.length} ${sites.length === 1 ? 'site' : 'sites'}`;
  els.includeEnabled.checked = currentSettings.includeListEnabled !== false;
  els.sitesList.textContent = '';

  const hasMoreSites = sites.length > SITES_COLLAPSED_LIMIT;
  els.sitesExpandFooter.classList.toggle('hidden', !hasMoreSites);
  els.btnToggleSites.setAttribute('aria-expanded', String(sitesExpanded));
  els.sitesToggleLabel.textContent = sitesExpanded ? 'Collapse' : 'Expand';

  if (sites.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.innerHTML =
      'No websites added yet. Turn on <strong>Include this Website</strong> from the toolbar popup on any page, or add a domain above.';
    els.sitesList.appendChild(empty);
    return;
  }

  const visibleSites = sitesExpanded ? sites : sites.slice(0, SITES_COLLAPSED_LIMIT);
  const frag = document.createDocumentFragment();
  visibleSites.forEach((entry, index) => {
    const isEnabled = entry.enabled !== false;
    const row = document.createElement('div');
    row.className = `site-row${isEnabled ? '' : ' disabled'}`;

    const left = document.createElement('div');
    left.className = 'site-left';

    const label = document.createElement('label');
    label.className = 'switch';
    label.title = isEnabled ? 'Disable floating bar on this site' : 'Enable floating bar on this site';

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = isEnabled;
    chk.addEventListener('change', async () => {
      const next = [...sites];
      next[index] = { ...next[index], enabled: chk.checked };
      await save({ includedSites: next }, chk.checked ? 'Site enabled' : 'Site paused');
      renderIncludedSites();
    });

    const slider = document.createElement('span');
    slider.className = 'slider';
    label.appendChild(chk);
    label.appendChild(slider);

    const badge = document.createElement('span');
    badge.className = 'site-domain';
    badge.textContent = entry.domain;

    left.appendChild(label);
    left.appendChild(badge);

    const actions = document.createElement('div');
    actions.className = 'site-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'v-icon-btn';
    editBtn.innerHTML = V_ICONS.edit;
    editBtn.title = 'Edit domain';
    editBtn.setAttribute('aria-label', 'Edit domain');
    editBtn.addEventListener('click', async () => {
      const updated = window.prompt('Edit website domain:', entry.domain);
      if (updated === null) return;
      const clean = normalizeDomain(updated);
      if (!clean) return;
      const next = [...sites];
      next[index] = { ...next[index], domain: clean };
      await save({ includedSites: next }, 'Domain updated');
      renderIncludedSites();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'v-icon-btn danger';
    delBtn.innerHTML = V_ICONS.trash;
    delBtn.title = `Remove ${entry.domain}`;
    delBtn.setAttribute('aria-label', `Remove ${entry.domain}`);
    delBtn.addEventListener('click', async () => {
      const next = sites.filter((_, i) => i !== index);
      await save({ includedSites: next }, 'Site removed');
      renderIncludedSites();
    });

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);

    row.appendChild(left);
    row.appendChild(actions);
    frag.appendChild(row);
  });

  els.sitesList.appendChild(frag);
}

async function addIncludedSite() {
  const clean = normalizeDomain(els.siteInput.value);
  if (!clean) return;
  const sites = Array.isArray(currentSettings.includedSites)
    ? [...currentSettings.includedSites]
    : [];
  const exists = sites.findIndex((s) => normalizeDomain(s.domain) === clean);
  if (exists >= 0) {
    sites[exists] = { ...sites[exists], enabled: true };
  } else {
    sites.push({ domain: clean, enabled: true });
  }
  els.siteInput.value = '';
  await save({ includedSites: sites }, `Added ${clean}`);
  renderIncludedSites();
}

async function init() {
  const data = await chrome.storage.local.get([...Object.keys(currentSettings), 'playerPos']);
  for (const key of Object.keys(currentSettings)) {
    if (data[key] !== undefined) currentSettings[key] = data[key];
  }
  if (data.playerPos && typeof data.playerPos.left === 'number' && typeof data.playerPos.top === 'number') {
    els.floatingHost.style.right = 'auto';
    els.floatingHost.style.transform = 'none';
    els.floatingHost.style.left = `${data.playerPos.left}px`;
    els.floatingHost.style.top = `${data.playerPos.top}px`;
  }

  els.enabled.checked = currentSettings.pluginEnabled;
  els.showBar.checked = currentSettings.showFloatingPlayer;
  els.smart.checked = currentSettings.smartPhrasing;
  els.rate.value = String(currentSettings.rate);
  els.rateVal.textContent = `${Number(currentSettings.rate.toFixed(2))}x`;
  els.pitch.value = String(currentSettings.pitch);
  els.pitchVal.textContent = currentSettings.pitch.toFixed(2);
  els.pause.value = String(currentSettings.pauseMs);
  els.pauseVal.textContent = `${currentSettings.pauseMs}ms`;
  const scalePct = Math.round(currentSettings.floatingScale * 100);
  els.scale.value = String(scalePct);
  els.scaleVal.textContent = `${scalePct}%`;
  const opPct = Math.round(currentSettings.idleOpacity * 100);
  els.opacity.value = String(opPct);
  els.opacityVal.textContent = `${opPct}%`;
  els.delay.value = String(currentSettings.idleDelaySec);
  els.delayVal.textContent = `${currentSettings.idleDelaySec}s`;

  renderSwatches();
  applyThemeColor(currentSettings.themeColor);
  applyEnabledState();
  applyPreviewScale();
  attachFloatingDrag();
  // Restore expand states (collapsed by default: top 5 voices each, top 10 sites)
  voicesExpanded = sessionStorage.getItem('pp_voices_expanded') === '1';
  sitesExpanded = sessionStorage.getItem('pp_sites_expanded') === '1';

  renderIncludedSites();
  renderShortcuts();
  renderVoices();
  window.speechSynthesis.onvoiceschanged = renderVoices;
  await fetchHelperVoices();

  // Restore main page scroll position after refresh once voice cards have rendered
  const savedScroll = Number(sessionStorage.getItem('pp_options_scrollY') || '0');
  if (savedScroll > 0) {
    requestAnimationFrame(() => window.scrollTo(0, savedScroll));
  }
}

window.addEventListener('scroll', () => {
  sessionStorage.setItem('pp_options_scrollY', String(Math.round(window.scrollY)));
}, { passive: true });

els.retryHelper.addEventListener('click', fetchHelperVoices);
els.enabled.addEventListener('change', async () => {
  const enabled = els.enabled.checked;
  currentSettings.pluginEnabled = enabled;
  applyEnabledState();
  if (!enabled) stopActivePreview(true);
  await save({ pluginEnabled: enabled }, enabled ? 'Plugin turned ON' : 'Plugin turned OFF');
});
els.showBar.addEventListener('change', async () => {
  currentSettings.showFloatingPlayer = els.showBar.checked;
  applyEnabledState();
  await save({ showFloatingPlayer: els.showBar.checked });
});
els.smart.addEventListener('change', () => save({ smartPhrasing: els.smart.checked }));

els.rate.addEventListener('input', () => {
  currentSettings.rate = Number(els.rate.value);
  els.rateVal.textContent = `${Number(currentSettings.rate.toFixed(2))}x`;
  applyPreviewScale();
  broadcastToOpenTabs({ type: 'WR_APPLY_SETTINGS', settings: { rate: currentSettings.rate } });
});
els.rate.addEventListener('change', () => save({ rate: Number(els.rate.value) }));

els.pitch.addEventListener('input', () => {
  const pitch = Number(els.pitch.value);
  els.pitchVal.textContent = pitch.toFixed(2);
  broadcastToOpenTabs({ type: 'WR_APPLY_SETTINGS', settings: { pitch } });
});
els.pitch.addEventListener('change', () => save({ pitch: Number(els.pitch.value) }));

els.pause.addEventListener('input', () => {
  const pauseMs = Number(els.pause.value);
  els.pauseVal.textContent = `${pauseMs}ms`;
  broadcastToOpenTabs({ type: 'WR_APPLY_SETTINGS', settings: { pauseMs } });
});
els.pause.addEventListener('change', () => save({ pauseMs: Number(els.pause.value) }));

els.scale.addEventListener('input', () => {
  const pct = Number(els.scale.value);
  currentSettings.floatingScale = pct / 100;
  els.scaleVal.textContent = `${pct}%`;
  applyPreviewScale();
  if (liveSyncRaf) cancelAnimationFrame(liveSyncRaf);
  liveSyncRaf = requestAnimationFrame(() => {
    broadcastToOpenTabs({
      type: 'WR_APPLY_SETTINGS',
      settings: { floatingScale: currentSettings.floatingScale },
    });
  });
});
els.scale.addEventListener('change', () => {
  const scale = Number(els.scale.value) / 100;
  save({ floatingScale: scale });
});

els.opacity.addEventListener('input', () => {
  const pct = Number(els.opacity.value);
  els.opacityVal.textContent = `${pct}%`;
  els.previewPill.style.opacity = String(pct / 100);
  broadcastToOpenTabs({
    type: 'WR_APPLY_SETTINGS',
    settings: { idleOpacity: pct / 100 },
  });
  if (opacityPreviewTimer) clearTimeout(opacityPreviewTimer);
  opacityPreviewTimer = setTimeout(() => {
    els.previewPill.style.opacity = '1';
  }, 2000);
});
els.opacity.addEventListener('change', () => {
  const opacity = Number(els.opacity.value) / 100;
  save({ idleOpacity: opacity });
  els.previewPill.style.opacity = String(opacity);
  if (opacityPreviewTimer) clearTimeout(opacityPreviewTimer);
  opacityPreviewTimer = setTimeout(() => {
    els.previewPill.style.opacity = '1';
  }, 2000);
});

els.delay.addEventListener('input', () => {
  const idleDelaySec = Number(els.delay.value);
  els.delayVal.textContent = `${idleDelaySec}s`;
  broadcastToOpenTabs({
    type: 'WR_APPLY_SETTINGS',
    settings: { idleDelaySec },
  });
});
els.delay.addEventListener('change', () => save({ idleDelaySec: Number(els.delay.value) }));

els.resetPos.addEventListener('click', async () => {
  await chrome.storage.local.remove('playerPos');
  els.floatingHost.style.left = '';
  els.floatingHost.style.right = '22px';
  els.floatingHost.style.top = '50%';
  els.floatingHost.style.transform = 'translateY(-50%)';
  broadcastToOpenTabs({ type: 'WR_APPLY_SETTINGS', settings: { resetPos: true } });
  flashSaved('Position reset');
});

els.voiceSearch.addEventListener('input', renderVoices);
els.btnToggleVoices.addEventListener('click', () => {
  setVoicesExpanded(!voicesExpanded);
});
els.btnToggleSites.addEventListener('click', () => {
  setSitesExpanded(!sitesExpanded);
});
els.includeEnabled.addEventListener('change', () =>
  save(
    { includeListEnabled: els.includeEnabled.checked },
    els.includeEnabled.checked ? 'Allowlist active' : 'Floating bar allowed on all sites'
  )
);
els.btnAddSite.addEventListener('click', addIncludedSite);
els.siteInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addIncludedSite();
});

async function renderShortcuts() {
  if (!els.shortcutsList) return;
  if (!chrome.commands || typeof chrome.commands.getAll !== 'function') {
    els.shortcutsList.textContent = '';
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Keyboard shortcuts API is unavailable in this browser context.';
    els.shortcutsList.appendChild(empty);
    return;
  }

  let commands = [];
  try {
    commands = await chrome.commands.getAll();
  } catch {
    commands = [];
  }

  const items = commands.filter((cmd) => cmd && cmd.name !== '_execute_action');
  els.shortcutsList.textContent = '';
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No keyboard shortcuts registered.';
    els.shortcutsList.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const cmd of items) {
    const row = document.createElement('div');
    row.className = 'shortcut-row';

    const desc = document.createElement('span');
    desc.className = 'shortcut-desc';
    desc.textContent = cmd.description || cmd.name;

    const kbd = document.createElement('kbd');
    kbd.className = 'shortcut-kbd' + (cmd.shortcut ? '' : ' unset');
    kbd.textContent = cmd.shortcut || 'Not set';

    row.appendChild(desc);
    row.appendChild(kbd);
    frag.appendChild(row);
  }
  els.shortcutsList.appendChild(frag);
}

if (els.btnRefreshShortcuts) {
  els.btnRefreshShortcuts.addEventListener('click', renderShortcuts);
}
if (els.btnOpenShortcuts) {
  els.btnOpenShortcuts.addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') renderShortcuts();
});

window.addEventListener('beforeunload', () => stopActivePreview(false));

init();
