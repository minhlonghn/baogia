(function () {
  "use strict";

  const cfg = window.INVENTORY_CONFIG;
  const parser = window.InventoryXlsxParser;
  const sync = window.SheetsSync;

  const STYLE_STORAGE_KEY = "ml_mobile_style_v1";
  const params = new URLSearchParams(window.location.search);

  const FALLBACK_SVG_TL =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none"><rect width="48" height="48" rx="12" fill="#E4EFFD"/><path d="M14 21h20v4a10 10 0 0 1-20 0v-4Z" stroke="#0A7AFF" stroke-width="2.2"/><path d="M34 22h2.5a2.5 2.5 0 0 1 0 5H33.5" stroke="#0A7AFF" stroke-width="2.2"/><path d="M16 33h16" stroke="#0A7AFF" stroke-width="2.2" stroke-linecap="round"/></svg>'
    );

  const FALLBACK_SVG_CT =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="24" fill="#1F1F22"/><path d="M15 21h18v3.5a9 9 0 0 1-18 0V21Z" stroke="#9B9A9F" stroke-width="1.9"/><path d="M33 22h2a2.2 2.2 0 0 1 0 4.4H32.6" stroke="#9B9A9F" stroke-width="1.9"/><path d="M17 32.5h14" stroke="#9B9A9F" stroke-width="1.9" stroke-linecap="round"/></svg>'
    );

  const state = {
    style: params.get("style") || localStorage.getItem(STYLE_STORAGE_KEY) || "taper-latch",
    activeTab: "search",
    scope: "ALL", // ALL | KHN | NM | TT_POS | HOLDING | specific warehouse code
    snapshot: null,
    combinedItems: [],
    combinedMap: new Map(),
    zeroStrippedMap: new Map(),
    warehouseTotals: [],
    priceMap: new Map(),
    pendingParsed: null,
    batchResults: [],
    selectedItem: null
  };

  const $ = (id) => document.getElementById(id);

  function getFallbackThumb() {
    return state.style === "champagne-trace" ? FALLBACK_SVG_CT : FALLBACK_SVG_TL;
  }

  function foldVi(str) {
    return parser && parser.foldVi
      ? parser.foldVi(str)
      : String(str || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d")
          .replace(/Đ/g, "D")
          .toLowerCase();
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtNum(n) {
    return Math.round(Number(n) || 0).toLocaleString("en-US");
  }

  function fmtShort(n) {
    const v = Number(n) || 0;
    if (v >= 1000000) return (v / 1000000).toFixed(2) + "M";
    if (v >= 10000) return (v / 1000).toFixed(1) + "k";
    return fmtNum(v);
  }

  function fmtDmy(iso) {
    if (!iso) return "--/--/----";
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
  }

  function showToast(msg) {
    const el = $("mToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function applyStyle(styleName, persist = true) {
    const normalized = styleName === "champagne-trace" ? "champagne-trace" : "taper-latch";
    state.style = normalized;
    document.documentElement.setAttribute("data-style", normalized);
    const metaTheme = $("metaThemeColor");
    if (metaTheme) metaTheme.setAttribute("content", normalized === "champagne-trace" ? "#030304" : "#9EC6F8");
    if (persist && !params.get("style")) {
      try {
        localStorage.setItem(STYLE_STORAGE_KEY, normalized);
      } catch {
        // ignore
      }
    }
    document.querySelectorAll("[data-set-style]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-set-style") === normalized);
    });
    renderAll();
  }

  function initPriceMap() {
    state.priceMap = new Map();
    const list = window.FALLBACK_PRODUCTS || [];
    for (const p of list) {
      if (p && p.msp) {
        state.priceMap.set(String(p.msp).trim().toUpperCase(), p);
      }
    }
  }

  function buildIndexFromSnapshot(snapshot) {
    state.snapshot = snapshot || { meta: {}, logs: [], hnRows: [], nmRows: [] };
    state.combinedMap = new Map();
    state.zeroStrippedMap = new Map();
    state.combinedItems = [];

    const whMap = new Map();
    const recordWh = (kho, tt, ta) => {
      const code = kho || "KHAC";
      const prev = whMap.get(code) || { kho: code, skus: 0, tt: 0, ta: 0 };
      prev.skus += 1;
      prev.tt += tt;
      prev.ta += ta;
      whMap.set(code, prev);
    };

    const getOrCreate = (msp, ten, bo, hoaVan, cl) => {
      const key = msp.toUpperCase();
      let c = state.combinedMap.get(key);
      if (!c) {
        const cat = state.priceMap.get(key);
        c = {
          msp,
          key,
          ten: ten || (cat && cat.ten) || "",
          bo: bo || (cat && cat.bo) || "",
          hoaVan: hoaVan || (cat && cat.hoaVan) || "",
          cl: cl || (cat && cat.cl) || "L1",
          dvt: (cat && cat.dvt) || "Cái",
          giaLe: (cat && Number(cat.gia)) || 0,
          hnTT: 0,
          hnTA: 0,
          nmTT: 0,
          nmTA: 0,
          totalTT: 0,
          totalTA: 0,
          dhGiuTon: "",
          warehouses: []
        };
        state.combinedMap.set(key, c);
      }
      return c;
    };

    const hnRows = Array.isArray(state.snapshot.hnRows) ? state.snapshot.hnRows : [];
    for (const r of hnRows) {
      const msp = String(r[0] || "").trim();
      if (!msp) continue;
      const tt = Number(r[7]) || 0;
      const ta = Number(r[8]) || 0;
      const c = getOrCreate(msp, String(r[1] || "").trim(), String(r[2] || "").trim(), String(r[3] || "").trim(), String(r[5] || "").trim());
      if (r[6]) c.dvt = String(r[6]).trim();
      if (r[10]) c.dhGiuTon = c.dhGiuTon ? `${c.dhGiuTon}; ${r[10]}` : String(r[10]);
      c.hnTT += tt;
      c.hnTA += ta;
      c.warehouses.push({ kho: "KHN", label: "Kho Hà Nội (KHN)", tt, ta });
      recordWh("KHN", tt, ta);
    }

    const nmRows = Array.isArray(state.snapshot.nmRows) ? state.snapshot.nmRows : [];
    for (const r of nmRows) {
      const msp = String(r[0] || "").trim();
      if (!msp) continue;
      const kho = String(r[4] || "NM").trim().toUpperCase();
      const tt = Number(r[6]) || 0;
      const ta = Number(r[7]) || 0;
      const c = getOrCreate(msp, String(r[1] || "").trim(), String(r[2] || "").trim(), String(r[3] || "").trim(), String(r[5] || "").trim());
      c.nmTT += tt;
      c.nmTA += ta;
      const label = (cfg.WAREHOUSE_LABELS && cfg.WAREHOUSE_LABELS[kho]) || `Kho ${kho}`;
      c.warehouses.push({ kho, label, tt, ta });
      recordWh(kho, tt, ta);
    }

    state.combinedMap.forEach((c) => {
      c.totalTT = c.hnTT + c.nmTT;
      c.totalTA = c.hnTA + c.nmTA;
      const whCodes = c.warehouses.map((w) => w.kho).join(" ");
      c.blob = foldVi(`${c.msp} ${c.ten} ${c.bo} ${c.hoaVan} ${whCodes}`);
      state.combinedItems.push(c);
      if (c.key.startsWith("0")) {
        const stripped = c.key.replace(/^0+/, "");
        if (stripped.length >= 4 && !state.zeroStrippedMap.has(stripped)) {
          state.zeroStrippedMap.set(stripped, c.key);
        }
      }
    });

    state.combinedItems.sort((a, b) => b.totalTT - a.totalTT || a.msp.localeCompare(b.msp));
    state.warehouseTotals = Array.from(whMap.values()).sort((a, b) => {
      if (a.kho === "KHN") return -1;
      if (b.kho === "KHN") return 1;
      return b.tt - a.tt;
    });
  }

  function findItemByCodeLoose(rawCode) {
    const upper = String(rawCode || "").trim().toUpperCase();
    if (!upper) return null;
    if (state.combinedMap.has(upper)) return state.combinedMap.get(upper);
    const stripped = upper.replace(/^0+/, "");
    const mapped = state.zeroStrippedMap.get(stripped);
    return mapped ? state.combinedMap.get(mapped) || null : null;
  }

  /* ------------------------------------------------------------------------
     RENDER CHAMPAGNE TRACE ACROSS WAREHOUSES
     ------------------------------------------------------------------------ */
  function renderWarehouseTraceSvg() {
    const stage = $("ctInvTraceStage");
    if (!stage) return;
    const whs = state.warehouseTotals.filter((w) => w.tt > 0).slice(0, 6);
    if (!whs.length) {
      stage.innerHTML = `
        <svg class="ct-trace-svg" viewBox="0 0 370 116">
          <line x1="0" y1="90" x2="370" y2="90" stroke="rgba(255,255,255,0.16)" stroke-width="1" stroke-dasharray="4 4"/>
          <text x="185" y="54" text-anchor="middle" fill="#85848B" font-size="12.5">Chưa có dữ liệu tồn kho — hãy đồng bộ hoặc tải file .xlsx</text>
        </svg>`;
      stage.style.height = "116px";
      return;
    }

    stage.style.height = "154px";
    const cumulative = [0];
    let sum = 0;
    for (const w of whs) {
      sum += w.tt;
      cumulative.push(sum);
    }

    const maxVal = Math.max(1, sum);
    const w = 370;
    const h = 150;
    const padL = 6;
    const padR = 14;
    const topY = 20;
    const botY = 126;
    const spanX = w - padL - padR;
    const spanY = botY - topY;

    const pts = cumulative.map((v, idx) => ({
      x: Number((padL + (idx / Math.max(1, cumulative.length - 1)) * spanX).toFixed(1)),
      y: Number((botY - (v / maxVal) * spanY).toFixed(1))
    }));

    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const midX = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    const last = pts[pts.length - 1];
    const areaD = `${d} L ${last.x} ${botY} L ${pts[0].x} ${botY} Z`;

    const ticks = whs.map((wh, i) => {
      const x = padL + ((i + 1) / Math.max(1, cumulative.length - 1)) * spanX;
      return `<text x="${x.toFixed(1)}" y="143" text-anchor="middle" fill="#85848B" font-size="10">${esc(wh.kho)}</text>`;
    });

    stage.innerHTML = `
      <svg class="ct-trace-svg" viewBox="0 0 ${w} ${h}">
        <defs>
          <linearGradient id="invHaze" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#E9D7B0" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#E9D7B0" stop-opacity="0"/>
          </linearGradient>
          <filter id="invGlow" x="-10%" y="-20%" width="125%" height="150%">
            <feGaussianBlur stdDeviation="4"/>
          </filter>
        </defs>
        <line x1="0" y1="${topY}" x2="${w}" y2="${topY}" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
        <text x="2" y="${topY - 4}" fill="#85848B" font-size="10.5">${fmtShort(maxVal)}</text>
        <line x1="0" y1="${(topY + botY) / 2}" x2="${w}" y2="${(topY + botY) / 2}" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
        <line x1="0" y1="${botY}" x2="${w}" y2="${botY}" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <path d="${areaD}" fill="url(#invHaze)"/>
        <path d="${d}" fill="none" stroke="#E9D7B0" stroke-opacity="0.35" stroke-width="3.2" filter="url(#invGlow)"/>
        <path d="${d}" fill="none" stroke="#E9D7B0" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="${last.x}" cy="${last.y}" r="9" fill="#E9D7B0" fill-opacity="0.22"/>
        <circle cx="${last.x}" cy="${last.y}" r="4.5" fill="#E9D7B0" stroke="#030304" stroke-width="2"/>
        ${ticks.join("")}
      </svg>`;
  }

  function renderSummary() {
    const meta = (state.snapshot && state.snapshot.meta) || {};
    let hnTT = 0;
    let nmTT = 0;
    let totalTA = 0;
    let availSkus = 0;

    for (const c of state.combinedItems) {
      hnTT += c.hnTT;
      nmTT += c.nmTT;
      totalTA += c.totalTA;
      if (c.totalTT > 0) availSkus++;
    }
    const totalTT = hnTT + nmTT;
    const dmy = fmtDmy(meta.ngayTonKho);

    const titleMap = {
      search: "Tồn kho",
      batch: "Tra nhiều mã",
      upload: "Cập nhật file",
      warehouses: "Các kho"
    };
    $("invHeaderTitle").textContent =
      state.style === "champagne-trace"
        ? state.activeTab === "search"
          ? "Tồn kho Minh Long"
          : `${titleMap[state.activeTab]} · Tồn kho`
        : titleMap[state.activeTab] || "Tồn kho";

    $("invDateStamp").textContent = meta.ngayTonKho
      ? `Ngày ${dmy} · ${fmtNum(state.combinedItems.length)} mã`
      : "Chưa có dữ liệu tồn kho";

    // Style 1
    $("tlInvDateBadge").textContent = dmy;
    $("tlAvailSkus").textContent = fmtNum(availSkus);
    $("tlHnTt").textContent = fmtShort(hnTT);
    $("tlNmTt").textContent = fmtShort(nmTT);
    $("tlTotalTa").textContent = fmtShort(totalTA);

    // Style 2
    $("ctTotalTtFigure").textContent = fmtNum(totalTT);
    $("ctInvDateCapsule").textContent = `Ngày ${dmy}`;
    $("ctTaVal").textContent = `Ảo ${fmtShort(totalTA)}`;
    $("ctAvailPct").textContent = `${fmtNum(availSkus)} mã`;
    $("ctHnShort").textContent = fmtShort(hnTT);
    $("ctNmShort").textContent = fmtShort(nmTT);
    $("ctSkuShort").textContent = fmtNum(availSkus);

    const maxPool = Math.max(1, totalTT);
    $("ctMeterHn").style.width = `${Math.max(8, Math.round((hnTT / maxPool) * 100))}%`;
    $("ctMeterNm").style.width = `${Math.max(8, Math.round((nmTT / maxPool) * 100))}%`;
    $("ctMeterSku").style.width = `${state.combinedItems.length ? Math.round((availSkus / state.combinedItems.length) * 100) : 0}%`;

    $("mInvCurrentFile").textContent = meta.tenFile || "Chưa nạp";
    $("mInvUpdatedAt").textContent = meta.capNhatLuc ? new Date(meta.capNhatLuc).toLocaleString("vi-VN") : "--";

    renderWarehouseTraceSvg();
  }

  function renderSearchResults() {
    const rawQ = ($("mInvSearch").value || "").trim();
    $("btnInvClearSearch").style.display = rawQ ? "inline-block" : "none";

    const multiCodes = rawQ.includes(",") || rawQ.includes("\n") || rawQ.includes("\t")
      ? rawQ.split(/[\s,;\t\r\n]+/).map((s) => s.trim().toUpperCase()).filter(Boolean)
      : null;

    const qFold = foldVi(rawQ);
    const tokens = qFold.split(/\s+/).filter(Boolean);
    const qUpper = rawQ.toUpperCase();
    const scope = state.scope;

    let list = [];
    if (multiCodes && multiCodes.length > 1) {
      for (const code of multiCodes) {
        const found = findItemByCodeLoose(code);
        if (found) list.push(found);
      }
    } else {
      for (const c of state.combinedItems) {
        if (scope === "KHN" && c.hnTT <= 0 && c.hnTA <= 0) continue;
        if (scope === "NM" && c.nmTT <= 0 && c.nmTA <= 0) continue;
        if (scope === "TT_POS" && c.totalTT <= 0) continue;
        if (scope === "HOLDING" && c.totalTT === c.totalTA) continue;
        if (!["ALL", "KHN", "NM", "TT_POS", "HOLDING"].includes(scope)) {
          if (!c.warehouses.some((w) => w.kho === scope && (w.tt > 0 || w.ta > 0))) continue;
        }

        if (!tokens.length) {
          list.push(c);
        } else if (c.key === qUpper || c.key.startsWith(qUpper) || tokens.every((t) => c.blob.includes(t))) {
          list.push(c);
        }
      }
    }

    $("invResultCount").textContent = `${fmtNum(list.length)} mã`;
    const panel = $("invResultsPanel");

    if (!state.combinedItems.length) {
      panel.innerHTML = `<div class="empty-block">Chưa có dữ liệu tồn kho. Bấm biểu tượng tải lên ở góc phải hoặc đồng bộ từ Google Sheet.</div>`;
      return;
    }

    if (!list.length) {
      panel.innerHTML = `<div class="empty-block">Không tìm thấy mã tồn kho khớp điều kiện lọc.</div>`;
      return;
    }

    const fallbackThumb = getFallbackThumb();
    panel.innerHTML = list
      .slice(0, 45)
      .map((c) => {
        const imgUrl = cfg.IMAGE_URL_TEMPLATE.replace("{MSP}", encodeURIComponent(c.msp));
        const statusCls = c.totalTT > 0 ? "status-tag-ok" : "status-tag-warn";
        const statusTxt = c.totalTT > 0 ? `Thực ${fmtNum(c.totalTT)}` : "Hết TT";
        return `
          <div class="item-row" data-inv-msp="${esc(c.key)}" style="cursor:pointer;">
            <div class="item-row-top">
              <img class="prod-thumb" src="${esc(imgUrl)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fallbackThumb}';">
              <div class="row-main">
                <div class="row-name">${esc(c.ten || c.msp)}</div>
                <div class="row-sub tabular">${esc(c.msp)}${c.bo ? " · " + esc(c.bo) : ""}${c.giaLe ? " · Lẻ " + fmtNum(c.giaLe) + " ₫" : ""}</div>
                <div class="row-sub tabular" style="margin-top:4px; color:var(--ink-primary); white-space:normal;">HN: <strong>${fmtNum(c.hnTT)}</strong>/${fmtNum(c.hnTA)} · NM: <strong>${fmtNum(c.nmTT)}</strong>/${fmtNum(c.nmTA)}</div>
              </div>
              <div class="row-right tabular">
                <span class="${statusCls}">${statusTxt}</span>
                <div class="row-sub" style="margin-top:4px;">Ảo ${fmtNum(c.totalTA)}</div>
              </div>
            </div>
          </div>`;
      })
      .join("");
  }

  function renderWarehousesView() {
    const panel = $("invWarehousesPanel");
    if (!panel) return;
    if (!state.warehouseTotals.length) {
      panel.innerHTML = `<div class="empty-block">Chưa có dữ liệu kho.</div>`;
      return;
    }
    panel.innerHTML = state.warehouseTotals
      .map((w) => {
        const name = (cfg.WAREHOUSE_LABELS && cfg.WAREHOUSE_LABELS[w.kho]) || `Kho ${w.kho}`;
        return `
          <div class="item-row" data-filter-wh="${esc(w.kho)}" style="cursor:pointer;">
            <div class="item-row-top">
              <div class="row-main">
                <div class="row-name">${esc(name)}</div>
                <div class="row-sub tabular">Mã kho: ${esc(w.kho)} · ${fmtNum(w.skus)} dòng</div>
              </div>
              <div class="row-right tabular">
                <div class="line-total-num" style="font-size:18px;">${fmtNum(w.tt)}</div>
                <div class="row-sub">Ảo ${fmtNum(w.ta)}</div>
              </div>
            </div>
          </div>`;
      })
      .join("");
  }

  function runBatchCheck() {
    const raw = ($("mInvBatchInput").value || "").trim();
    const panel = $("invBatchResultsPanel");
    if (!raw) {
      state.batchResults = [];
      $("btnSendBatchToQuote").style.display = "none";
      panel.innerHTML = `<div class="empty-block">Dán danh sách mã SP ở khung trên để kiểm tra tồn Kho HN &amp; Nhà máy.</div>`;
      return;
    }

    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const results = [];
    for (const line of lines) {
      const parts = line.split(/[\s,;\t|]+/).filter(Boolean);
      if (!parts.length) continue;
      const code = parts[0];
      const reqQty = parts.length > 1 ? Math.max(1, Number(parts[1]) || 1) : 1;
      const item = findItemByCodeLoose(code);
      results.push({ code, reqQty, item });
    }
    state.batchResults = results;
    $("btnSendBatchToQuote").style.display = results.some((r) => r.item || state.priceMap.has(r.code.toUpperCase()))
      ? "inline-flex"
      : "none";

    panel.innerHTML = results
      .map((r, idx) => {
        if (!r.item) {
          return `
            <div class="item-row">
              <div class="item-row-top">
                <div class="row-main">
                  <div class="row-name">${esc(r.code)}</div>
                  <div class="row-sub">Không có trong bảng tồn kho hiện tại</div>
                </div>
                <span class="status-tag-warn">0 tồn</span>
              </div>
            </div>`;
        }
        const c = r.item;
        const enough = c.totalTT >= r.reqQty;
        return `
          <div class="item-row" data-inv-msp="${esc(c.key)}" style="cursor:pointer;">
            <div class="item-row-top">
              <div class="row-main">
                <div class="row-name">#${idx + 1} · ${esc(c.ten || c.msp)}</div>
                <div class="row-sub tabular">${esc(c.msp)} · Cần ${fmtNum(r.reqQty)}</div>
                <div class="row-sub tabular" style="color:var(--ink-primary); margin-top:3px;">HN: ${fmtNum(c.hnTT)}/${fmtNum(c.hnTA)} · NM: ${fmtNum(c.nmTT)}/${fmtNum(c.nmTA)}</div>
              </div>
              <div class="row-right tabular">
                <span class="${enough ? "status-tag-ok" : "status-tag-warn"}">TT ${fmtNum(c.totalTT)}</span>
                <div class="row-sub" style="margin-top:4px;">Ảo ${fmtNum(c.totalTA)}</div>
              </div>
            </div>
          </div>`;
      })
      .join("");
  }

  function addMspListToDraftQuote(entries) {
    try {
      let draft = null;
      if (sessionStorage.getItem("ml_mobile_session_active") === "1") {
        const raw = localStorage.getItem("ml_draft_quote_v1");
        if (raw) draft = JSON.parse(raw);
      }
      if (!draft || !Array.isArray(draft.items)) {
        const d = new Date();
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        draft = {
          id: "bg_" + Date.now(),
          headerUnit: "minhlong",
          quoteType: "standard",
          soBg: `BG${iso.replace(/-/g, "")}/ML-01`,
          ngayBg: iso,
          chietKhauMacDinh: 10,
          vatPercent: 8,
          items: []
        };
      }
      const ck = Number(draft.chietKhauMacDinh != null ? draft.chietKhauMacDinh : 10);
      let count = 0;
      for (const { msp, sl } of entries) {
        const cat = state.priceMap.get(String(msp).toUpperCase());
        const inv = findItemByCodeLoose(msp);
        const code = (cat && cat.msp) || (inv && inv.msp) || msp;
        const giaLe = (cat && Number(cat.gia)) || (inv && inv.giaLe) || 0;
        const ex = draft.items.find((x) => !x.isExternal && String(x.msp).toUpperCase() === String(code).toUpperCase());
        if (ex) {
          ex.sl = (Number(ex.sl) || 0) + (sl || 1);
        } else {
          draft.items.push({
            msp: code,
            ten: (cat && cat.ten) || (inv && inv.ten) || code,
            bo: (cat && cat.bo) || (inv && inv.bo) || "",
            hoaVan: (cat && cat.hoaVan) || (inv && inv.hoaVan) || "",
            dvt: (cat && cat.dvt) || (inv && inv.dvt) || "Cái",
            sl: sl || 1,
            giaLe,
            ck,
            giaBan: Math.round(giaLe * (1 - ck / 100)),
            giaIn: 0,
            giaHop: 0,
            giaTui: 0,
            customImage: "",
            hideImage: false,
            isExternal: false,
            matched: Boolean(cat)
          });
        }
        count++;
      }
      localStorage.setItem("ml_draft_quote_v1", JSON.stringify(draft));
      sessionStorage.setItem("ml_mobile_session_active", "1");
      showToast(`Đã đưa ${count} mã sang phiếu Báo giá`);
    } catch {
      showToast("Không lưu được vào bản nháp Báo giá");
    }
  }

  function renderAll() {
    renderSummary();
    renderSearchResults();
    renderWarehousesView();
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll(".m-view").forEach((v) => v.classList.toggle("active", v.id === `view-${tab}`));
    document.querySelectorAll(".m-tab-btn").forEach((b) => b.classList.toggle("active", b.getAttribute("data-nav") === tab));
    renderSummary();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function pullInventory(forceFull) {
    showToast("Đang tải dữ liệu tồn kho...");
    try {
      const res = await sync.pullFromSheets(Boolean(forceFull));
      if (res && res.snapshot) {
        buildIndexFromSnapshot(res.snapshot);
        renderAll();
        showToast(forceFull ? "Đã cập nhật tồn kho mới nhất" : "Đã đồng bộ dữ liệu tồn kho");
      }
    } catch (err) {
      showToast("Lỗi tải tồn kho: " + (err.message || err));
    }
  }

  function bindEvents() {
    document.querySelectorAll("[data-set-style]").forEach((btn) => {
      btn.addEventListener("click", () => applyStyle(btn.getAttribute("data-set-style"), true));
    });

    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-nav")));
    });

    $("btnInvSyncPull").addEventListener("click", () => pullInventory(true));
    $("btnForcePullInv").addEventListener("click", () => pullInventory(true));
    $("btnInvQuickUpload").addEventListener("click", () => switchTab("upload"));

    $("mInvSearch").addEventListener("input", () => renderSearchResults());
    $("btnInvClearSearch").addEventListener("click", () => {
      $("mInvSearch").value = "";
      renderSearchResults();
    });

    document.querySelectorAll("[data-inv-scope]").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.scope = chip.getAttribute("data-inv-scope") || "ALL";
        document.querySelectorAll("[data-inv-scope]").forEach((c) => c.classList.toggle("active", c === chip));
        $("invResultHeading").textContent = "Kết quả tồn kho";
        renderSearchResults();
      });
    });

    // Batch actions
    $("btnRunInvBatch").addEventListener("click", runBatchCheck);
    $("mInvBatchInput").addEventListener("paste", () => setTimeout(runBatchCheck, 60));
    $("btnClearInvBatch").addEventListener("click", () => {
      $("mInvBatchInput").value = "";
      runBatchCheck();
    });

    $("btnCopyInvBatchZalo").addEventListener("click", async () => {
      if (!state.batchResults.length) {
        runBatchCheck();
      }
      if (!state.batchResults.length) return;
      const lines = state.batchResults.map((r, i) => {
        if (!r.item) return `${i + 1}. ${r.code}: 0 tồn`;
        const c = r.item;
        return `${i + 1}. ${c.ten || c.msp} (${c.msp}): HN ${c.hnTT}/${c.hnTA} · NM ${c.nmTT}/${c.nmTA} (Tổng TT: ${c.totalTT})`;
      });
      try {
        await navigator.clipboard.writeText(lines.join("\n"));
        showToast("Đã sao chép kết quả tồn kho gửi Zalo");
      } catch {
        showToast("Không sao chép được");
      }
    });

    $("btnSendBatchToQuote").addEventListener("click", () => {
      const valid = state.batchResults
        .filter((r) => r.item || state.priceMap.has(r.code.toUpperCase()))
        .map((r) => ({ msp: (r.item && r.item.msp) || r.code, sl: r.reqQty || 1 }));
      if (valid.length) addMspListToDraftQuote(valid);
    });

    // Excel file upload
    $("btnPickInvExcel").addEventListener("click", () => $("mInvExcelInput").click());
    $("mInvExcelInput").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      showToast("Đang đọc file Excel tồn kho...");
      try {
        const buf = await file.arrayBuffer();
        const parsed = parser.parseInventoryWorkbook(buf, file.name);
        state.pendingParsed = parsed;
        $("mInvDateInput").value = parsed.detectedDate || "";
        $("mInvParsedSummary").textContent = `Kho HN: ${fmtNum(parsed.summary.tongDongHN)} dòng (TT ${fmtNum(parsed.summary.tongTTHN)}) · Kho NM: ${fmtNum(parsed.summary.tongDongNM)} dòng (TT ${fmtNum(parsed.summary.tongTTNM)})`;
        $("mInvParsedBox").style.display = "block";
        showToast("Đã đọc xong file Excel");
      } catch (err) {
        showToast(err.message || "Không đọc được file Excel");
      } finally {
        e.target.value = "";
      }
    });

    $("btnCommitInvUpload").addEventListener("click", async () => {
      if (!state.pendingParsed) return;
      const p = state.pendingParsed;
      const snapshot = {
        meta: {
          ngayTonKho: $("mInvDateInput").value || p.detectedDate,
          tenFile: p.fileName,
          capNhatLuc: new Date().toISOString(),
          tongDongHN: p.summary.tongDongHN,
          tongTTHN: p.summary.tongTTHN,
          tongTAHN: p.summary.tongTAHN,
          tongDongNM: p.summary.tongDongNM,
          tongTTNM: p.summary.tongTTNM,
          tongTANM: p.summary.tongTANM
        },
        logs: [],
        hnRows: p.hnRows,
        nmRows: p.nmRows
      };
      const btn = $("btnCommitInvUpload");
      btn.disabled = true;
      try {
        const res = await sync.pushSnapshotToSheets(snapshot, (step, total, label) => {
          btn.textContent = label || `Đang đẩy (${step}/${total})...`;
        });
        buildIndexFromSnapshot(res.snapshot || snapshot);
        $("mInvParsedBox").style.display = "none";
        state.pendingParsed = null;
        renderAll();
        switchTab("search");
        showToast(res.syncedRemote ? "Đã đẩy bản tồn kho mới lên Google Sheets" : "Đã lưu bản tồn kho trên máy");
      } catch (err) {
        showToast("Lỗi đẩy Sheet: " + (err.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = "Áp dụng & Đẩy lên Google Sheet";
      }
    });

    // Close bottom sheets
    document.querySelectorAll("[data-close-sheet]").forEach((btn) => {
      btn.addEventListener("click", () => $(btn.getAttribute("data-close-sheet")).classList.remove("open"));
    });
    $("invDetailBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "invDetailBackdrop") e.target.classList.remove("open");
    });

    // Delegated clicks on SKU row or Warehouse row
    document.addEventListener("click", (e) => {
      const whRow = e.target.closest("[data-filter-wh]");
      if (whRow) {
        const wh = whRow.getAttribute("data-filter-wh");
        state.scope = wh;
        document.querySelectorAll("[data-inv-scope]").forEach((c) => c.classList.remove("active"));
        $("invResultHeading").textContent = `Tồn tại kho ${wh}`;
        switchTab("search");
        renderSearchResults();
        return;
      }

      const skuRow = e.target.closest("[data-inv-msp]");
      if (skuRow) {
        const key = skuRow.getAttribute("data-inv-msp");
        const item = state.combinedMap.get(key);
        if (!item) return;
        state.selectedItem = item;
        $("invDetailTitle").textContent = item.ten || item.msp;
        $("invDetailMeta").textContent = [
          `MSP: ${item.msp}`,
          item.bo ? `Bộ: ${item.bo}` : "",
          item.hoaVan ? `HV: ${item.hoaVan}` : "",
          item.giaLe ? `Giá lẻ (-VAT): ${fmtNum(item.giaLe)} ₫` : "",
          item.dhGiuTon ? `ĐH giữ tồn: ${item.dhGiuTon}` : ""
        ]
          .filter(Boolean)
          .join(" · ");

        $("invDetailWarehouses").innerHTML = item.warehouses
          .map(
            (w) => `
            <div class="kv-row">
              <span class="kv-label">${esc(w.label)}</span>
              <span class="tabular" style="font-weight:600; color:var(--ink-primary);">Thực ${fmtNum(w.tt)} <span style="color:var(--ink-secondary); font-weight:400;">/ Ảo ${fmtNum(w.ta)}</span></span>
            </div>`
          )
          .join("");
        $("invDetailBackdrop").classList.add("open");
      }
    });

    $("btnAddInvItemToQuote").addEventListener("click", () => {
      if (!state.selectedItem) return;
      addMspListToDraftQuote([{ msp: state.selectedItem.msp, sl: 1 }]);
      $("invDetailBackdrop").classList.remove("open");
    });
  }

  async function init() {
    initPriceMap();
    applyStyle(state.style, false);
    bindEvents();

    const local = await sync.readLocalSnapshot();
    if (local) {
      buildIndexFromSnapshot(local);
      renderAll();
    }
    await pullInventory(false);
  }

  init();
})();
