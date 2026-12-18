(function () {
  const params = new URLSearchParams(window.location.search);
  const isCompareHost = params.get("compare") === "1" && window.innerWidth >= 768;
  const isEmbed = params.get("embed") === "1";

  if (isCompareHost) {
    document.body.classList.add("is-compare-host");
    const compareRoot = document.getElementById("compareHostRoot");
    const appRoot = document.getElementById("mobileAppRoot");
    if (compareRoot) compareRoot.style.display = "flex";
    if (appRoot) appRoot.style.display = "none";
    return;
  }

  if (isEmbed) {
    document.body.classList.add("is-embed");
  }

  const cfg = window.APP_CONFIG;
  const tpl = window.QuotationTemplate;
  const api = window.SheetsAPI;
  const vqr = window.VietQR;
  const xlsxExp = window.ExcelExporter;

  const STYLE_STORAGE_KEY = "ml_mobile_style_v1";
  const syncChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("ml_mobile_compare_sync") : null;
  const instanceId = Math.random().toString(36).slice(2, 9);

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

  function getFallbackThumb() {
    return state.style === "champagne-trace" ? FALLBACK_SVG_CT : FALLBACK_SVG_TL;
  }

  const state = {
    style: params.get("style") || localStorage.getItem(STYLE_STORAGE_KEY) || "taper-latch",
    activeTab: "quote",
    products: [],
    productMap: new Map(),
    searchIndex: [],
    quotes: [],
    settings: Object.assign({}, cfg.DEFAULT_SETTINGS),
    quote: null,
    isSampleSeed: false,
    boFilter: "",
    editingIdx: -1
  };

  const $ = (id) => document.getElementById(id);

  function foldVi(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isoToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function addDaysIso(iso, days) {
    const parts = String(iso || "").split("-").map(Number);
    if (parts.length !== 3) return "";
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    dt.setDate(dt.getDate() + (Number(days) || 30));
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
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
    if (metaTheme) {
      metaTheme.setAttribute("content", normalized === "champagne-trace" ? "#030304" : "#9EC6F8");
    }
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
    updateHeaderChrome();
    if (state.quote) {
      renderQuoteView();
      if (state.activeTab === "catalog") renderCatalogResults();
    }
  }

  function buildProductIndex(products) {
    state.products = Array.isArray(products) ? products : [];
    state.productMap = new Map();
    state.searchIndex = [];
    for (const p of state.products) {
      const msp = String(p.msp || "").trim();
      if (!msp) continue;
      const item = {
        msp,
        ten: String(p.ten || ""),
        bo: String(p.bo || ""),
        hoaVan: String(p.hoaVan || ""),
        dvt: String(p.dvt || "Cái"),
        cl: String(p.cl || "L1"),
        gia: Number(p.gia) || 0
      };
      state.productMap.set(msp.toUpperCase(), item);
      state.searchIndex.push({
        item,
        mspUpper: msp.toUpperCase(),
        boUpper: item.bo.toUpperCase(),
        blob: foldVi(`${msp} ${item.ten} ${item.bo} ${item.hoaVan}`)
      });
    }
  }

  function getUnitLabel(key) {
    const preset = (cfg.HEADER_PRESETS || []).find((h) => h.key === key);
    return preset ? preset.label : "Minh Long I";
  }

  function getBankPreset(unit) {
    const list = cfg.BANK_PRESETS || [];
    return list.find((b) => b.key === unit) || list[0] || null;
  }

  function calcGiaBan(giaLe, ck) {
    return Math.round((Number(giaLe) || 0) * (1 - (Number(ck) || 0) / 100));
  }

  function makeQuoteItem(product, sl, ck) {
    const discount = ck != null ? Number(ck) : Number((state.quote && state.quote.chietKhauMacDinh) || 10);
    const giaLe = Number(product.gia) || 0;
    return {
      msp: product.msp,
      ten: product.ten,
      bo: product.bo,
      hoaVan: product.hoaVan,
      tenB2b: tpl.composeB2bProductName(product),
      dvt: product.dvt || "Cái",
      sl: sl != null ? Math.max(1, Number(sl) || 1) : 1,
      giaLe,
      ck: discount,
      giaBan: calcGiaBan(giaLe, discount),
      giaIn: 0,
      giaHop: 0,
      giaTui: 0,
      customImage: "",
      hideImage: false,
      matched: true
    };
  }

  function createEmptyQuote(unit = "minhlong", quoteType = "standard") {
    const s = state.settings || cfg.DEFAULT_SETTINGS;
    const today = isoToday();
    const cleanDate = today.replace(/-/g, "");
    const bank = getBankPreset(unit);
    let activeRep = null;
    try {
      activeRep = JSON.parse(localStorage.getItem(cfg.STORAGE_KEYS.ACTIVE_REP_LOCAL) || "null");
    } catch {
      activeRep = null;
    }
    return {
      id: "bg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      headerUnit: unit,
      quoteType,
      b2bOptionsMode: false,
      phiVanChuyen: 0,
      soBg: `BG${cleanDate}/ML-06`,
      ngayBg: today,
      hieuLucDen: addDaysIso(today, Number(s.hieu_luc_ngay) || 30),
      hideDiscount: false,
      hideRetailPrice: false,
      tenKhachHang: "",
      nguoiLienHe: "",
      diaChi: "",
      telKh: "",
      tenNvkd: (activeRep && activeRep.ten) || s.ten_nvkd || "",
      telNvkd: (activeRep && activeRep.tel) || s.tel_nvkd || "",
      emailNvkd: (activeRep && activeRep.email) || s.email_nvkd || "",
      chietKhauMacDinh: Number(s.chiet_khau_mac_dinh != null ? s.chiet_khau_mac_dinh : 10),
      vatPercent: Number(s.vat_percent != null ? s.vat_percent : 8),
      diaDanhKy: s.dia_danh_ky || "Hà Nội",
      ghiChu: s.ghi_chu || "Giá trên đã bao gồm VAT (8%).",
      ptttTitle: s.pttt_title || "Bằng tiền mặt hoặc chuyển khoản.",
      ptttLine1: s.pttt_line1 || "Thanh toán 100% giá trị đơn hàng trước khi nhận hàng.",
      ptttLine2: s.pttt_line2 || "",
      tkTen: (bank && bank.tkTen) || s.tk_ten || "",
      tkSo: (bank && bank.tkSo) || s.tk_so || "",
      diaDiemGiaoHang: s.dia_diem_giao_hang || "",
      items: []
    };
  }

  function seedSampleIfEmpty(q) {
    if (q && Array.isArray(q.items) && q.items.length > 0) {
      return q;
    }
    const sampleSpecs = [
      { msp: "01803801903", sl: 6 },
      { msp: "011301017", sl: 4 },
      { msp: "042760019", sl: 12 },
      { msp: "062224000", sl: 4 }
    ];
    const items = [];
    for (const sp of sampleSpecs) {
      const prod = state.productMap.get(sp.msp);
      if (prod) {
        const discount = q ? q.chietKhauMacDinh : 10;
        const giaLe = Number(prod.gia) || 0;
        items.push({
          msp: prod.msp,
          ten: prod.ten,
          bo: prod.bo,
          hoaVan: prod.hoaVan,
          tenB2b: tpl.composeB2bProductName(prod),
          dvt: prod.dvt || "Cái",
          sl: sp.sl,
          giaLe,
          ck: discount,
          giaBan: calcGiaBan(giaLe, discount),
          giaIn: 0,
          giaHop: 0,
          giaTui: 0,
          customImage: "",
          hideImage: false,
          matched: true
        });
      }
    }
    const seeded = q || createEmptyQuote();
    seeded.items = items;
    if (!seeded.tenKhachHang) seeded.tenKhachHang = "Công ty TNHH Thương Mại HALORA";
    if (!seeded.nguoiLienHe) seeded.nguoiLienHe = "Chị Nguyễn Minh Thư";
    if (!seeded.telKh) seeded.telKh = "0904682915";
    if (!seeded.diaChi) seeded.diaChi = "Số 88 Duy Tân, Cầu Giấy, Hà Nội";
    if (!seeded.tenNvkd) seeded.tenNvkd = "Phòng Kinh Doanh Minh Long";
    if (!seeded.telNvkd) seeded.telNvkd = "0962542845";
    state.isSampleSeed = true;
    return seeded;
  }

  function persistDraft(broadcast = true) {
    if (!state.quote) return;
    const totals = tpl.computeTotals(state.quote.items, state.quote.vatPercent, state.quote);
    state.quote.tongSl = totals.totalQty;
    state.quote.tongTruocVat = totals.subtotal;
    state.quote.tienVat = totals.vatAmount;
    state.quote.tongThanhToan = totals.grandTotal;

    if (!state.isSampleSeed) {
      try {
        localStorage.setItem(cfg.STORAGE_KEYS.DRAFT_QUOTE, JSON.stringify(state.quote));
      } catch {
        // ignore
      }
    }
    if (broadcast && syncChannel) {
      syncChannel.postMessage({
        sender: instanceId,
        type: "STATE_SYNC",
        quote: state.quote,
        activeTab: state.activeTab
      });
    }
  }

  function markUserEdited() {
    state.isSampleSeed = false;
  }

  function formatMillionShort(vnd) {
    const val = Number(vnd) || 0;
    if (val >= 1000000) {
      return (val / 1000000).toFixed(2);
    }
    return (val / 1000).toFixed(0) + "k";
  }

  function updateHeaderChrome() {
    const q = state.quote;
    if (!q) return;
    const unitName = getUnitLabel(q.headerUnit);
    const typeLabel = q.quoteType === "b2b" ? "B2B In ấn" : "Thường";
    const tabTitles = {
      quote: "Báo giá",
      catalog: "Danh mục",
      preview: "Bản in A4",
      history: "Lịch sử"
    };

    const titleEl = $("headerMainTitle");
    if (titleEl) {
      if (state.style === "champagne-trace") {
        titleEl.textContent = state.activeTab === "quote" ? unitName : `${tabTitles[state.activeTab] || "Báo giá"} · ${unitName}`;
      } else {
        titleEl.textContent = tabTitles[state.activeTab] || "Báo giá";
      }
    }
    const subEl = $("subStatusText");
    if (subEl) {
      subEl.textContent = `${unitName} · ${typeLabel} · ${tpl.fmtInt(state.products.length)} mã`;
    }
  }

  /* ------------------------------------------------------------------------
     RENDER SIGNATURE CHAMPAGNE TRACE SVG (1.5pt #E9D7B0 + haze + 1 ringed dot)
     ------------------------------------------------------------------------ */
  function renderChampagneTraceSvg(totals) {
    const stage = $("ctTraceStage");
    if (!stage) return;

    const rows = totals.rows || [];
    if (!rows.length) {
      stage.innerHTML = `
        <svg class="ct-trace-svg" viewBox="0 0 370 150" preserveAspectRatio="none">
          <line x1="0" y1="118" x2="370" y2="118" stroke="rgba(255,255,255,0.18)" stroke-width="1" stroke-dasharray="4 4"/>
          <text x="185" y="78" text-anchor="middle" fill="#85848B" font-size="12.5">Chưa có mặt hàng — chạm + Thêm mã để lên báo giá</text>
        </svg>`;
      return;
    }

    const cumulative = [0];
    let running = 0;
    for (const r of rows) {
      running += Number(r.thanhTien) || 0;
      cumulative.push(running);
    }
    if ((totals.vatAmount || 0) > 0) {
      cumulative.push(totals.grandTotal);
    }

    const maxVal = Math.max(1, cumulative[cumulative.length - 1]);
    const w = 370;
    const h = 152;
    const padL = 6;
    const padR = 14;
    const topY = 22;
    const botY = 128;
    const spanX = w - padL - padR;
    const spanY = botY - topY;

    const pts = cumulative.map((v, idx) => {
      const x = padL + (idx / Math.max(1, cumulative.length - 1)) * spanX;
      const y = botY - (v / maxVal) * spanY;
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), v };
    });

    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const midX = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
    }

    const last = pts[pts.length - 1];
    const areaD = `${d} L ${last.x} ${botY} L ${pts[0].x} ${botY} Z`;

    const gridLevels = [1, 0.66, 0.33];
    const gridHtml = gridLevels
      .map((ratio) => {
        const gy = (botY - ratio * spanY).toFixed(1);
        const gLabel = formatMillionShort(maxVal * ratio) + (maxVal * ratio >= 1000000 ? " tr" : "");
        return `
          <line x1="0" y1="${gy}" x2="${w}" y2="${gy}" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
          <text x="2" y="${Number(gy) - 4}" fill="#85848B" font-size="10.5">${gLabel}</text>`;
      })
      .join("");

    const tickLabels = rows.slice(0, 4).map((r, i) => {
      const x = padL + ((i + 1) / Math.max(1, cumulative.length - 1)) * spanX;
      return `<text x="${x.toFixed(1)}" y="145" text-anchor="middle" fill="#85848B" font-size="10">#${i + 1}</text>`;
    });

    stage.innerHTML = `
      <svg class="ct-trace-svg" viewBox="0 0 ${w} ${h}">
        <defs>
          <linearGradient id="ctHazeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#E9D7B0" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#E9D7B0" stop-opacity="0"/>
          </linearGradient>
          <filter id="ctTraceGlow" x="-10%" y="-20%" width="125%" height="150%">
            <feGaussianBlur stdDeviation="4" result="blur"/>
          </filter>
        </defs>
        ${gridHtml}
        <line x1="0" y1="${botY}" x2="${w}" y2="${botY}" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <path d="${areaD}" fill="url(#ctHazeGrad)"/>
        <path d="${d}" fill="none" stroke="#E9D7B0" stroke-opacity="0.35" stroke-width="3.2" filter="url(#ctTraceGlow)"/>
        <path d="${d}" fill="none" stroke="#E9D7B0" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="${last.x}" cy="${last.y}" r="9" fill="#E9D7B0" fill-opacity="0.22"/>
        <circle cx="${last.x}" cy="${last.y}" r="4.5" fill="#E9D7B0" stroke="#030304" stroke-width="2"/>
        ${tickLabels.join("")}
        <text x="${last.x}" y="145" text-anchor="end" fill="#9B9A9F" font-size="10">+VAT</text>
      </svg>`;
  }

  /* ------------------------------------------------------------------------
     RENDER QUOTE VIEW (BOTH STYLE 1 & STYLE 2 SIGNATURES)
     ------------------------------------------------------------------------ */
  function renderQuoteView() {
    const q = state.quote;
    if (!q) return;

    const totals = tpl.computeTotals(q.items, q.vatPercent, q);
    updateHeaderChrome();

    // Cart badge
    const badge = $("navCartBadge");
    if (badge) {
      if (q.items.length > 0) {
        badge.style.display = "inline-flex";
        badge.textContent = q.items.length;
      } else {
        badge.style.display = "none";
      }
    }

    // --- Style 1: Taper Latch Hero & 3-Card Tapered Stack ---
    const dmy = tpl.formatDmy(q.ngayBg);
    const cleanSoBg = q.soBg && q.soBg !== dmy ? `${q.soBg} · ${dmy}` : `Số BG: ${q.soBg || dmy}`;
    $("tlSoBgText").textContent = cleanSoBg;
    $("btnTlVatChip").textContent = `CK ${q.chietKhauMacDinh}% · VAT ${q.vatPercent}%`;
    $("tlGrandTotal").textContent = tpl.fmtMoney(totals.grandTotal);
    $("tlTotalQty").textContent = tpl.fmtInt(totals.totalQty);
    $("tlSubtotal").textContent = formatMillionShort(totals.subtotal) + (totals.subtotal >= 1000000 ? " tr" : "");
    $("tlVatAmount").textContent = formatMillionShort(totals.vatAmount) + (totals.vatAmount >= 1000000 ? " tr" : "");

    const fallbackThumb = getFallbackThumb();
    const stackEl = $("tlTaperStack");
    const stackHeader = $("tlStackHeader");
    if (totals.rows.length === 0) {
      stackHeader.style.display = "none";
      stackEl.innerHTML = "";
    } else {
      stackHeader.style.display = "flex";
      const top3 = totals.rows.slice(0, 3);
      stackEl.innerHTML = top3
        .map((r, idx) => {
          const imgUrl = r.customImage || tpl.getImageUrl(r.msp, state.settings.image_url_template);
          const unitPrice = r.giaBan || Math.round((Number(r.thanhTien) || 0) / Math.max(1, Number(r.sl) || 1));
          const metaLine = [r.msp, r.bo].filter(Boolean).join(" · ");
          return `
            <div class="taper-card step-${idx}" data-edit-idx="${idx}" role="button" tabindex="0">
              <img class="prod-thumb" src="${escapeHtml(imgUrl)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fallbackThumb}';">
              <div class="row-main">
                <div class="row-name">${escapeHtml(r.displayName || r.ten)}</div>
                <div class="row-sub tabular">${escapeHtml(metaLine)}</div>
              </div>
              <div class="row-right tabular">
                <div class="tl-row-code">${tpl.fmtMoney(r.thanhTien)}</div>
                <div class="tl-row-subnum">${r.sl} ${escapeHtml(r.dvt)} × ${tpl.fmtMoney(unitPrice)}</div>
              </div>
            </div>`;
        })
        .join("");
    }

    // --- Style 2: Champagne Trace Hero + Trace + Metric Tiles ---
    let retailGross = 0;
    for (const item of q.items) {
      retailGross += (Number(item.giaLe) || 0) * (Number(item.sl) || 0);
    }
    const totalDiscountSaved = Math.max(0, retailGross - totals.itemsSubtotal);
    const avgDiscountPct = retailGross > 0 ? ((totalDiscountSaved / retailGross) * 100).toFixed(1) : "0.0";

    $("ctSoBgLabel").textContent = `Tổng thanh toán · ${q.soBg}`;
    $("ctGrandTotal").textContent = tpl.fmtMoney(totals.grandTotal);
    $("ctTypeCapsuleText").textContent = `${q.quoteType === "b2b" ? "B2B" : "Thường"} · VAT ${q.vatPercent}%`;
    $("ctSavingsVal").textContent = `−${tpl.fmtMoney(totalDiscountSaved)} ₫`;
    $("ctSavingsPct").textContent = `−${avgDiscountPct}%`;

    $("ctTotalQty").textContent = tpl.fmtInt(totals.totalQty);
    $("ctSubtotalShort").textContent = (totals.subtotal / 1000000).toFixed(2);
    $("ctVatShort").textContent = (totals.vatAmount / 1000000).toFixed(2);

    const subRatio = totals.grandTotal > 0 ? Math.round((totals.subtotal / totals.grandTotal) * 100) : 0;
    const vatRatio = totals.grandTotal > 0 ? Math.max(6, Math.round((totals.vatAmount / totals.grandTotal) * 100)) : 0;
    $("ctMeterQty").style.width = `${Math.min(100, totals.totalQty * 3)}%`;
    $("ctMeterSub").style.width = `${subRatio}%`;
    $("ctMeterVat").style.width = `${vatRatio}%`;

    renderChampagneTraceSvg(totals);

    // --- Shared Line Items Grouped Panel ---
    const itemsPanel = $("quoteItemsPanel");
    if (!totals.rows.length) {
      itemsPanel.innerHTML = `
        <div class="empty-block">
          Chưa có sản phẩm trong báo giá.<br>
          Chạm <strong>+ Thêm mã</strong> hoặc <strong>Dán mã nhanh</strong> để bắt đầu.
        </div>`;
    } else {
      itemsPanel.innerHTML = totals.rows
        .map((r, idx) => {
          const imgUrl = r.customImage || tpl.getImageUrl(r.msp, state.settings.image_url_template);
          const ckLabel = r.ck > 0 ? `−${r.ck}%` : "0% CK";
          const unitPrice = r.giaBan || Math.round((Number(r.thanhTien) || 0) / Math.max(1, Number(r.sl) || 1));
          return `
            <div class="item-row">
              <div class="item-row-top" data-edit-idx="${idx}" style="cursor:pointer;">
                <img class="prod-thumb" src="${escapeHtml(imgUrl)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fallbackThumb}';">
                <div class="row-main">
                  <div class="row-name">${escapeHtml(r.displayName || r.ten)}</div>
                  <div class="row-sub tabular">${escapeHtml(r.msp)} · ĐG ${tpl.fmtMoney(unitPrice)} ₫</div>
                </div>
                <span class="item-rank tabular">#${idx + 1}</span>
              </div>
              <div class="item-row-controls">
                <div class="price-breakdown tabular">
                  <span class="line-total-num">${tpl.fmtMoney(r.thanhTien)} ₫</span>
                  <button type="button" class="discount-chip-btn tabular" data-edit-idx="${idx}" title="Chỉnh chiết khấu & phí">${ckLabel}</button>
                </div>
                <div class="qty-stepper tabular">
                  <button type="button" class="qty-btn" data-step-idx="${idx}" data-delta="-1" aria-label="Giảm số lượng">−</button>
                  <span class="qty-val">${r.sl}</span>
                  <button type="button" class="qty-btn" data-step-idx="${idx}" data-delta="1" aria-label="Tăng số lượng">+</button>
                </div>
              </div>
            </div>`;
        })
        .join("");
    }

    // --- Sync Customer & Config Inputs ---
    if (document.activeElement !== $("mTenKh")) $("mTenKh").value = q.tenKhachHang || "";
    if (document.activeElement !== $("mNguoiLh")) $("mNguoiLh").value = q.nguoiLienHe || "";
    if (document.activeElement !== $("mTelKh")) $("mTelKh").value = q.telKh || "";
    if (document.activeElement !== $("mDiaChi")) $("mDiaChi").value = q.diaChi || "";
    if (document.activeElement !== $("mTenNvkd")) $("mTenNvkd").value = q.tenNvkd || "";
    if (document.activeElement !== $("mTelNvkd")) $("mTelNvkd").value = q.telNvkd || "";

    $("mSelUnit").value = q.headerUnit || "minhlong";
    $("mSelQuoteType").value = q.quoteType || "standard";
    $("mSoBg").value = q.soBg || "";
    $("mDefaultCk").value = q.chietKhauMacDinh != null ? q.chietKhauMacDinh : 10;
    $("mVatPct").value = q.vatPercent != null ? q.vatPercent : 8;
    $("mShipFee").value = q.phiVanChuyen || 0;

    renderPaymentChips();
  }

  function renderPaymentChips() {
    const row = $("paymentChipsRow");
    if (!row || !state.quote) return;
    const presets = cfg.PAYMENT_PRESETS || [];
    row.innerHTML = presets
      .map((p) => {
        const isActive = state.quote.ptttLine1 === p.line1 && state.quote.ptttLine2 === p.line2;
        return `<button type="button" class="preset-chip ${isActive ? "active" : ""}" data-pay-preset="${escapeHtml(p.key)}">TT ${escapeHtml(p.label)}</button>`;
      })
      .join("");
  }

  /* ------------------------------------------------------------------------
     RENDER CATALOG VIEW (10,566 MINH LONG PRODUCTS)
     ------------------------------------------------------------------------ */
  function renderCatalogResults() {
    const query = ($("mCatalogSearch").value || "").trim();
    $("btnClearSearch").style.display = query ? "inline-block" : "none";

    const qFold = foldVi(query);
    const tokens = qFold.split(/\s+/).filter(Boolean);
    const qUpper = query.toUpperCase();
    const boFilter = state.boFilter.toUpperCase();

    const matches = [];
    for (const entry of state.searchIndex) {
      if (boFilter && !entry.boUpper.includes(boFilter)) continue;
      if (!tokens.length) {
        matches.push(entry.item);
      } else if (entry.mspUpper === qUpper || entry.mspUpper.startsWith(qUpper) || tokens.every((t) => entry.blob.includes(t))) {
        matches.push(entry.item);
      }
      if (matches.length >= 35) break;
    }

    const cartMap = new Map();
    if (state.quote && Array.isArray(state.quote.items)) {
      for (const it of state.quote.items) {
        cartMap.set(String(it.msp).toUpperCase(), it.sl);
      }
    }

    const panel = $("catalogResultsPanel");
    if (!matches.length) {
      panel.innerHTML = `<div class="empty-block">Không tìm thấy sản phẩm khớp từ khóa.</div>`;
      return;
    }

    const fallbackThumb = getFallbackThumb();
    panel.innerHTML = matches
      .map((p) => {
        const imgUrl = tpl.getImageUrl(p.msp, state.settings.image_url_template);
        const inCartQty = cartMap.get(p.msp.toUpperCase()) || 0;
        const btnLabel = inCartQty > 0 ? `Đã chọn (${inCartQty})` : "+ Thêm";
        return `
          <div class="item-row">
            <div class="item-row-top">
              <img class="prod-thumb" src="${escapeHtml(imgUrl)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fallbackThumb}';">
              <div class="row-main">
                <div class="row-name">${escapeHtml(p.ten)}</div>
                <div class="row-sub tabular">${escapeHtml(p.msp)}${p.bo ? " · " + escapeHtml(p.bo) : ""}</div>
                <div class="row-sub tabular" style="color:var(--ink-primary); font-weight:500; margin-top:3px;">${tpl.fmtMoney(p.gia)} ₫ / ${escapeHtml(p.dvt)}</div>
              </div>
              <button type="button" class="catalog-add-btn tabular ${inCartQty > 0 ? "in-cart" : ""}" data-add-msp="${escapeHtml(p.msp)}">${btnLabel}</button>
            </div>
          </div>`;
      })
      .join("");
  }

  /* ------------------------------------------------------------------------
     RENDER PREVIEW A4 & VIETQR VIEW
     ------------------------------------------------------------------------ */
  function renderPreviewView() {
    if (!state.quote) return;
    const html = tpl.buildQuotationHTML(state.quote, state.settings);
    const frame = $("mobileA4Frame");
    if (frame) {
      frame.srcdoc = html;
      const box = frame.parentElement;
      if (box && box.clientWidth > 100) {
        const scale = Number((box.clientWidth / 940).toFixed(3));
        frame.style.transform = `scale(${scale})`;
        box.style.height = `${Math.round(1320 * scale)}px`;
      }
    }

    const totals = tpl.computeTotals(state.quote.items, state.quote.vatPercent, state.quote);
    const qrPanel = $("vietQrCard");
    if (!qrPanel || !vqr) return;

    const bank = vqr.resolveBankInfo(state.quote.headerUnit, state.quote.tkTen, state.quote.tkSo);
    if (!bank || !bank.bankBin || !bank.accountNo) {
      qrPanel.style.display = "none";
      return;
    }
    const memo = vqr.buildTransferMemo(state.quote, 100);
    const payload = vqr.buildVietQrPayload({
      bankBin: bank.bankBin,
      accountNo: bank.accountNo,
      amount: totals.grandTotal,
      addInfo: memo
    });
    const qrUri = vqr.renderQrSvgDataUri(payload);
    if (!qrUri) {
      qrPanel.style.display = "none";
      return;
    }
    qrPanel.style.display = "flex";
    qrPanel.innerHTML = `
      <img class="vietqr-img" src="${qrUri}" alt="Mã thanh toán VietQR">
      <div class="row-main">
        <div class="row-name">${escapeHtml(bank.bankShortName)} · ${escapeHtml(bank.accountNo)}</div>
        <div class="row-sub">${escapeHtml(state.quote.tkTen)}</div>
        <div class="row-sub tabular" style="color:var(--ink-primary); font-weight:600; margin-top:4px;">${tpl.fmtMoney(totals.grandTotal)} ₫ · ${escapeHtml(memo)}</div>
      </div>`;
  }

  /* ------------------------------------------------------------------------
     RENDER HISTORY VIEW
     ------------------------------------------------------------------------ */
  function renderHistoryView() {
    const panel = $("historyListPanel");
    if (!panel) return;
    const qFilter = foldVi($("mHistorySearch").value || "").trim();
    const list = (state.quotes || []).filter((item) => {
      if (!qFilter) return true;
      const blob = foldVi(`${item.soBg || ""} ${item.tenKhachHang || ""} ${item.tenNvkd || ""}`);
      return blob.includes(qFilter);
    });

    if (!list.length) {
      panel.innerHTML = `<div class="empty-block">Chưa có lịch sử báo giá lưu trên máy hoặc Google Sheets.</div>`;
      return;
    }

    panel.innerHTML = list
      .slice(0, 40)
      .map((item, idx) => {
        const total = Number(item.tongThanhToan || (item.payload && item.payload.tongThanhToan) || 0);
        const kh = item.tenKhachHang || (item.payload && item.payload.tenKhachHang) || "Khách lẻ";
        const dateStr = tpl.formatDmy(item.ngayBg || (item.payload && item.payload.ngayBg) || "");
        return `
          <div class="item-row" data-load-quote-idx="${idx}" style="cursor:pointer;">
            <div class="item-row-top">
              <div class="row-main">
                <div class="row-name">${escapeHtml(kh)}</div>
                <div class="row-sub tabular">${escapeHtml(item.soBg || "")} · ${escapeHtml(dateStr)}${item.tenNvkd ? " · " + escapeHtml(item.tenNvkd) : ""}</div>
              </div>
              <div class="row-right tabular">
                <div class="line-total-num" style="font-size:17px;">${tpl.fmtMoney(total)} ₫</div>
                <div class="row-sub">Chạm để mở</div>
              </div>
            </div>
          </div>`;
      })
      .join("");
  }

  function switchTab(tabName, broadcast = true) {
    state.activeTab = tabName;
    document.querySelectorAll(".m-view").forEach((v) => {
      v.classList.toggle("active", v.id === `view-${tabName}`);
    });
    document.querySelectorAll(".m-tab-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-nav") === tabName);
    });
    updateHeaderChrome();

    if (tabName === "catalog") renderCatalogResults();
    if (tabName === "preview") renderPreviewView();
    if (tabName === "history") renderHistoryView();

    window.scrollTo({ top: 0, behavior: "smooth" });
    if (broadcast && syncChannel) {
      syncChannel.postMessage({
        sender: instanceId,
        type: "TAB_SYNC",
        activeTab: tabName
      });
    }
  }

  function openSheet(id) {
    const el = $(id);
    if (el) el.classList.add("open");
  }

  function closeSheet(id) {
    const el = $(id);
    if (el) el.classList.remove("open");
  }

  /* ------------------------------------------------------------------------
     EVENT WIRING
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Style toggle buttons
    document.querySelectorAll("[data-set-style]").forEach((btn) => {
      btn.addEventListener("click", () => applyStyle(btn.getAttribute("data-set-style"), true));
    });

    // Bottom navigation
    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-nav")));
    });

    // Quick header actions
    $("btnQuickSearch").addEventListener("click", () => {
      switchTab("catalog");
      setTimeout(() => $("mCatalogSearch").focus(), 120);
    });

    $("btnAddMoreProducts").addEventListener("click", () => {
      switchTab("catalog");
      setTimeout(() => $("mCatalogSearch").focus(), 120);
    });

    $("btnNewMobileQuote").addEventListener("click", () => {
      markUserEdited();
      state.quote = createEmptyQuote(state.quote ? state.quote.headerUnit : "minhlong", state.quote ? state.quote.quoteType : "standard");
      persistDraft();
      renderQuoteView();
      switchTab("quote");
      showToast("Đã tạo phiếu báo giá mới");
    });

    // Open Config Sheet
    ["btnUnitPicker", "btnTlVatChip", "btnCtQuoteMeta", "btnCtConfigCapsule"].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener("click", () => openSheet("configSheetBackdrop"));
    });

    // Open Bulk Paste Sheet
    document.querySelectorAll("[data-open-bulk]").forEach((btn) => {
      btn.addEventListener("click", () => openSheet("bulkSheetBackdrop"));
    });

    // Close Sheet triggers
    document.querySelectorAll("[data-close-sheet]").forEach((btn) => {
      btn.addEventListener("click", () => closeSheet(btn.getAttribute("data-close-sheet")));
    });
    document.querySelectorAll(".m-sheet-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => {
        if (e.target === bd) bd.classList.remove("open");
      });
    });

    // Quantity stepper & Item Edit modal delegation
    document.addEventListener("click", (e) => {
      const stepBtn = e.target.closest("[data-step-idx]");
      if (stepBtn) {
        e.stopPropagation();
        markUserEdited();
        const idx = Number(stepBtn.getAttribute("data-step-idx"));
        const delta = Number(stepBtn.getAttribute("data-delta"));
        const item = state.quote.items[idx];
        if (!item) return;
        const nextSl = (Number(item.sl) || 1) + delta;
        if (nextSl <= 0) {
          state.quote.items.splice(idx, 1);
          showToast(`Đã xóa mã ${item.msp}`);
        } else {
          item.sl = nextSl;
        }
        persistDraft();
        renderQuoteView();
        return;
      }

      const editTrigger = e.target.closest("[data-edit-idx]");
      if (editTrigger) {
        const idx = Number(editTrigger.getAttribute("data-edit-idx"));
        const item = state.quote.items[idx];
        if (!item) return;
        state.editingIdx = idx;
        $("itemEditSheetTitle").textContent = `${item.ten} (${item.msp})`;
        $("mEditSl").value = item.sl;
        $("mEditCk").value = item.ck;
        $("mEditGiaIn").value = item.giaIn || 0;
        $("mEditGiaHop").value = item.giaHop || 0;
        openSheet("itemEditSheetBackdrop");
        return;
      }

      const addBtn = e.target.closest("[data-add-msp]");
      if (addBtn) {
        markUserEdited();
        const msp = addBtn.getAttribute("data-add-msp").toUpperCase();
        const prod = state.productMap.get(msp);
        if (!prod) return;
        const existing = state.quote.items.find((it) => String(it.msp).toUpperCase() === msp);
        if (existing) {
          existing.sl = (Number(existing.sl) || 0) + 1;
        } else {
          state.quote.items.push(makeQuoteItem(prod, 1));
        }
        persistDraft();
        renderQuoteView();
        renderCatalogResults();
        showToast(`Đã thêm ${prod.ten}`);
        return;
      }

      const payBtn = e.target.closest("[data-pay-preset]");
      if (payBtn) {
        markUserEdited();
        const key = payBtn.getAttribute("data-pay-preset");
        const preset = (cfg.PAYMENT_PRESETS || []).find((p) => p.key === key);
        if (preset) {
          state.quote.ptttTitle = preset.title;
          state.quote.ptttLine1 = preset.line1;
          state.quote.ptttLine2 = preset.line2;
          persistDraft();
          renderPaymentChips();
          showToast(`Đã chọn thanh toán ${preset.label}`);
        }
        return;
      }

      const histRow = e.target.closest("[data-load-quote-idx]");
      if (histRow) {
        const qFilter = foldVi($("mHistorySearch").value || "").trim();
        const filtered = (state.quotes || []).filter((it) => {
          if (!qFilter) return true;
          return foldVi(`${it.soBg || ""} ${it.tenKhachHang || ""} ${it.tenNvkd || ""}`).includes(qFilter);
        });
        const chosen = filtered[Number(histRow.getAttribute("data-load-quote-idx"))];
        if (chosen) {
          markUserEdited();
          const payload = chosen.payload && typeof chosen.payload === "object" ? chosen.payload : chosen;
          state.quote = Object.assign(createEmptyQuote(), JSON.parse(JSON.stringify(payload)));
          persistDraft();
          renderQuoteView();
          switchTab("quote");
          showToast(`Đã mở báo giá ${state.quote.soBg}`);
        }
      }
    });

    // Save/Delete single edited item
    $("btnSaveEditItem").addEventListener("click", () => {
      const item = state.quote.items[state.editingIdx];
      if (!item) return;
      markUserEdited();
      item.sl = Math.max(1, Number($("mEditSl").value) || 1);
      item.ck = Math.min(100, Math.max(0, Number($("mEditCk").value) || 0));
      item.giaBan = calcGiaBan(item.giaLe, item.ck);
      item.giaIn = Math.max(0, Number($("mEditGiaIn").value) || 0);
      item.giaHop = Math.max(0, Number($("mEditGiaHop").value) || 0);
      if (item.giaIn > 0 || item.giaHop > 0) {
        state.quote.quoteType = "b2b";
      }
      closeSheet("itemEditSheetBackdrop");
      persistDraft();
      renderQuoteView();
    });

    $("btnDeleteEditItem").addEventListener("click", () => {
      if (state.editingIdx >= 0 && state.quote.items[state.editingIdx]) {
        markUserEdited();
        const removed = state.quote.items.splice(state.editingIdx, 1)[0];
        closeSheet("itemEditSheetBackdrop");
        persistDraft();
        renderQuoteView();
        showToast(`Đã xóa mã ${removed.msp}`);
      }
    });

    // Bulk paste confirm
    $("btnConfirmBulkAdd").addEventListener("click", () => {
      const raw = ($("mBulkInput").value || "").trim();
      if (!raw) return;
      markUserEdited();
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      let addedCount = 0;
      for (const line of lines) {
        const parts = line.split(/[\s,;|\t]+/).filter(Boolean);
        if (!parts.length) continue;
        const code = parts[0].toUpperCase();
        const qty = parts.length > 1 ? Math.max(1, Number(parts[1]) || 1) : 1;
        const prod = state.productMap.get(code);
        if (prod) {
          const ex = state.quote.items.find((it) => String(it.msp).toUpperCase() === code);
          if (ex) ex.sl = (Number(ex.sl) || 0) + qty;
          else state.quote.items.push(makeQuoteItem(prod, qty));
          addedCount++;
        }
      }
      $("mBulkInput").value = "";
      closeSheet("bulkSheetBackdrop");
      persistDraft();
      renderQuoteView();
      switchTab("quote");
      showToast(addedCount > 0 ? `Đã thêm ${addedCount} mã sản phẩm` : "Không tìm thấy mã hợp lệ");
    });

    // Apply default discount to all rows
    $("btnApplyGlobalCk").addEventListener("click", () => {
      markUserEdited();
      const ck = Number(state.quote.chietKhauMacDinh) || 0;
      state.quote.items.forEach((it) => {
        it.ck = ck;
        it.giaBan = calcGiaBan(it.giaLe, ck);
      });
      persistDraft();
      renderQuoteView();
      showToast(`Đã áp chiết khấu ${ck}% cho toàn bộ dòng`);
    });

    // Customer & NVKD live bindings
    const fieldMap = [
      ["mTenKh", "tenKhachHang"],
      ["mNguoiLh", "nguoiLienHe"],
      ["mTelKh", "telKh"],
      ["mDiaChi", "diaChi"],
      ["mTenNvkd", "tenNvkd"],
      ["mTelNvkd", "telNvkd"]
    ];
    fieldMap.forEach(([id, prop]) => {
      $(id).addEventListener("input", (e) => {
        markUserEdited();
        state.quote[prop] = e.target.value;
        persistDraft();
      });
    });

    // Config Sheet bindings
    $("mSelUnit").addEventListener("change", (e) => {
      markUserEdited();
      const unit = e.target.value;
      state.quote.headerUnit = unit;
      const bank = getBankPreset(unit);
      if (bank) {
        state.quote.tkTen = bank.tkTen;
        state.quote.tkSo = bank.tkSo;
      }
      persistDraft();
      renderQuoteView();
    });

    $("mSelQuoteType").addEventListener("change", (e) => {
      markUserEdited();
      state.quote.quoteType = e.target.value;
      persistDraft();
      renderQuoteView();
    });

    $("mSoBg").addEventListener("input", (e) => {
      markUserEdited();
      state.quote.soBg = e.target.value.trim();
      persistDraft();
      renderQuoteView();
    });

    $("mDefaultCk").addEventListener("input", (e) => {
      markUserEdited();
      state.quote.chietKhauMacDinh = Math.min(100, Math.max(0, Number(e.target.value) || 0));
      persistDraft();
      renderQuoteView();
    });

    $("mVatPct").addEventListener("input", (e) => {
      markUserEdited();
      state.quote.vatPercent = Math.min(100, Math.max(0, Number(e.target.value) || 0));
      persistDraft();
      renderQuoteView();
    });

    $("mShipFee").addEventListener("input", (e) => {
      markUserEdited();
      state.quote.phiVanChuyen = Math.max(0, Number(e.target.value) || 0);
      persistDraft();
      renderQuoteView();
    });

    // Catalog search & collection filter
    $("mCatalogSearch").addEventListener("input", () => renderCatalogResults());
    $("btnClearSearch").addEventListener("click", () => {
      $("mCatalogSearch").value = "";
      renderCatalogResults();
    });

    document.querySelectorAll("[data-bo-filter]").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.boFilter = chip.getAttribute("data-bo-filter") || "";
        document.querySelectorAll("[data-bo-filter]").forEach((c) => c.classList.toggle("active", c === chip));
        renderCatalogResults();
      });
    });

    // History search & sync
    $("mHistorySearch").addEventListener("input", () => renderHistoryView());
    $("btnRefreshHistory").addEventListener("click", async () => {
      showToast("Đang đồng bộ từ Google Sheets...");
      try {
        const res = await api.bootstrap();
        if (res && Array.isArray(res.quotes)) {
          state.quotes = res.quotes;
          renderHistoryView();
          showToast(`Đã tải ${state.quotes.length} báo giá`);
        }
      } catch {
        showToast("Đang dùng dữ liệu ngoại tuyến");
      }
    });

    // Primary CTA -> Preview & Export
    $("btnGoPreviewCta").addEventListener("click", () => switchTab("preview"));

    // Save to Google Sheets
    const handleSaveCloud = async () => {
      if (!state.quote.items.length) {
        showToast("Vui lòng thêm ít nhất 1 sản phẩm");
        return;
      }
      markUserEdited();
      persistDraft();
      showToast("Đang lưu báo giá...");
      try {
        const res = await api.saveQuote(state.quote);
        if (res && Array.isArray(res.quotes)) state.quotes = res.quotes;
        showToast(res && res.synced ? "Đã lưu đồng bộ lên Google Sheets" : "Đã lưu vào lịch sử máy");
      } catch (err) {
        showToast("Đã lưu bản nháp trên thiết bị");
      }
    };
    $("btnQuickSaveCloud").addEventListener("click", handleSaveCloud);
    $("btnSaveSheetsMobile").addEventListener("click", handleSaveCloud);

    // Print / Save PDF
    const openPrintableA4 = (autoPrint) => {
      const html = tpl.buildQuotationHTML(state.quote, state.settings);
      const win = window.open("", "_blank");
      if (!win) {
        showToast("Hãy cho phép mở tab mới để in PDF");
        return;
      }
      win.document.open();
      win.document.write(html);
      win.document.close();
      if (autoPrint) {
        setTimeout(() => {
          win.focus();
          win.print();
        }, 450);
      }
    };
    $("btnExportPdfMobile").addEventListener("click", () => openPrintableA4(true));
    $("btnOpenFullA4Tab").addEventListener("click", () => openPrintableA4(false));

    // Export Excel
    $("btnExportExcelMobile").addEventListener("click", async () => {
      if (!xlsxExp) return;
      showToast("Đang tạo file Excel kèm ảnh...");
      try {
        const res = await xlsxExp.exportExcelFile(state.quote, state.settings);
        showToast(`Đã tải ${res.filename}`);
      } catch (err) {
        showToast("Không xuất được Excel: " + (err.message || err));
      }
    });

    // Copy Zalo Summary
    $("btnCopyZaloMobile").addEventListener("click", async () => {
      const q = state.quote;
      const totals = tpl.computeTotals(q.items, q.vatPercent, q);
      const lines = [
        `BÁO GIÁ ${getUnitLabel(q.headerUnit).toUpperCase()} (${q.soBg})`,
        q.tenKhachHang ? `Kính gửi: ${q.tenKhachHang}` : "",
        "------------------------",
        ...totals.rows.map((r, i) => `${i + 1}. ${r.displayName || r.ten} (${r.msp}): ${r.sl} ${r.dvt} × ${tpl.fmtMoney(r.unitNetPrice)} = ${tpl.fmtMoney(r.thanhTien)} ₫`),
        "------------------------",
        `Trước VAT: ${tpl.fmtMoney(totals.subtotal)} ₫`,
        `VAT (${totals.vatRate}%): ${tpl.fmtMoney(totals.vatAmount)} ₫`,
        `TỔNG THANH TOÁN: ${tpl.fmtMoney(totals.grandTotal)} ₫`
      ].filter(Boolean);
      try {
        await navigator.clipboard.writeText(lines.join("\n"));
        showToast("Đã sao chép tóm tắt báo giá gửi Zalo");
      } catch {
        showToast("Không thể truy cập clipboard");
      }
    });

    // Cross-frame sync listener for side-by-side comparison
    if (syncChannel) {
      syncChannel.addEventListener("message", (ev) => {
        const data = ev.data;
        if (!data || data.sender === instanceId) return;
        if (data.type === "STATE_SYNC" && data.quote) {
          state.quote = data.quote;
          state.isSampleSeed = false;
          renderQuoteView();
          if (state.activeTab === "catalog") renderCatalogResults();
          if (state.activeTab === "preview") renderPreviewView();
        } else if (data.type === "TAB_SYNC" && data.activeTab) {
          switchTab(data.activeTab, false);
        }
      });
    }
  }

  async function init() {
    applyStyle(state.style, false);
    buildProductIndex(window.FALLBACK_PRODUCTS || []);

    // Load cached draft or seed authentic Minh Long sample
    let draft = null;
    try {
      const raw = localStorage.getItem(cfg.STORAGE_KEYS.DRAFT_QUOTE);
      if (raw) draft = JSON.parse(raw);
    } catch {
      draft = null;
    }
    state.quote = seedSampleIfEmpty(draft);

    // Load cached history immediately
    try {
      const rawQuotes = localStorage.getItem(cfg.STORAGE_KEYS.QUOTES_CACHE);
      if (rawQuotes) state.quotes = JSON.parse(rawQuotes) || [];
    } catch {
      state.quotes = [];
    }

    bindEvents();
    renderQuoteView();

    // Background sync with Google Sheets
    if (api && typeof api.bootstrap === "function") {
      try {
        const boot = await api.bootstrap();
        if (boot) {
          if (Array.isArray(boot.products) && boot.products.length > 100) {
            buildProductIndex(boot.products);
          }
          if (boot.settings) {
            state.settings = Object.assign({}, cfg.DEFAULT_SETTINGS, boot.settings);
          }
          if (Array.isArray(boot.quotes)) {
            state.quotes = boot.quotes;
          }
          renderQuoteView();
          if (state.activeTab === "history") renderHistoryView();
        }
      } catch {
        // Offline / fallback products already active
      }
    }
  }

  init();
})();
