// Service Worker MV3 - atalhos, auto-proteção (calls/transmissão), badge e print protegido
const CONTEXT_MENU_ID = "desfoque-blur-selection";

const CALL_URL_PATTERNS = [
  /^https:\/\/meet\.google\.com\/[a-z0-9-]+/i,
  /^https:\/\/teams\.microsoft\.com\//i,
  /^https:\/\/([a-z0-9-]+\.)?zoom\.us\/(wc|j)\//i
];

const AUDIBLE_CALL_PATTERNS = [
  /^https:\/\/discord\.com\/channels\//i,
  /^https:\/\/web\.whatsapp\.com\//i
];

const sharingTabs = new Set();
let lastAutoActive = false;

function isCallTab(tab) {
  if (!tab || !tab.url) return false;
  if (CALL_URL_PATTERNS.some((re) => re.test(tab.url))) {
    return true;
  }
  // Discord Web e WhatsApp Web só ativam auto-proteção quando a aba tem áudio ativo (em chamada)
  if (tab.audible === true && AUDIBLE_CALL_PATTERNS.some((re) => re.test(tab.url))) {
    return true;
  }
  return false;
}

function updateBadge(tabId, isActive, autoActive) {
  if (typeof tabId !== "number") return;
  const text = autoActive ? "CALL" : isActive ? "ON" : "";
  chrome.action.setBadgeBackgroundColor({ color: "#2563eb", tabId }, () => {
    void chrome.runtime.lastError;
  });
  chrome.action.setBadgeText({ text, tabId }, () => {
    void chrome.runtime.lastError;
  });
}

async function getAutoCallProtectEnabled() {
  const res = await chrome.storage.local.get({ autoCallProtect: true });
  return res.autoCallProtect !== false;
}

async function evaluateAutoProtection() {
  const enabled = await getAutoCallProtectEnabled();
  let nextActive = false;

  if (enabled) {
    if (sharingTabs.size > 0) {
      nextActive = true;
    } else {
      const tabs = await chrome.tabs.query({});
      nextActive = tabs.some(isCallTab);
    }
  }

  if (nextActive !== lastAutoActive) {
    lastAutoActive = nextActive;
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (typeof tab.id !== "number") continue;
      if (nextActive) {
        updateBadge(tab.id, true, true);
      } else {
        updateBadge(tab.id, false, false);
      }
      chrome.tabs.sendMessage(tab.id, { type: "SET_AUTO_ACTIVE", active: nextActive }, (res) => {
        if (!chrome.runtime.lastError && res) {
          updateBadge(tab.id, Boolean(res.isActive), Boolean(res.autoActive));
        }
      });
    }
  }
  return nextActive;
}

function sendToActiveTab(message) {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab || typeof tab.id !== "number") return;
    chrome.tabs.sendMessage(tab.id, message, (res) => {
      if (!chrome.runtime.lastError && res && typeof res.isActive === "boolean") {
        updateBadge(tab.id, res.isActive, Boolean(res.autoActive));
      }
    });
  });
}

async function takeProtectedScreenshot() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || typeof tab.id !== "number") return;

  await new Promise((resolve) => {
    chrome.tabs.sendMessage(tab.id, { type: "PREPARE_SCREENSHOT" }, () => {
      void chrome.runtime.lastError;
      resolve();
    });
  });

  let dataUrl = null;
  try {
    dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  } catch (_) {
    dataUrl = null;
  }

  chrome.tabs.sendMessage(tab.id, { type: "FINISH_SCREENSHOT", dataUrl }, () => {
    void chrome.runtime.lastError;
  });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: "Desfoque ao Cubo: Borrar/desborrar seleção",
      contexts: ["selection", "page"]
    });
  });
  void evaluateAutoProtection();
});

chrome.runtime.onStartup.addListener(() => {
  void evaluateAutoProtection();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) return;
  if (!tab || typeof tab.id !== "number") return;
  chrome.tabs.sendMessage(tab.id, { type: "BLUR_SELECTION" }, (res) => {
    if (!chrome.runtime.lastError && res && typeof res.isActive === "boolean") {
      updateBadge(tab.id, res.isActive, Boolean(res.autoActive));
    }
  });
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-blur") {
    sendToActiveTab({ type: "TOGGLE_BLUR" });
  } else if (command === "blur-selection") {
    sendToActiveTab({ type: "BLUR_SELECTION" });
  } else if (command === "protected-screenshot") {
    void takeProtectedScreenshot();
  }
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url || typeof changeInfo.audible === "boolean") {
    void evaluateAutoProtection();
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  sharingTabs.delete(tabId);
  void evaluateAutoProtection();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "SCREEN_SHARE_STATE") {
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (typeof tabId === "number") {
      if (message.active) {
        sharingTabs.add(tabId);
      } else {
        sharingTabs.delete(tabId);
      }
      void evaluateAutoProtection();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "BADGE_STATE") {
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (typeof tabId === "number") {
      updateBadge(tabId, Boolean(message.isActive), Boolean(message.autoActive));
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "UPDATE_AUTO_PROTECT") {
    void evaluateAutoProtection().then((active) => {
      sendResponse({ ok: true, autoActive: active });
    });
    return true;
  }

  if (message.type === "GET_AUTO_STATE") {
    void evaluateAutoProtection().then((active) => {
      sendResponse({ autoActive: active });
    });
    return true;
  }

  if (message.type === "PROTECTED_SCREENSHOT") {
    void takeProtectedScreenshot().then(() => sendResponse({ ok: true }));
    return true;
  }

  return false;
});
