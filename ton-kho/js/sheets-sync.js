(function () {
  const cfg = window.INVENTORY_CONFIG;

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
    localStorage.setItem(cfg.STORAGE_KEYS.APPS_SCRIPT_URL, (url || "").trim());
  }

  function getSpreadsheetUrl() {
    return (localStorage.getItem(cfg.STORAGE_KEYS.SPREADSHEET_URL) || cfg.SPREADSHEET_URL || "").trim();
  }

  function setSpreadsheetUrl(url) {
    if (url) {
      localStorage.setItem(cfg.STORAGE_KEYS.SPREADSHEET_URL, String(url).trim());
    }
  }

  function getAutoSyncPref() {
    const raw = localStorage.getItem(cfg.STORAGE_KEYS.AUTO_SYNC_ON_DROP);
    return raw === null ? true : raw === "true";
  }

  function setAutoSyncPref(val) {
    localStorage.setItem(cfg.STORAGE_KEYS.AUTO_SYNC_ON_DROP, val ? "true" : "false");
  }

  // IndexedDB cache cho ~16.000 dòng tồn kho (vượt giới hạn 5MB của localStorage một cách an toàn)
  function openDb() {
    return new Promise((resolve, reject) => {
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
      req.onerror = () => reject(req.error);
    });
  }

  async function readLocalSnapshot() {
    try {
      const db = await openDb();
      if (!db) return null;
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(cfg.IDB.STORE, "readonly");
        const req = tx.objectStore(cfg.IDB.STORE).get(cfg.IDB.CURRENT_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async function writeLocalSnapshot(snapshot) {
    try {
      const db = await openDb();
      if (!db) return false;
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(cfg.IDB.STORE, "readwrite");
        tx.objectStore(cfg.IDB.STORE).put(snapshot, cfg.IDB.CURRENT_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      return false;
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
    if (!url) throw new Error("Chưa nhập URL Google Apps Script");
    return await fetchGet(url, { action: "invPing" });
  }

  async function pullFromSheets(forceFull) {
    const url = getAppsScriptUrl();
    const cached = await readLocalSnapshot();
    if (!url) {
      return { source: cached ? "cache" : "empty", snapshot: cached };
    }

    if (!forceFull && cached && cached.meta && cached.meta.capNhatLuc) {
      try {
        const metaRes = await fetchGet(url, { action: "invMeta" });
        const remoteStamp = metaRes.meta && metaRes.meta.capNhatLuc ? String(metaRes.meta.capNhatLuc) : "";
        if (!remoteStamp) {
          return {
            source: "cache-remote-empty",
            remoteEmpty: true,
            snapshot: cached,
            spreadsheetName: metaRes.spreadsheetName
          };
        }
        if (remoteStamp === String(cached.meta.capNhatLuc)) {
          cached.logs = Array.isArray(metaRes.logs) ? metaRes.logs : (cached.logs || []);
          await writeLocalSnapshot(cached);
          return { source: "cache-up-to-date", snapshot: cached, spreadsheetName: metaRes.spreadsheetName };
        }
      } catch (err) {
        return { source: "cache-offline", snapshot: cached, error: err.message };
      }
    }

    const full = await fetchGet(url, { action: "invBootstrap" });
    const remoteEmpty = (!full.hnRows || !full.hnRows.length) && (!full.nmRows || !full.nmRows.length);
    if (remoteEmpty) {
      if (cached && ((cached.hnRows && cached.hnRows.length) || (cached.nmRows && cached.nmRows.length))) {
        return {
          source: "cache-remote-empty",
          remoteEmpty: true,
          snapshot: cached,
          spreadsheetName: full.spreadsheetName
        };
      }
      return {
        source: "remote-empty",
        remoteEmpty: true,
        snapshot: {
          meta: full.meta || {},
          logs: full.logs || [],
          hnRows: [],
          nmRows: []
        },
        spreadsheetName: full.spreadsheetName
      };
    }
    const snapshot = {
      meta: full.meta || {},
      logs: full.logs || [],
      hnRows: full.hnRows || [],
      nmRows: full.nmRows || []
    };
    await writeLocalSnapshot(snapshot);
    return { source: "remote", snapshot: snapshot, spreadsheetName: full.spreadsheetName };
  }

  async function uploadBatchSheet(url, targetName, rows, batchSize, onProgress, stepOffset, totalSteps) {
    const total = rows.length;
    if (total === 0) {
      await fetchPost(url, {
        action: "writeSheetBatch",
        target: targetName,
        reset: true,
        startRow: 2,
        totalRows: 0,
        isLastChunk: true,
        rows: []
      });
      if (onProgress) onProgress(stepOffset + 1, totalSteps, "Đã làm trống " + targetName);
      return 1;
    }

    let step = 0;
    for (let offset = 0; offset < total; offset += batchSize) {
      const chunk = rows.slice(offset, offset + batchSize);
      const isFirst = offset === 0;
      const isLast = offset + chunk.length >= total;
      await fetchPost(url, {
        action: "writeSheetBatch",
        target: targetName,
        reset: isFirst,
        startRow: 2 + offset,
        totalRows: total,
        isLastChunk: isLast,
        rows: chunk
      });
      step += 1;
      if (onProgress) {
        const doneRows = Math.min(total, offset + chunk.length);
        onProgress(
          stepOffset + step,
          totalSteps,
          "Đang ghi " + targetName + " (" + doneRows.toLocaleString("vi-VN") + "/" + total.toLocaleString("vi-VN") + " dòng)..."
        );
      }
    }
    return step;
  }

  async function pushSnapshotToSheets(snapshot, onProgress) {
    const url = getAppsScriptUrl();
    if (!url) {
      await writeLocalSnapshot(snapshot);
      return { syncedRemote: false, snapshot: snapshot };
    }

    const batchSize = cfg.BATCH_UPLOAD_SIZE || 4000;
    const hnChunks = Math.max(1, Math.ceil((snapshot.hnRows.length || 0) / batchSize));
    const nmChunks = Math.max(1, Math.ceil((snapshot.nmRows.length || 0) / batchSize));
    const totalSteps = hnChunks + nmChunks + 1;

    let doneSteps = await uploadBatchSheet(
      url,
      "KhoHaNoi",
      snapshot.hnRows,
      batchSize,
      onProgress,
      0,
      totalSteps
    );

    doneSteps += await uploadBatchSheet(
      url,
      "KhoNhaMay",
      snapshot.nmRows,
      batchSize,
      onProgress,
      doneSteps,
      totalSteps
    );

    if (onProgress) {
      onProgress(totalSteps, totalSteps, "Đang chốt dấu thời gian cập nhật trên Google Sheets...");
    }

    const finalRes = await fetchPost(url, {
      action: "finalizeUpdate",
      meta: snapshot.meta
    });

    const updatedSnapshot = {
      meta: finalRes.meta || snapshot.meta,
      logs: finalRes.logs || snapshot.logs || [],
      hnRows: snapshot.hnRows,
      nmRows: snapshot.nmRows
    };
    await writeLocalSnapshot(updatedSnapshot);
    return { syncedRemote: true, snapshot: updatedSnapshot };
  }

  window.SheetsSync = {
    getAppsScriptUrl,
    setAppsScriptUrl,
    getSpreadsheetUrl,
    setSpreadsheetUrl,
    getAutoSyncPref,
    setAutoSyncPref,
    readLocalSnapshot,
    writeLocalSnapshot,
    pingConnection,
    pullFromSheets,
    pushSnapshotToSheets
  };
})();
