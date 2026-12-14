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

  const statusText = document.getElementById("status-text");
  const screenshotBtn = document.getElementById("screenshot-btn");
  const toggleBtn = document.getElementById("toggle-btn");
  const clearManualBtn = document.getElementById("clear-manual-btn");
  const autoCallProtectCheckbox = document.getElementById("auto-call-protect");
  const protectPrintScreenCheckbox = document.getElementById("protect-print-screen");
  const presetRecordBtn = document.getElementById("preset-record");
  const presetDailyBtn = document.getElementById("preset-daily");
  const presetCleanBtn = document.getElementById("preset-clean");
  const modeClickBtn = document.getElementById("mode-click");
  const modeHoverBtn = document.getElementById("mode-hover");
  const customTermsInput = document.getElementById("custom-terms");
  const blurRange = document.getElementById("blur-range");
  const blurValue = document.getElementById("blur-value");
  const alwaysOnCheckbox = document.getElementById("always-on-site");
  const hostnameLabel = document.getElementById("hostname-label");
  const typeCheckboxes = Array.from(document.querySelectorAll("input[data-type]"));

  let currentTabId = null;
  let currentHostname = "";
  let storedState = structuredClone(DEFAULT_STORAGE);
  let activeProfile = structuredClone(DEFAULT_PROFILE);
  let isActive = false;
  let autoActive = false;
  let manualCount = 0;
  let unsupportedPage = false;

  function resolveProfile(state, host) {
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

  function parseCustomTerms(raw) {
    return String(raw || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
  }

  function renderUI(count = 0) {
    for (const cb of typeCheckboxes) {
      cb.checked = Boolean(activeProfile.enabledTypes[cb.dataset.type]);
    }

    blurRange.value = String(activeProfile.blurPx);
    blurValue.textContent = `${activeProfile.blurPx}px`;

    modeClickBtn.classList.toggle("active", activeProfile.revealMode !== "hover");
    modeHoverBtn.classList.toggle("active", activeProfile.revealMode === "hover");

    autoCallProtectCheckbox.checked = storedState.autoCallProtect !== false;
    protectPrintScreenCheckbox.checked = storedState.protectPrintScreen !== false;
    hostnameLabel.textContent = currentHostname || "este site";
    alwaysOnCheckbox.disabled = !currentHostname;
    alwaysOnCheckbox.checked = Boolean(
      currentHostname &&
        Array.isArray(storedState.alwaysOnSites) &&
        storedState.alwaysOnSites.includes(currentHostname)
    );

    screenshotBtn.disabled = unsupportedPage;
    toggleBtn.disabled = unsupportedPage;
    presetRecordBtn.disabled = unsupportedPage;
    presetDailyBtn.disabled = unsupportedPage;
    presetCleanBtn.disabled = unsupportedPage;

    if (!unsupportedPage && manualCount > 0) {
      clearManualBtn.classList.remove("hidden");
      clearManualBtn.textContent = `Limpar manuais (${manualCount})`;
    } else {
      clearManualBtn.classList.add("hidden");
    }

    if (unsupportedPage) {
      statusText.textContent = "Página protegida pelo navegador";
      statusText.classList.remove("active");
      toggleBtn.textContent = "Indisponível nesta aba";
      return;
    }

    toggleBtn.classList.toggle("is-active", isActive);
    toggleBtn.textContent = isActive
      ? "Desativar desfoque (Alt+Shift+B)"
      : "Ativar desfoque (Alt+Shift+B)";

    if (isActive) {
      const label = count === 1 ? "1 item borrado" : `${count} itens borrados`;
      const modeTag = autoActive ? "Auto (call)" : "Ativo";
      statusText.textContent = `${modeTag} · ${label}`;
      statusText.classList.add("active");
    } else {
      statusText.textContent = "Inativo nesta aba";
      statusText.classList.remove("active");
    }
  }

  function sendToTab(message) {
    return new Promise((resolve) => {
      if (typeof currentTabId !== "number") {
        resolve(null);
        return;
      }
      chrome.tabs.sendMessage(currentTabId, message, (response) => {
        if (chrome.runtime.lastError || !response) {
          resolve(null);
          return;
        }
        resolve(response);
      });
    });
  }

  async function saveAndSync(forceActive = undefined) {
    if (currentHostname) {
      storedState.siteOverrides = storedState.siteOverrides || {};
      storedState.siteOverrides[currentHostname] = structuredClone(activeProfile);
    } else {
      storedState.enabledTypes = structuredClone(activeProfile.enabledTypes);
      storedState.blurPx = activeProfile.blurPx;
      storedState.revealMode = activeProfile.revealMode;
    }

    await window.AoCuboStorage.set({
      enabledTypes: storedState.enabledTypes,
      blurPx: storedState.blurPx,
      revealMode: storedState.revealMode,
      alwaysOnSites: storedState.alwaysOnSites,
      siteOverrides: storedState.siteOverrides,
      autoCallProtect: storedState.autoCallProtect,
      protectPrintScreen: storedState.protectPrintScreen,
      customTerms: storedState.customTerms
    });

    const payload = {
      type: "UPDATE_SETTINGS",
      settings: activeProfile,
      customTerms: storedState.customTerms,
      protectPrintScreen: storedState.protectPrintScreen
    };
    if (typeof forceActive === "boolean") {
      payload.active = forceActive;
    }

    const res = await sendToTab(payload);
    if (res) {
      isActive = Boolean(res.isActive);
      autoActive = Boolean(res.autoActive);
      manualCount = Number(res.manualCount) || 0;
      renderUI(res.count || 0);
    } else {
      unsupportedPage = true;
      renderUI(0);
    }
  }

  screenshotBtn.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "PROTECTED_SCREENSHOT" });
    window.close();
  });

  toggleBtn.addEventListener("click", async () => {
    const res = await sendToTab({ type: "TOGGLE_BLUR" });
    if (res) {
      isActive = Boolean(res.isActive);
      autoActive = Boolean(res.autoActive);
      manualCount = Number(res.manualCount) || 0;
      renderUI(res.count || 0);
    }
  });

  clearManualBtn.addEventListener("click", async () => {
    const res = await sendToTab({ type: "CLEAR_MANUAL" });
    if (res) {
      isActive = Boolean(res.isActive);
      autoActive = Boolean(res.autoActive);
      manualCount = Number(res.manualCount) || 0;
      renderUI(res.count || 0);
    }
  });

  autoCallProtectCheckbox.addEventListener("change", async () => {
    storedState.autoCallProtect = autoCallProtectCheckbox.checked;
    await window.AoCuboStorage.set({ autoCallProtect: storedState.autoCallProtect });
    chrome.runtime.sendMessage({ type: "UPDATE_AUTO_PROTECT" }, async () => {
      void chrome.runtime.lastError;
      const res = await sendToTab({ type: "GET_STATUS" });
      if (res) {
        isActive = Boolean(res.isActive);
        autoActive = Boolean(res.autoActive);
        manualCount = Number(res.manualCount) || 0;
        renderUI(res.count || 0);
      }
    });
  });

  protectPrintScreenCheckbox.addEventListener("change", () => {
    storedState.protectPrintScreen = protectPrintScreenCheckbox.checked;
    void saveAndSync();
  });

  presetRecordBtn.addEventListener("click", () => {
    activeProfile = {
      enabledTypes: {
        cpf: true,
        cnpj: true,
        brl: true,
        email: true,
        phone: true,
        pix: true,
        secrets: true
      },
      blurPx: 12,
      revealMode: "click"
    };
    void saveAndSync(true);
  });

  presetDailyBtn.addEventListener("click", () => {
    activeProfile = {
      enabledTypes: {
        cpf: true,
        cnpj: true,
        brl: true,
        email: true,
        phone: true,
        pix: true,
        secrets: true
      },
      blurPx: 6,
      revealMode: "hover"
    };
    void saveAndSync(true);
  });

  presetCleanBtn.addEventListener("click", async () => {
    const res = await sendToTab({ type: "SET_ACTIVE", active: false, showFeedback: true });
    if (res) {
      isActive = Boolean(res.isActive);
      autoActive = Boolean(res.autoActive);
      manualCount = Number(res.manualCount) || 0;
      renderUI(res.count || 0);
    }
  });

  modeClickBtn.addEventListener("click", () => {
    if (activeProfile.revealMode === "click") return;
    activeProfile.revealMode = "click";
    void saveAndSync();
  });

  modeHoverBtn.addEventListener("click", () => {
    if (activeProfile.revealMode === "hover") return;
    activeProfile.revealMode = "hover";
    void saveAndSync();
  });

  for (const cb of typeCheckboxes) {
    cb.addEventListener("change", () => {
      activeProfile.enabledTypes[cb.dataset.type] = cb.checked;
      void saveAndSync();
    });
  }

  let customTermsTimer = null;
  customTermsInput.addEventListener("input", () => {
    clearTimeout(customTermsTimer);
    customTermsTimer = setTimeout(() => {
      storedState.customTerms = parseCustomTerms(customTermsInput.value);
      void saveAndSync();
    }, 250);
  });

  customTermsInput.addEventListener("change", () => {
    clearTimeout(customTermsTimer);
    storedState.customTerms = parseCustomTerms(customTermsInput.value);
    void saveAndSync();
  });

  blurRange.addEventListener("input", () => {
    activeProfile.blurPx = Number(blurRange.value) || 8;
    blurValue.textContent = `${activeProfile.blurPx}px`;
    if (!unsupportedPage) {
      void sendToTab({
        type: "UPDATE_SETTINGS",
        settings: activeProfile,
        customTerms: storedState.customTerms
      });
    }
  });

  blurRange.addEventListener("change", () => {
    activeProfile.blurPx = Number(blurRange.value) || 8;
    void saveAndSync();
  });

  alwaysOnCheckbox.addEventListener("change", () => {
    if (!currentHostname) return;
    const list = new Set(storedState.alwaysOnSites || []);
    if (alwaysOnCheckbox.checked) {
      list.add(currentHostname);
    } else {
      list.delete(currentHostname);
    }
    storedState.alwaysOnSites = Array.from(list);
    void saveAndSync();
  });

  async function init() {
    const stored = await window.AoCuboStorage.get(DEFAULT_STORAGE);
    storedState = { ...DEFAULT_STORAGE, ...stored };
    customTermsInput.value = Array.isArray(storedState.customTerms)
      ? storedState.customTerms.join(", ")
      : "";

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || typeof tab.id !== "number") {
      unsupportedPage = true;
      activeProfile = resolveProfile(storedState, "");
      renderUI(0);
      return;
    }

    currentTabId = tab.id;
    try {
      const url = new URL(tab.url || "");
      if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "file:") {
        currentHostname = url.hostname || url.protocol;
      }
    } catch (_) {
      currentHostname = "";
    }

    activeProfile = resolveProfile(storedState, currentHostname);

    const res = await sendToTab({ type: "GET_STATUS" });
    if (!res) {
      unsupportedPage = true;
      renderUI(0);
      return;
    }

    unsupportedPage = false;
    isActive = Boolean(res.isActive);
    autoActive = Boolean(res.autoActive);
    manualCount = Number(res.manualCount) || 0;
    if (res.hostname) {
      currentHostname = res.hostname;
      activeProfile = resolveProfile(storedState, currentHostname);
    }
    renderUI(res.count || 0);
  }

  void init();
})();
