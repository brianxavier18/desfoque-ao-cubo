// Wrapper de armazenamento local compatível com Opera e Chrome (usa apenas storage.local)
(function (global) {
  async function get(defaults = {}) {
    return new Promise((resolve, reject) => {
      try {
        chrome.storage.local.get(defaults, (items) => {
          if (chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(items);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async function set(values) {
    return new Promise((resolve, reject) => {
      try {
        chrome.storage.local.set(values, () => {
          if (chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve();
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async function remove(keys) {
    return new Promise((resolve, reject) => {
      try {
        chrome.storage.local.remove(keys, () => {
          if (chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve();
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  global.AoCuboStorage = { get, set, remove };
})(typeof window !== "undefined" ? window : globalThis);
