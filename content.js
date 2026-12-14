// Desfoque ao Cubo v1.3.0 - Overlay Shadow DOM, tokens, termos personalizados, clipboard print e badge
(function () {
  const DEFAULT_PROFILE = {
    enabledTypes: {
      cpf: true,
      cnpj: true,
      brl: true,
      email: true,
      phone: true,
      pix: true,
      secrets: true
    },
    blurPx: 8,
    revealMode: "click"
  };

  const DEFAULT_STORAGE = {
    ...DEFAULT_PROFILE,
    alwaysOnSites: [],
    siteOverrides: {},
    autoCallProtect: true,
    protectPrintScreen: true,
    customTerms: []
  };

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "SVG"]);
  const VIEWPORT_MARGIN = 100;

  let storedState = structuredClone(DEFAULT_STORAGE);
  let effectiveSettings = structuredClone(DEFAULT_PROFILE);
  let manualActive = false;
  let autoActive = false;
  let isActive = false;
  let screenshotPrevState = null;

  let hostEl = null;
  let layerEl = null;
  let styleEl = null;
  let observer = null;
  let rafId = null;
  let lastCount = 0;
  let lastContextElement = null;
  let lastPrintScreenAt = 0;

  const revealedKeys = new Set();
  const manualElements = new Set();

  function getDetectors() {
    return window.DesfoqueDetectors;
  }

  function resolveEffectiveSettings(state) {
    const host = window.location.hostname;
    const override = host && state.siteOverrides ? state.siteOverrides[host] : null;
    const source = override || state;
    return {
      enabledTypes: {
        ...DEFAULT_PROFILE.enabledTypes,
        ...(source.enabledTypes || {})
      },
      blurPx: Number(source.blurPx) || DEFAULT_PROFILE.blurPx,
      revealMode: source.revealMode === "hover" ? "hover" : "click"
    };
  }

  function notifyBadgeState() {
    try {
      chrome.runtime.sendMessage({ type: "BADGE_STATE", isActive, autoActive });
    } catch (_) {
      // Ignora contexto invalidado
    }
  }

  function ensureOverlay() {
    if (layerEl && hostEl && hostEl.isConnected) return layerEl;
    if (!document.body) return null;

    hostEl = document.createElement("div");
    hostEl.id = "desfoque-ao-cubo-host";
    const shadow = hostEl.attachShadow({ mode: "open" });

    styleEl = document.createElement("style");
    layerEl = document.createElement("div");
    updateOverlayStyle();

    shadow.appendChild(styleEl);
    shadow.appendChild(layerEl);
    document.body.appendChild(hostEl);
    return layerEl;
  }

  function updateOverlayStyle() {
    if (!styleEl) return;
    const blur = Number(effectiveSettings.blurPx) || 8;
    const isHoverMode = effectiveSettings.revealMode === "hover";

    if (layerEl) {
      layerEl.className = isHoverMode ? "overlay-root mode-hover" : "overlay-root";
    }

    styleEl.textContent = `
      .overlay-root {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 2147483646;
      }
      .blur-box {
        position: fixed;
        pointer-events: auto;
        cursor: pointer;
        border-radius: 4px;
        background: rgba(24, 24, 27, 0.22);
        backdrop-filter: blur(${blur}px);
        -webkit-backdrop-filter: blur(${blur}px);
        border: 1px solid rgba(37, 99, 235, 0.35);
        transition: backdrop-filter 0.15s ease, background 0.15s ease, border-color 0.15s ease;
      }
      .blur-box:hover {
        border-color: rgba(37, 99, 235, 0.85);
      }
      .overlay-root.mode-hover .blur-box:hover {
        background: transparent;
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
        border: 1px dashed rgba(37, 99, 235, 0.45);
      }
      .blur-box.revealed {
        background: transparent;
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
        border: 1px dashed rgba(37, 99, 235, 0.45);
      }
      .blur-box.manual {
        border-color: rgba(96, 165, 250, 0.55);
      }
    `;
  }

  function removeOverlay() {
    if (layerEl) {
      layerEl.textContent = "";
    }
    lastCount = 0;
  }

  function intersectsViewport(rect) {
    if (rect.width <= 0 || rect.height <= 0) return false;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return (
      rect.bottom >= -VIEWPORT_MARGIN &&
      rect.top <= vh + VIEWPORT_MARGIN &&
      rect.right >= -VIEWPORT_MARGIN &&
      rect.left <= vw + VIEWPORT_MARGIN
    );
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.id === "desfoque-ao-cubo-host" || el.id === "ao-cubo-toast-host") return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    return true;
  }

  function mergeLineRects(rects) {
    const raw = [];
    for (const r of rects) {
      if (intersectsViewport(r)) {
        raw.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    }
    if (raw.length <= 1) {
      return raw.map((r) => ({
        left: r.left,
        top: r.top,
        width: r.right - r.left,
        height: r.bottom - r.top
      }));
    }

    raw.sort((a, b) => a.top - b.top || a.left - b.left);
    const merged = [raw[0]];

    for (let i = 1; i < raw.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = raw[i];
      const sameLine = Math.abs(prev.top - curr.top) < 4 && Math.abs(prev.bottom - curr.bottom) < 6;
      const closeHorizontally = curr.left - prev.right < 6;

      if (sameLine && closeHorizontally) {
        prev.left = Math.min(prev.left, curr.left);
        prev.top = Math.min(prev.top, curr.top);
        prev.right = Math.max(prev.right, curr.right);
        prev.bottom = Math.max(prev.bottom, curr.bottom);
      } else {
        merged.push(curr);
      }
    }

    return merged.map((r) => ({
      left: r.left,
      top: r.top,
      width: r.right - r.left,
      height: r.bottom - r.top
    }));
  }

  function getPrecedingContext(textNode) {
    const prevSib = textNode.previousSibling ? textNode.previousSibling.textContent || "" : "";
    const prevEl =
      textNode.parentElement && textNode.parentElement.previousElementSibling
        ? textNode.parentElement.previousElementSibling.textContent || ""
        : "";
    return `${prevEl} ${prevSib}`.trim();
  }

  function collectBlurTargets() {
    const detectors = getDetectors();
    if (!detectors || !document.body) return [];

    const targets = [];
    const customTerms = Array.isArray(storedState.customTerms) ? storedState.customTerms : [];

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.nodeValue.trim().length < 2) {
          return NodeFilter.FILTER_REJECT;
        }
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest("#desfoque-ao-cubo-host, #ao-cubo-toast-host, code, pre")) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!isElementVisible(parent)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let textNode;
    while ((textNode = walker.nextNode())) {
      const contextPrefix = getPrecedingContext(textNode);
      const matches = detectors.findSensitiveMatches(
        textNode.nodeValue,
        effectiveSettings.enabledTypes,
        { contextPrefix, customTerms }
      );
      if (matches.length === 0) continue;

      for (const m of matches) {
        const range = document.createRange();
        range.setStart(textNode, m.start);
        range.setEnd(textNode, m.end);
        const boxes = mergeLineRects(range.getClientRects());
        for (const rect of boxes) {
          targets.push({
            key: `${m.type}:${m.value}`,
            type: m.type,
            manual: false,
            rect
          });
        }
      }
    }

    const inputs = document.querySelectorAll(
      'input:not([type="password"]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea'
    );
    for (const input of inputs) {
      if (!input.value || input.value.trim().length < 2) continue;
      if (!isElementVisible(input)) continue;

      const matches = detectors.findSensitiveMatches(
        input.value,
        effectiveSettings.enabledTypes,
        { customTerms }
      );
      if (matches.length === 0) continue;

      const rect = input.getBoundingClientRect();
      if (intersectsViewport(rect)) {
        const first = matches[0];
        targets.push({
          key: `${first.type}:${input.value}`,
          type: first.type,
          manual: false,
          rect
        });
      }
    }

    for (const el of Array.from(manualElements)) {
      if (!el.isConnected) {
        manualElements.delete(el);
        continue;
      }
      if (!isElementVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (intersectsViewport(rect)) {
        targets.push({
          key: null,
          element: el,
          type: "manual",
          manual: true,
          rect
        });
      }
    }

    return targets;
  }

  function blockUnderlyingEvent(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  function renderOverlay() {
    rafId = null;
    if (!isActive) {
      removeOverlay();
      return;
    }

    const layer = ensureOverlay();
    if (!layer) return;

    updateOverlayStyle();
    const targets = collectBlurTargets();
    lastCount = targets.length;
    layer.textContent = "";

    const fragment = document.createDocumentFragment();
    for (const item of targets) {
      const box = document.createElement("div");
      const isRevealed = item.key ? revealedKeys.has(item.key) : false;

      if (item.manual) {
        box.className = "blur-box manual";
        box.title = "Desfoque manual · Clique para remover";
      } else {
        box.className = isRevealed ? "blur-box revealed" : "blur-box";
        if (effectiveSettings.revealMode === "hover") {
          box.title = `Passe o mouse para espiar (${item.type.toUpperCase()})`;
        } else {
          box.title = isRevealed
            ? `Clique para borrar novamente (${item.type.toUpperCase()})`
            : `Clique para revelar (${item.type.toUpperCase()})`;
        }
      }

      box.style.left = `${Math.max(0, item.rect.left - 2)}px`;
      box.style.top = `${Math.max(0, item.rect.top - 1)}px`;
      box.style.width = `${item.rect.width + 4}px`;
      box.style.height = `${item.rect.height + 2}px`;

      box.addEventListener("pointerdown", blockUnderlyingEvent);
      box.addEventListener("mousedown", blockUnderlyingEvent);
      box.addEventListener("click", (e) => {
        blockUnderlyingEvent(e);
        if (item.manual && item.element) {
          manualElements.delete(item.element);
          scheduleRender();
          return;
        }
        if (item.key && effectiveSettings.revealMode === "click") {
          if (revealedKeys.has(item.key)) {
            revealedKeys.delete(item.key);
          } else {
            revealedKeys.add(item.key);
          }
          scheduleRender();
        }
      });

      fragment.appendChild(box);
    }
    layer.appendChild(fragment);
  }

  function scheduleRender() {
    if (!isActive || rafId !== null) return;
    rafId = requestAnimationFrame(renderOverlay);
  }

  function startObservers() {
    if (observer || !document.body) return;
    observer = new MutationObserver(() => scheduleRender());
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
    window.addEventListener("scroll", scheduleRender, true);
    window.addEventListener("resize", scheduleRender, { passive: true });
  }

  function stopObservers() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    window.removeEventListener("scroll", scheduleRender, true);
    window.removeEventListener("resize", scheduleRender);
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function syncActiveState(showFeedback = true, customReason = null) {
    const nextActive = manualActive || autoActive;
    const changed = nextActive !== isActive;
    isActive = nextActive;

    if (document.documentElement) {
      if (isActive) {
        document.documentElement.dataset.aoCuboBlurActive = "1";
      } else {
        delete document.documentElement.dataset.aoCuboBlurActive;
      }
    }

    if (isActive) {
      startObservers();
      renderOverlay();
      if (showFeedback && changed && window.AoCuboToast) {
        const label = lastCount === 1 ? "1 item borrado" : `${lastCount} itens borrados`;
        const prefix = customReason || "Desfoque ao Cubo ativo";
        window.AoCuboToast.show(`${prefix} (${label})`);
      }
    } else {
      stopObservers();
      removeOverlay();
      if (showFeedback && changed && window.AoCuboToast) {
        window.AoCuboToast.show(customReason || "Desfoque ao Cubo desativado");
      }
    }

    if (changed) {
      notifyBadgeState();
    }
  }

  function resolveSelectionTargetElement() {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.anchorNode) {
      const node = sel.anchorNode;
      const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      if (el && el.id !== "desfoque-ao-cubo-host" && el !== document.body && el !== document.documentElement) {
        return el;
      }
    }
    if (
      lastContextElement &&
      lastContextElement.isConnected &&
      lastContextElement !== document.body &&
      lastContextElement !== document.documentElement
    ) {
      return lastContextElement;
    }
    return null;
  }

  function toggleManualSelectionBlur() {
    const target = resolveSelectionTargetElement();
    if (!target) {
      if (window.AoCuboToast) {
        window.AoCuboToast.show("Selecione um texto ou clique com o botão direito sobre um elemento");
      }
      return { ok: false, count: lastCount, manualCount: manualElements.size };
    }

    let added = false;
    if (manualElements.has(target)) {
      manualElements.delete(target);
    } else {
      manualElements.add(target);
      added = true;
    }

    if (!isActive && added) {
      manualActive = true;
      syncActiveState(false);
    } else if (isActive) {
      renderOverlay();
    }

    if (window.AoCuboToast) {
      window.AoCuboToast.show(
        added ? "Elemento borrado manualmente" : "Desfoque manual removido"
      );
    }
    return {
      ok: true,
      added,
      isActive,
      autoActive,
      count: lastCount,
      manualCount: manualElements.size
    };
  }

  function downloadDataUrl(dataUrl) {
    if (!dataUrl || !document.body) return;
    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
      "-",
      String(now.getHours()).padStart(2, "0"),
      String(now.getMinutes()).padStart(2, "0"),
      String(now.getSeconds()).padStart(2, "0")
    ].join("");

    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `desfoque-ao-cubo-${stamp}.png`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function saveScreenshotToClipboardOrDownload(dataUrl) {
    if (!dataUrl) {
      if (window.AoCuboToast) {
        window.AoCuboToast.show("Não foi possível capturar a aba");
      }
      return;
    }

    try {
      if (navigator.clipboard && typeof ClipboardItem === "function") {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        if (window.AoCuboToast) {
          window.AoCuboToast.show("Print protegido copiado (Ctrl+V)!");
        }
        return;
      }
    } catch (_) {
      // Fallback para download direto se o navegador bloquear clipboard sem foco
    }

    downloadDataUrl(dataUrl);
    if (window.AoCuboToast) {
      window.AoCuboToast.show("Print protegido salvo!");
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.source !== "desfoque-ao-cubo" || event.data.type !== "SCREEN_SHARE_STATE") return;

    try {
      chrome.runtime.sendMessage({
        type: "SCREEN_SHARE_STATE",
        active: Boolean(event.data.active)
      });
    } catch (_) {
      // Ignora
    }
  });

  window.addEventListener(
    "keyup",
    (event) => {
      if (event.key !== "PrintScreen") return;
      if (storedState.protectPrintScreen === false) return;

      const now = Date.now();
      if (now - lastPrintScreenAt < 600) return;
      lastPrintScreenAt = now;

      try {
        chrome.runtime.sendMessage({ type: "PROTECTED_SCREENSHOT" });
      } catch (_) {
        // Ignora se contexto invalidado
      }
    },
    true
  );

  document.addEventListener(
    "contextmenu",
    (e) => {
      if (e.target && e.target.nodeType === Node.ELEMENT_NODE) {
        if (!e.target.closest("#desfoque-ao-cubo-host")) {
          lastContextElement = e.target;
        }
      }
    },
    true
  );

  async function init() {
    try {
      if (window.AoCuboStorage) {
        const stored = await window.AoCuboStorage.get(DEFAULT_STORAGE);
        storedState = { ...DEFAULT_STORAGE, ...stored };
        effectiveSettings = resolveEffectiveSettings(storedState);
      }
    } catch (_) {
      storedState = structuredClone(DEFAULT_STORAGE);
      effectiveSettings = structuredClone(DEFAULT_PROFILE);
    }

    const host = window.location.hostname;
    if (host && Array.isArray(storedState.alwaysOnSites) && storedState.alwaysOnSites.includes(host)) {
      manualActive = true;
    }

    try {
      chrome.runtime.sendMessage({ type: "GET_AUTO_STATE" }, (res) => {
        if (!chrome.runtime.lastError && res && res.autoActive) {
          autoActive = true;
          syncActiveState(false);
        }
      });
    } catch (_) {
      // Ignora
    }

    if (manualActive) {
      syncActiveState(false);
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    if (message.type === "TOGGLE_BLUR") {
      if (isActive) {
        manualActive = false;
        autoActive = false;
      } else {
        manualActive = true;
      }
      syncActiveState(true);
      sendResponse({ isActive, autoActive, count: lastCount, manualCount: manualElements.size });
      return false;
    }

    if (message.type === "SET_ACTIVE") {
      manualActive = Boolean(message.active);
      if (!manualActive) autoActive = false;
      syncActiveState(message.showFeedback !== false);
      sendResponse({ isActive, autoActive, count: lastCount, manualCount: manualElements.size });
      return false;
    }

    if (message.type === "SET_AUTO_ACTIVE") {
      autoActive = Boolean(message.active);
      syncActiveState(
        true,
        autoActive
          ? "Auto-proteção ativada (call/transmissão)"
          : "Auto-proteção encerrada"
      );
      sendResponse({ isActive, autoActive, count: lastCount, manualCount: manualElements.size });
      return false;
    }

    if (message.type === "PREPARE_SCREENSHOT") {
      screenshotPrevState = { manual: manualActive, auto: autoActive };
      if (window.AoCuboToast) {
        window.AoCuboToast.hide();
      }
      if (!isActive) {
        manualActive = true;
        syncActiveState(false);
      } else {
        renderOverlay();
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          sendResponse({ ok: true });
        });
      });
      return true;
    }

    if (message.type === "FINISH_SCREENSHOT") {
      if (screenshotPrevState) {
        manualActive = screenshotPrevState.manual;
        autoActive = screenshotPrevState.auto;
        screenshotPrevState = null;
        syncActiveState(false);
      }
      void saveScreenshotToClipboardOrDownload(message.dataUrl);
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === "BLUR_SELECTION") {
      const result = toggleManualSelectionBlur();
      sendResponse(result);
      return false;
    }

    if (message.type === "CLEAR_MANUAL") {
      manualElements.clear();
      if (isActive) {
        renderOverlay();
      }
      if (window.AoCuboToast) {
        window.AoCuboToast.show("Desfoques manuais removidos");
      }
      sendResponse({ isActive, autoActive, count: lastCount, manualCount: 0 });
      return false;
    }

    if (message.type === "GET_STATUS") {
      sendResponse({
        isActive,
        autoActive,
        count: lastCount,
        manualCount: manualElements.size,
        hostname: window.location.hostname,
        settings: effectiveSettings
      });
      return false;
    }

    if (message.type === "UPDATE_SETTINGS") {
      effectiveSettings = {
        enabledTypes: {
          ...DEFAULT_PROFILE.enabledTypes,
          ...(message.settings?.enabledTypes || {})
        },
        blurPx: Number(message.settings?.blurPx) || DEFAULT_PROFILE.blurPx,
        revealMode: message.settings?.revealMode === "hover" ? "hover" : "click"
      };
      if (Array.isArray(message.customTerms)) {
        storedState.customTerms = message.customTerms;
      }
      if (typeof message.protectPrintScreen === "boolean") {
        storedState.protectPrintScreen = message.protectPrintScreen;
      }
      if (typeof message.active === "boolean") {
        manualActive = message.active;
        if (!manualActive) autoActive = false;
        syncActiveState(false);
      } else {
        updateOverlayStyle();
        if (isActive) {
          renderOverlay();
        }
      }
      sendResponse({ isActive, autoActive, count: lastCount, manualCount: manualElements.size });
      return false;
    }

    return false;
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
