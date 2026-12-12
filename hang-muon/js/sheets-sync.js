(function () {
  const cfg = window.LOAN_CONFIG;
  let remoteHasGeminiKey = false;

  function getAppsScriptUrl() {
    const saved = (localStorage.getItem(cfg.STORAGE_KEYS.APPS_SCRIPT_URL) || "").trim();
    if (saved && Array.isArray(cfg.LEGACY_APPS_SCRIPT_URLS) && cfg.LEGACY_APPS_SCRIPT_URLS.includes(saved)) {
      try {
        localStorage.removeItem(cfg.STORAGE_KEYS.APPS_SCRIPT_URL);
      } catch {
        // ignore
      }
      return (cfg.DEFAULT_APPS_SCRIPT_URL || "").trim();
    }
    return (saved || cfg.DEFAULT_APPS_SCRIPT_URL || "").trim();
  }

  function setAppsScriptUrl(url) {
    localStorage.setItem(cfg.STORAGE_KEYS.APPS_SCRIPT_URL, String(url || "").trim());
  }

  function getSpreadsheetUrl() {
    return (localStorage.getItem(cfg.STORAGE_KEYS.SPREADSHEET_URL) || cfg.SPREADSHEET_URL || "").trim();
  }

  function setSpreadsheetUrl(url) {
    if (url) {
      localStorage.setItem(cfg.STORAGE_KEYS.SPREADSHEET_URL, String(url).trim());
    }
  }

  function getLocalGeminiKey() {
    return (localStorage.getItem(cfg.STORAGE_KEYS.GEMINI_KEY_LOCAL) || "").trim();
  }

  function setLocalGeminiKey(key) {
    const clean = String(key || "").trim();
    if (clean) localStorage.setItem(cfg.STORAGE_KEYS.GEMINI_KEY_LOCAL, clean);
    else localStorage.removeItem(cfg.STORAGE_KEYS.GEMINI_KEY_LOCAL);
  }

  function hasServerGeminiKey() {
    return remoteHasGeminiKey;
  }

  function openDb() {
    return new Promise((resolve) => {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      const req = indexedDB.open(cfg.IDB.NAME, cfg.IDB.VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(cfg.IDB.STORE)) {
          db.createObjectStore(cfg.IDB.STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }

  async function readLocalState() {
    try {
      const db = await openDb();
      if (db) {
        const val = await new Promise((resolve) => {
          const tx = db.transaction(cfg.IDB.STORE, "readonly");
          const req = tx.objectStore(cfg.IDB.STORE).get(cfg.IDB.KEY);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        });
        if (val) return val;
      }
    } catch {
      // ignore
    }
    try {
      const raw = localStorage.getItem(cfg.STORAGE_KEYS.LOANS_LOCAL_CACHE);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async function writeLocalState(stateObj) {
    try {
      const db = await openDb();
      if (db) {
        await new Promise((resolve) => {
          const tx = db.transaction(cfg.IDB.STORE, "readwrite");
          tx.objectStore(cfg.IDB.STORE).put(stateObj, cfg.IDB.KEY);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        });
      }
    } catch {
      // ignore
    }
    try {
      const light = Object.assign({}, stateObj, {
        loans: (stateObj.loans || []).map((l) => {
          const copy = Object.assign({}, l);
          delete copy.photoThumb;
          return copy;
        })
      });
      localStorage.setItem(cfg.STORAGE_KEYS.LOANS_LOCAL_CACHE, JSON.stringify(light));
    } catch {
      // ignore
    }
  }

  async function fetchGet(url, params) {
    const target = new URL(url);
    Object.entries(params || {}).forEach(([k, v]) => target.searchParams.set(k, v));
    const res = await fetch(target.toString(), { method: "GET", redirect: "follow" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Apps Script trả về lỗi");
    if (data.spreadsheetUrl) setSpreadsheetUrl(data.spreadsheetUrl);
    if (typeof data.hasGeminiKey === "boolean") remoteHasGeminiKey = data.hasGeminiKey;
    return data;
  }

  async function fetchPost(url, payload) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow"
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Apps Script trả về lỗi");
    return data;
  }

  async function pingConnection(customUrl) {
    const url = (customUrl || getAppsScriptUrl()).trim();
    if (!url) throw new Error("Chưa cấu hình URL Google Apps Script");
    return await fetchGet(url, { action: "loanPing" });
  }

  async function pullLoans() {
    const url = getAppsScriptUrl();
    const cached = await readLocalState();
    if (!url) {
      return { source: cached ? "cache" : "empty", loans: (cached && cached.loans) || [] };
    }
    try {
      const res = await fetchGet(url, { action: "loanList" });
      const loans = Array.isArray(res.loans) ? res.loans : [];
      await writeLocalState({ loans, updatedAt: new Date().toISOString() });
      return { source: "remote", loans, spreadsheetName: res.spreadsheetName };
    } catch (err) {
      return {
        source: cached ? "cache-error" : "error",
        loans: (cached && cached.loans) || [],
        error: err && err.message ? err.message : String(err)
      };
    }
  }

  async function saveLoanRemote(loan, allLoansAfter) {
    await writeLocalState({ loans: allLoansAfter, updatedAt: new Date().toISOString() });
    const url = getAppsScriptUrl();
    if (!url) return { syncedRemote: false, loan };
    const res = await fetchPost(url, { action: "saveLoan", loan });
    return { syncedRemote: true, loan: res.loan || loan };
  }

  async function deleteLoanRemote(id, allLoansAfter) {
    await writeLocalState({ loans: allLoansAfter, updatedAt: new Date().toISOString() });
    const url = getAppsScriptUrl();
    if (!url) return { syncedRemote: false };
    const res = await fetchPost(url, { action: "deleteLoan", id });
    return { syncedRemote: true, deleted: Boolean(res.deleted) };
  }

  async function saveGeminiKeyRemote(apiKey) {
    const url = getAppsScriptUrl();
    if (!url) throw new Error("Chưa có URL Google Apps Script");
    const res = await fetchPost(url, { action: "saveGeminiKey", apiKey });
    remoteHasGeminiKey = Boolean(res.hasGeminiKey);
    return res;
  }

  async function parseLoanImageRemote(imageBase64, mimeType) {
    const url = getAppsScriptUrl();
    if (!url) throw new Error("Chưa có URL Google Apps Script");
    const res = await fetchPost(url, {
      action: "parseLoanImage",
      imageBase64,
      mimeType: mimeType || "image/jpeg"
    });
    return res.parsed;
  }

  window.SheetsSync = {
    getAppsScriptUrl,
    setAppsScriptUrl,
    getSpreadsheetUrl,
    setSpreadsheetUrl,
    getLocalGeminiKey,
    setLocalGeminiKey,
    hasServerGeminiKey,
    readLocalState,
    writeLocalState,
    pingConnection,
    pullLoans,
    saveLoanRemote,
    deleteLoanRemote,
    saveGeminiKeyRemote,
    parseLoanImageRemote
  };
})();
