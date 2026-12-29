const MENU_READ_SELECTION = 'wr-read-selection';
const MENU_TOGGLE_PLAYER = 'wr-toggle-player';

const DEFAULT_SETTINGS = {
  pluginEnabled: true,
  rate: 1.0,
  pitch: 1.0,
  pauseMs: 220,
  smartPhrasing: true,
  voiceURI: '',
  showFloatingPlayer: true,
  idleOpacity: 0.2,
  idleDelaySec: 3,
  floatingScale: 1.0,
  themeColor: '#10b981',
  includeListEnabled: true,
  includedSites: [], // [{ domain: 'example.com', enabled: true }]
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const toSet = {};
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (existing[key] === undefined) {
      toSet[key] = value;
    }
  }
  if (Object.keys(toSet).length > 0) {
    await chrome.storage.local.set(toSet);
  }

  try {
    await chrome.contextMenus.removeAll();
    chrome.contextMenus.create({
      id: MENU_READ_SELECTION,
      title: 'Read selected text',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: MENU_TOGGLE_PLAYER,
      title: 'Show / Hide PagePulse -  Webpages Reader Bar',
      contexts: ['page', 'selection'],
    });
  } catch (err) {
    console.warn('Context menu setup failed:', err);
  }
});

function isScriptableUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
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
    } catch (err) {
      console.warn('Could not inject content script:', err);
      return false;
    }
  }
}

async function sendToTab(tabId, message) {
  const ready = await ensureContentScript(tabId);
  if (!ready) return null;
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    console.warn('Failed to send message to tab:', err);
    return null;
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab || typeof tab.id !== 'number' || !isScriptableUrl(tab.url)) return;

  if (info.menuItemId === MENU_READ_SELECTION) {
    await sendToTab(tab.id, {
      type: 'WR_PLAY_SELECTION_FALLBACK',
      fallbackText: info.selectionText || '',
    });
  } else if (info.menuItemId === MENU_TOGGLE_PLAYER) {
    await sendToTab(tab.id, { type: 'WR_TOGGLE_PLAYER' });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || typeof tab.id !== 'number' || !isScriptableUrl(tab.url)) return;

  if (command === 'toggle-play-pause') {
    await sendToTab(tab.id, { type: 'WR_TOGGLE_PLAY_PAUSE' });
  } else if (command === 'stop-reading') {
    await sendToTab(tab.id, { type: 'WR_STOP' });
  } else if (command === 'toggle-player') {
    await sendToTab(tab.id, { type: 'WR_TOGGLE_PLAYER' });
  }
});

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function handleSpeakNeural(message) {
  try {
    const res = await fetch('http://127.0.0.1:8765/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        voice_id: message.voiceId,
        text: message.text || '',
        rate: message.rate || 1.0,
        pitch: message.pitch || 1.0,
      }),
    });
    if (!res.ok) {
      let detail = `Voice helper returned ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson && errJson.detail) detail = String(errJson.detail);
      } catch {
        // ignore non-JSON error body
      }
      return { ok: false, error: detail };
    }
    const contentType = res.headers.get('content-type') || 'audio/mpeg';
    const buf = await res.arrayBuffer();
    return {
      ok: true,
      dataUrl: `data:${contentType};base64,${arrayBufferToBase64(buf)}`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        'Cannot reach voice server (127.0.0.1:8765). Start start_voices.bat to use neural voices.',
    };
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'wr-neural-tts') return;
  port.onMessage.addListener(async (message) => {
    if (!message || message.type !== 'WR_SPEAK_NEURAL') return;
    const response = await handleSpeakNeural(message);
    try {
      port.postMessage(response);
    } catch {
      // tab or port already closed
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === 'WR_BADGE_UPDATE') {
    (async () => {
      const tabId = sender.tab?.id;
      if (typeof tabId !== 'number') {
        sendResponse({ ok: false });
        return;
      }

      const status = message.status || 'idle';
      try {
        if (status === 'playing') {
          await chrome.action.setBadgeText({ tabId, text: '▶' });
          await chrome.action.setBadgeBackgroundColor({ tabId, color: '#059669' });
        } else if (status === 'paused') {
          await chrome.action.setBadgeText({ tabId, text: 'II' });
          await chrome.action.setBadgeBackgroundColor({ tabId, color: '#3f3f46' });
        } else {
          await chrome.action.setBadgeText({ tabId, text: '' });
        }
        sendResponse({ ok: true });
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  if (message.type === 'WR_SPEAK_NEURAL') {
    handleSpeakNeural(message).then(sendResponse);
    return true;
  }

  return false;
});
