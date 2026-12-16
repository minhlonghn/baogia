(function () {
  const cfg = window.LOAN_CONFIG;
  let remoteHasGeminiKey = false;

  // Pure-JS SHA-256 (hoạt động trên https://, http:// và file://)
  function sha256Hex(input) {
    const utf8 = unescape(encodeURIComponent(String(input || "")));
    const words = [];
    for (let i = 0; i < utf8.length; i++) {
      words[i >> 2] |= (utf8.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
    }
    const bitLen = utf8.length * 8;
    words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
    words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;

    const H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const w = new Array(64);
    const rr = (v, n) => (v >>> n) | (v << (32 - n));

    for (let i = 0; i < words.length; i += 16) {
      let [a, b, c, d, e, f, g, h] = H;
      for (let j = 0; j < 64; j++) {
        if (j < 16) {
          w[j] = words[i + j] || 0;
        } else {
          const s0 = rr(w[j - 15], 7) ^ rr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
          const s1 = rr(w[j - 2], 17) ^ rr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
          w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
        }
        const S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[j] + w[j]) | 0;
        const S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }

  function getAdminSession() {
    try {
      const raw = localStorage.getItem(cfg.STORAGE_KEYS.ADMIN_SESSION_KEY);
      if (raw) return JSON.parse(raw);
      const legacy = sessionStorage.getItem(cfg.STORAGE_KEYS.ADMIN_SESSION_KEY);
      if (legacy) {
        localStorage.setItem(cfg.STORAGE_KEYS.ADMIN_SESSION_KEY, legacy);
        return JSON.parse(legacy);
      }
      return null;
    } catch {
      return null;
    }
  }

  function setAdminSession(obj) {
    try {
      if (obj) {
        const serialized = JSON.stringify(obj);
        localStorage.setItem(cfg.STORAGE_KEYS.ADMIN_SESSION_KEY, serialized);
        sessionStorage.setItem(cfg.STORAGE_KEYS.ADMIN_SESSION_KEY, serialized);
      } else {
        localStorage.removeItem(cfg.STORAGE_KEYS.ADMIN_SESSION_KEY);
        sessionStorage.removeItem(cfg.STORAGE_KEYS.ADMIN_SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }

  function isAdminLoggedIn() {
    const sess = getAdminSession();
    return Boolean(sess && (sess.verified || sess.password));
  }

  function getAdminSessionPassword() {
    const sess = getAdminSession();
    return sess && sess.password ? String(sess.password) : "";
  }

  function adminLogout() {
    setAdminSession(null);
  }

  function assertAdminAuthorized() {
    if (!isAdminLoggedIn()) {
      const err = new Error("Chỉ Admin mới có quyền truy cập mục Hàng mượn");
      err.unauthorized = true;
      throw err;
    }
  }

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
          delete copy.returnPhotoThumb;
          delete copy.returnPhotos;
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
    if (!data.ok) {
      const err = new Error(data.error || "Apps Script trả về lỗi");
      err.unauthorized = Boolean(data.unauthorized);
      throw err;
    }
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
    if (!data.ok) {
      const err = new Error(data.error || "Apps Script trả về lỗi");
      err.unauthorized = Boolean(data.unauthorized);
      throw err;
    }
    if (data.spreadsheetUrl) setSpreadsheetUrl(data.spreadsheetUrl);
    if (typeof data.hasGeminiKey === "boolean") remoteHasGeminiKey = data.hasGeminiKey;
    return data;
  }

  async function adminLogin(password) {
    const pwd = String(password || "");
    if (!pwd) throw new Error("Vui lòng nhập mật khẩu Admin");

    const pwdHash = sha256Hex(pwd);
    const url = getAppsScriptUrl();
    if (url) {
      try {
        await fetchPost(url, { action: "adminLogin", password: pwd });
        setAdminSession({ mode: "remote", password: pwd, verified: true });
        try {
          localStorage.setItem(cfg.STORAGE_KEYS.ADMIN_HASH_LOCAL, pwdHash);
        } catch {
          // ignore
        }
        return { ok: true, mode: "remote" };
      } catch (err) {
        const msg = String((err && err.message) || "");
        if ((err && err.unauthorized) || msg.toLowerCase().includes("không đúng")) {
          throw new Error("Mật khẩu Admin không đúng");
        }
        const expectedHash = localStorage.getItem(cfg.STORAGE_KEYS.ADMIN_HASH_LOCAL) || cfg.DEFAULT_ADMIN_HASH;
        if (pwdHash !== expectedHash) {
          throw new Error("Mật khẩu Admin không đúng");
        }
        setAdminSession({ mode: "local", password: pwd, verified: true });
        return { ok: true, mode: "local" };
      }
    }

    const expectedHash = localStorage.getItem(cfg.STORAGE_KEYS.ADMIN_HASH_LOCAL) || cfg.DEFAULT_ADMIN_HASH;
    if (pwdHash !== expectedHash) {
      throw new Error("Mật khẩu Admin không đúng");
    }
    setAdminSession({ mode: "local", verified: true });
    return { ok: true, mode: "local" };
  }

  async function verifyActiveAdminSession() {
    const sess = getAdminSession();
    if (!sess || !(sess.verified || sess.password)) return false;

    const url = getAppsScriptUrl();
    if (sess.password && url) {
      try {
        await fetchPost(url, { action: "adminLogin", password: sess.password });
        return true;
      } catch (err) {
        if (err && err.unauthorized) {
          adminLogout();
          return false;
        }
        const expectedHash = localStorage.getItem(cfg.STORAGE_KEYS.ADMIN_HASH_LOCAL) || cfg.DEFAULT_ADMIN_HASH;
        return sha256Hex(sess.password) === expectedHash;
      }
    }

    if (sess.mode === "local" && sess.verified) return true;
    return false;
  }

  async function pingConnection(customUrl) {
    const url = (customUrl || getAppsScriptUrl()).trim();
    if (!url) throw new Error("Chưa cấu hình URL Google Apps Script");
    return await fetchGet(url, { action: "loanPing" });
  }

  async function pullLoans() {
    assertAdminAuthorized();
    const url = getAppsScriptUrl();
    const cached = await readLocalState();
    if (!url) {
      return { source: cached ? "cache" : "empty", loans: (cached && cached.loans) || [] };
    }
    try {
      let res;
      try {
        res = await fetchPost(url, { action: "loanList", password: getAdminSessionPassword() });
      } catch (postErr) {
        if (postErr && postErr.unauthorized) {
          throw postErr;
        }
        const msg = String((postErr && postErr.message) || "");
        if (msg.includes("Hành động không hợp lệ")) {
          res = await fetchGet(url, { action: "loanList" });
        } else {
          throw postErr;
        }
      }
      const loans = Array.isArray(res.loans) ? res.loans : [];
      await writeLocalState({ loans, updatedAt: new Date().toISOString() });
      return { source: "remote", loans, spreadsheetName: res.spreadsheetName };
    } catch (err) {
      if (err && err.unauthorized) {
        return {
          source: "unauthorized",
          loans: [],
          error: err.message || "Chỉ Admin mới có quyền xem danh sách hàng mượn"
        };
      }
      return {
        source: cached ? "cache-error" : "error",
        loans: (cached && cached.loans) || [],
        error: err && err.message ? err.message : String(err)
      };
    }
  }

  async function fitLoanWithinSheetLimit(loanInput, maxChars = 45000) {
    const clean = JSON.parse(JSON.stringify(loanInput || {}));
    if (Array.isArray(clean.returnPhotos) && clean.returnPhotos.length > 0) {
      delete clean.returnPhotoThumb;
    }
    const importer = window.LoanPhotoImporter;
    let serializedLen = JSON.stringify(clean).length;
    if (serializedLen <= maxChars) return clean;

    const baseCopy = Object.assign({}, clean, { photoThumb: "", returnPhotos: [], returnPhotoThumb: "" });
    const baseLen = JSON.stringify(baseCopy).length;
    const availForImgs = Math.max(8000, maxChars - baseLen - 200);
    const hasRet = Array.isArray(clean.returnPhotos) && clean.returnPhotos.length > 0;
    const hasOrig = Boolean(clean.photoThumb);
    const slotCount = (hasRet ? clean.returnPhotos.length : 0) + (hasOrig ? 1 : 0);

    if (importer && typeof importer.recompressDataUrl === "function" && slotCount > 0) {
      const perSlot = Math.max(7000, Math.floor(availForImgs / slotCount));
      if (hasRet) {
        for (let i = 0; i < clean.returnPhotos.length; i++) {
          if (clean.returnPhotos[i]) {
            clean.returnPhotos[i] = await importer.recompressDataUrl(clean.returnPhotos[i], perSlot);
          }
        }
      }
      if (hasOrig && clean.photoThumb.length > perSlot) {
        clean.photoThumb = await importer.recompressDataUrl(clean.photoThumb, perSlot);
      }
      serializedLen = JSON.stringify(clean).length;
    }

    if (serializedLen > maxChars && clean.photoThumb && hasRet) {
      clean.photoThumb = "";
      serializedLen = JSON.stringify(clean).length;
    }
    while (serializedLen > maxChars && Array.isArray(clean.returnPhotos) && clean.returnPhotos.length > 1) {
      clean.returnPhotos.pop();
      serializedLen = JSON.stringify(clean).length;
    }
    return clean;
  }

  async function saveLoanRemote(loan, allLoansAfter) {
    assertAdminAuthorized();
    const fittedLoan = await fitLoanWithinSheetLimit(loan, 45000);
    const updatedList = Array.isArray(allLoansAfter)
      ? allLoansAfter.map((x) => (x && x.id === fittedLoan.id ? fittedLoan : x))
      : allLoansAfter;
    await writeLocalState({ loans: updatedList, updatedAt: new Date().toISOString() });
    const url = getAppsScriptUrl();
    if (!url) return { syncedRemote: false, loan: fittedLoan };
    const res = await fetchPost(url, {
      action: "saveLoan",
      loan: fittedLoan,
      password: getAdminSessionPassword()
    });
    return { syncedRemote: true, loan: res.loan || fittedLoan };
  }

  async function deleteLoanRemote(id, allLoansAfter) {
    assertAdminAuthorized();
    await writeLocalState({ loans: allLoansAfter, updatedAt: new Date().toISOString() });
    const url = getAppsScriptUrl();
    if (!url) return { syncedRemote: false };
    const res = await fetchPost(url, {
      action: "deleteLoan",
      id,
      password: getAdminSessionPassword()
    });
    return { syncedRemote: true, deleted: Boolean(res.deleted) };
  }

  async function saveGeminiKeyRemote(apiKey) {
    assertAdminAuthorized();
    const url = getAppsScriptUrl();
    if (!url) throw new Error("Chưa có URL Google Apps Script");
    const res = await fetchPost(url, {
      action: "saveGeminiKey",
      apiKey,
      password: getAdminSessionPassword()
    });
    remoteHasGeminiKey = Boolean(res.hasGeminiKey);
    return res;
  }

  async function parseLoanImageRemote(imageBase64, mimeType) {
    assertAdminAuthorized();
    const url = getAppsScriptUrl();
    if (!url) throw new Error("Chưa có URL Google Apps Script");
    const res = await fetchPost(url, {
      action: "parseLoanImage",
      imageBase64,
      mimeType: mimeType || "image/jpeg",
      password: getAdminSessionPassword()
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
    isAdminLoggedIn,
    adminLogin,
    adminLogout,
    verifyActiveAdminSession,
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
