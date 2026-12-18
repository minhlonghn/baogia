(function () {
  "use strict";

  const cfg = window.LOAN_CONFIG;
  const matcher = window.LoanCatalogMatcher;
  const sync = window.SheetsSync;
  const importer = window.LoanPhotoImporter;
  const printTpl = window.LoanPrintTemplate;

  const $ = (id) => document.getElementById(id);

  const state = {
    isAdmin: false,
    eventsBound: false,
    loans: [],
    activeTab: "all",
    searchQuery: "",
    borrowerFilter: "",
    editorDraft: null,
    editorHostMode: "modal", // "modal" | "photo"
    photoQueue: [],
    photoIndex: 0,
    returningLoanId: null,
    returningPhotos: [],
    acMatches: [],
    acActiveIdx: -1
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isoToday() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function fmtDmy(iso) {
    return printTpl.fmtDmy(iso);
  }

  function fmtNum(n) {
    return (Number(n) || 0).toLocaleString("vi-VN");
  }

  function showToast(msg, type = "") {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.className = "toast" + (type ? ` ${type}` : "");
    el.hidden = false;
    clearTimeout(el._timer);
    el._timer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  function setSyncUi(stateKey, label) {
    const dot = $("syncDot");
    const txt = $("syncBtnLabel");
    if (dot) dot.setAttribute("data-state", stateKey || "local");
    if (txt && label) txt.textContent = label;
  }

  function getDefaultBorrower() {
    return (localStorage.getItem(cfg.STORAGE_KEYS.BORROWER_PREF) || "").trim() || cfg.DEFAULT_BORROWER || "Nguyễn Đức Anh";
  }

  function getSavedReps() {
    const list = [];
    const seen = new Set();
    const pushName = (name) => {
      const clean = String(name || "").trim();
      if (!clean || seen.has(clean.toLowerCase())) return;
      seen.add(clean.toLowerCase());
      list.push(clean);
    };
    pushName(cfg.DEFAULT_BORROWER || "Nguyễn Đức Anh");
    try {
      const activeRaw = localStorage.getItem(cfg.STORAGE_KEYS.SHARED_ACTIVE_REP);
      if (activeRaw) {
        const parsed = JSON.parse(activeRaw);
        if (parsed && parsed.ten) pushName(parsed.ten);
      }
      const savedRaw = localStorage.getItem(cfg.STORAGE_KEYS.SHARED_REPS_LOCAL);
      if (savedRaw) {
        const arr = JSON.parse(savedRaw);
        if (Array.isArray(arr)) arr.forEach((r) => pushName(r && r.ten));
      }
    } catch {
      // ignore
    }
    state.loans.forEach((l) => {
      pushName(l.nguoiYeuCau);
      pushName(l.nguoiNhan);
    });
    return list;
  }

  function createEmptyLoan(seed = {}) {
    const today = isoToday();
    const ngayMuon = seed.ngayMuon || today;
    const due = seed.ngayDuKienTra || importer.addDaysIso(ngayMuon, cfg.DEFAULT_LOAN_DAYS || 15);
    const defaultBorrower = getDefaultBorrower();
    const parts = ngayMuon.split("-");
    const defaultSo = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : today;
    const yc = String(seed.nguoiYeuCau || "").trim() || defaultBorrower;
    const nhan = String(seed.nguoiNhan || "").trim() || yc;

    return {
      id: seed.id || "",
      soPhieu: seed.soPhieu != null ? seed.soPhieu : defaultSo,
      pbYeuCau: seed.pbYeuCau || cfg.DEFAULT_DEPARTMENT || "KINH DOANH HÀ NỘI",
      ngayMuon,
      ngayDuKienTra: due,
      ngayTraThucTe: seed.ngayTraThucTe || "",
      mucDichMuon: seed.mucDichMuon || "Mượn mẫu",
      nguoiYeuCau: yc,
      nguoiNhan: nhan,
      ghiChu: seed.ghiChu || "",
      ghiChuTra: seed.ghiChuTra || "",
      sourceType: seed.sourceType || "manual",
      photoThumb: seed.photoThumb || "",
      items: Array.isArray(seed.items) ? seed.items.map((x) => Object.assign({}, x)) : []
    };
  }

  function evaluateLoan(loan) {
    const items = Array.isArray(loan.items) ? loan.items : [];
    let totalLoan = 0;
    let totalReturned = 0;
    items.forEach((it) => {
      const sl = Math.max(0, Number(it.sl) || 0);
      const tra = Math.max(0, Math.min(sl, Number(it.slDaTra) || 0));
      totalLoan += sl;
      totalReturned += tra;
    });
    const remaining = Math.max(0, totalLoan - totalReturned);
    const today = isoToday();
    const due = String(loan.ngayDuKienTra || "").trim();

    let statusKey = "dang_muon";
    if ((totalLoan > 0 && remaining === 0) || loan.status === "da_tra") {
      statusKey = "da_tra";
    } else if (totalReturned > 0 && remaining > 0) {
      statusKey = "tra_mot_phan";
    }

    let isOverdue = false;
    let isDueSoon = false;
    let overdueDays = 0;
    let daysLeft = null;

    if (statusKey !== "da_tra" && /^\d{4}-\d{2}-\d{2}$/.test(due)) {
      const tMs = Date.parse(today + "T00:00:00Z");
      const dMs = Date.parse(due + "T00:00:00Z");
      const diffDays = Math.round((dMs - tMs) / 86400000);
      daysLeft = diffDays;
      if (diffDays < 0) {
        isOverdue = true;
        overdueDays = Math.abs(diffDays);
      } else if (diffDays <= (cfg.SOON_DAYS || 3)) {
        isDueSoon = true;
      }
    }

    return {
      totalLoan,
      totalReturned,
      remaining,
      statusKey,
      isOverdue,
      isDueSoon,
      overdueDays,
      daysLeft
    };
  }

  function getStatusBadgeHtml(loan, ev) {
    if (ev.statusKey === "da_tra") {
      return '<span class="status-badge status-ok">Đã trả đủ</span>';
    }
    if (ev.isOverdue) {
      return `<span class="status-badge status-danger">Quá hạn ${ev.overdueDays} ngày</span>`;
    }
    if (ev.statusKey === "tra_mot_phan") {
      return '<span class="status-badge status-warn">Trả một phần</span>';
    }
    if (ev.isDueSoon) {
      const label = ev.daysLeft === 0 ? "Hạn hôm nay" : `Còn ${ev.daysLeft} ngày`;
      return `<span class="status-badge status-warn">${label}</span>`;
    }
    return '<span class="status-badge status-info">Đang mượn</span>';
  }

  function renderKpisAndCounts() {
    let openSlips = 0;
    let openQty = 0;
    let overdueSlips = 0;
    let dueSoonSlips = 0;
    let partialSlips = 0;
    let partialRemQty = 0;
    let returnedSlips = 0;
    const openSkuSet = new Set();

    state.loans.forEach((l) => {
      const ev = evaluateLoan(l);
      if (ev.statusKey === "da_tra") {
        returnedSlips++;
      } else {
        openSlips++;
        openQty += ev.remaining;
        if (ev.isOverdue) overdueSlips++;
        if (ev.isDueSoon) dueSoonSlips++;
        if (ev.statusKey === "tra_mot_phan") {
          partialSlips++;
          partialRemQty += ev.remaining;
        }
        (l.items || []).forEach((it) => {
          const rem = Math.max(0, (Number(it.sl) || 0) - (Number(it.slDaTra) || 0));
          if (rem > 0) openSkuSet.add(String(it.msp || it.ten || "").toUpperCase());
        });
      }
    });

    $("cntAll").textContent = state.loans.length;
    $("cntOpen").textContent = openSlips;
    $("cntOverdue").textContent = overdueSlips;
    $("cntReturned").textContent = returnedSlips;
    $("cntSku").textContent = openSkuSet.size;

    $("kpiOpenCount").textContent = `${fmtNum(openSlips)} phiếu`;
    $("kpiOpenQty").textContent = `${fmtNum(openQty)} sản phẩm chưa trả`;
    $("kpiOverdueCount").textContent = `${fmtNum(overdueSlips)} quá hạn`;
    $("kpiDueSoonQty").textContent = `${fmtNum(dueSoonSlips)} phiếu sắp đến hạn`;
    $("kpiPartialCount").textContent = `${fmtNum(partialSlips)} phiếu`;
    $("kpiPartialQty").textContent = `Còn ${fmtNum(partialRemQty)} sản phẩm chưa trả`;
    $("kpiReturnedCount").textContent = `${fmtNum(returnedSlips)} phiếu`;
    $("kpiTotalCatalog").textContent = `Danh mục báo giá: ${fmtNum(matcher.getProducts().length)} mã SP`;

    // Cập nhật bộ lọc người mượn
    const sel = $("borrowerFilterSelect");
    if (sel) {
      const current = sel.value;
      const people = new Set();
      const defBorrower = cfg.DEFAULT_BORROWER || "Nguyễn Đức Anh";
      state.loans.forEach((l) => {
        const yc = String(l.nguoiYeuCau || "").trim() || defBorrower;
        people.add(yc);
        if (l.nguoiNhan && l.nguoiNhan.trim()) people.add(l.nguoiNhan.trim());
      });
      const opts = ['<option value="">Tất cả người mượn / nhận</option>'];
      Array.from(people)
        .sort((a, b) => a.localeCompare(b, "vi"))
        .forEach((name) => {
          opts.push(`<option value="${esc(name)}">${esc(name)}</option>`);
        });
      sel.innerHTML = opts.join("");
      sel.value = current;
    }
  }

  function getFilteredLoans() {
    const q = matcher.foldVi(state.searchQuery);
    const borrower = matcher.foldVi(state.borrowerFilter);

    return state.loans.filter((loan) => {
      const ev = evaluateLoan(loan);
      if (state.activeTab === "open" && ev.statusKey === "da_tra") return false;
      if (state.activeTab === "overdue" && !ev.isOverdue) return false;
      if (state.activeTab === "returned" && ev.statusKey !== "da_tra") return false;

      if (borrower) {
        const effYc = String(loan.nguoiYeuCau || "").trim() || cfg.DEFAULT_BORROWER || "Nguyễn Đức Anh";
        const effNhan = String(loan.nguoiNhan || "").trim() || effYc;
        const ppl = matcher.foldVi(`${effYc} ${effNhan} ${loan.pbYeuCau}`);
        if (!ppl.includes(borrower)) return false;
      }

      if (q) {
        const itemsTxt = (loan.items || [])
          .map((it) => `${it.msp} ${it.ten} ${it.bo} ${it.hoaVan} ${it.ghiChu}`)
          .join(" ");
        const hay = matcher.foldVi(
          `${loan.soPhieu} ${loan.pbYeuCau} ${loan.mucDichMuon} ${loan.nguoiYeuCau} ${loan.nguoiNhan} ${loan.ghiChu} ${itemsTxt}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderItemAttrsHtml(it) {
    if (!it) return "";
    const parts = [];
    const bo = String(it.bo || "").trim();
    const hoaVan = String(it.hoaVan || "").trim();
    if (bo) {
      parts.push(`<span class="item-attr-chip"><span class="item-attr-label">Bộ:</span> ${esc(bo)}</span>`);
    }
    if (hoaVan) {
      parts.push(`<span class="item-attr-chip"><span class="item-attr-label">Hoa văn:</span> ${esc(hoaVan)}</span>`);
    }
    return parts.length ? `<span class="item-mini-attrs">${parts.join("")}</span>` : "";
  }

  function renderMainTable() {
    renderKpisAndCounts();

    const slipsWrap = $("slipsTableWrap");
    const slipsMobile = $("slipsMobileList");
    const skuWrap = $("skuSummaryWrap");

    if (state.activeTab === "by_sku") {
      slipsWrap.hidden = true;
      if (slipsMobile) slipsMobile.hidden = true;
      skuWrap.hidden = false;
      renderSkuSummaryTable();
      return;
    }

    slipsWrap.hidden = false;
    if (slipsMobile) slipsMobile.hidden = false;
    skuWrap.hidden = true;

    const list = getFilteredLoans();
    const tbody = $("slipsTbody");
    if (!list.length) {
      tbody.innerHTML =
        '<tr><td colspan="8" class="empty-cell">Chưa có phiếu mượn nào phù hợp bộ lọc. Hãy bấm <strong>Nhập phiếu từ ảnh</strong> hoặc <strong>+ Tạo phiếu tay</strong>.</td></tr>';
      if (slipsMobile) {
        slipsMobile.innerHTML =
          '<div class="empty-cell">Chưa có phiếu mượn nào phù hợp bộ lọc. Hãy bấm <strong>Nhập phiếu từ ảnh</strong> hoặc <strong>+ Tạo phiếu tay</strong>.</div>';
      }
      return;
    }

    const mobileCards = [];

    tbody.innerHTML = list
      .map((loan) => {
        const ev = evaluateLoan(loan);
        const items = Array.isArray(loan.items) ? loan.items : [];
        const retPhotos = getLoanReturnPhotos(loan);
        const itemsHtml = items.length
          ? `<div class="item-mini-list">${items
              .map((it) => {
                const sl = Number(it.sl) || 0;
                const tra = Number(it.slDaTra) || 0;
                const rem = Math.max(0, sl - tra);
                const retTag =
                  tra > 0 && rem > 0
                    ? ` <span class="slip-sub">(đã trả ${tra})</span>`
                    : tra >= sl && sl > 0
                    ? ' <span style="color:#15803d;font-weight:700;">✓</span>'
                    : "";
                return `<div class="item-mini-row">
                  <div class="item-mini-main">
                    <span class="item-mini-code">${esc(it.msp || "---")}</span>
                    <span class="item-mini-name">${esc(it.ten || "")}</span>
                    ${renderItemAttrsHtml(it)}
                  </div>
                  <div class="item-mini-right">
                    <span class="item-mini-qty">×${fmtNum(sl)}</span>${retTag}
                  </div>
                </div>`;
              })
              .join("")}</div>`
          : '<span class="slip-sub">Chưa có sản phẩm</span>';

        const effectiveYc = String(loan.nguoiYeuCau || "").trim() || cfg.DEFAULT_BORROWER || "Nguyễn Đức Anh";
        const effectiveNhan = String(loan.nguoiNhan || "").trim();
        const personParts = [`YC: <b>${esc(effectiveYc)}</b>`];
        if (effectiveNhan && effectiveNhan !== effectiveYc) {
          personParts.push(`Nhận: ${esc(effectiveNhan)}`);
        }

        const photoBtn = loan.photoThumb
          ? `<button type="button" class="btn btn-quiet btn-xs" data-act="photo" data-id="${esc(loan.id)}" title="Xem ảnh chụp phiếu mượn">Ảnh phiếu</button>`
          : "";
        const retPhotoBtn = retPhotos.length
          ? `<button type="button" class="btn btn-ok btn-xs" data-act="return-photo" data-id="${esc(loan.id)}" title="Xem ảnh bằng chứng đã trả hàng">Ảnh trả${retPhotos.length > 1 ? ` (${retPhotos.length})` : ""}</button>`
          : "";
        const retThumbsHtml = retPhotos.length
          ? `<div class="inline-proof-strip">${retPhotos
              .map(
                (src, pIdx) =>
                  `<img src="${esc(src)}" alt="Ảnh trả ${pIdx + 1}" class="inline-proof-thumb" data-act="return-photo" data-id="${esc(loan.id)}" data-photo-idx="${pIdx}">`
              )
              .join("")}</div>`
          : "";

        mobileCards.push(`
      <article class="slip-card" data-loan-id="${esc(loan.id)}">
        <div class="slip-card-head">
          <div>
            <div class="slip-code">${esc(loan.soPhieu || loan.id)}</div>
            <div class="slip-sub">${esc(loan.pbYeuCau || "KINH DOANH HÀ NỘI")} · ${personParts.join(" · ")}</div>
          </div>
          ${getStatusBadgeHtml(loan, ev)}
        </div>
        <div class="slip-card-meta">
          <span>Mượn: <b>${esc(fmtDmy(loan.ngayMuon) || "-")}</b></span>
          <span>Hạn: <b>${esc(fmtDmy(loan.ngayDuKienTra) || "-")}</b></span>
          <span>SL trả: <b>${fmtNum(ev.totalReturned)}/${fmtNum(ev.totalLoan)}</b></span>
          ${
            loan.ngayTraThucTe
              ? `<span style="color:#14532d;">Trả ngày: <b>${esc(fmtDmy(loan.ngayTraThucTe))}</b></span>`
              : ""
          }
        </div>
        <div class="slip-card-items">${itemsHtml}</div>
        ${loan.ghiChu ? `<div class="slip-card-note">${esc(loan.ghiChu)}</div>` : ""}
        ${loan.ghiChuTra ? `<div class="slip-card-note" style="color:#14532d;"><strong>Ghi chú trả:</strong> ${esc(loan.ghiChuTra)}</div>` : ""}
        ${retThumbsHtml}
        <div class="slip-card-actions">
          ${
            ev.statusKey !== "da_tra"
              ? `<button type="button" class="btn btn-ok btn-xs" data-act="return" data-id="${esc(loan.id)}">Trả hàng</button>
                 <button type="button" class="btn btn-quiet btn-xs" data-act="extend" data-id="${esc(loan.id)}">Gia hạn</button>`
              : `<button type="button" class="btn btn-quiet btn-xs" data-act="return" data-id="${esc(loan.id)}">Sửa trả / Ảnh</button>`
          }
          <button type="button" class="btn btn-quiet btn-xs" data-act="edit" data-id="${esc(loan.id)}">Xem/Sửa</button>
          ${retPhotoBtn}
          ${photoBtn}
          <button type="button" class="btn btn-quiet btn-xs" data-act="print" data-id="${esc(loan.id)}">In BM-01</button>
          <button type="button" class="btn btn-danger-soft btn-xs" data-act="del" data-id="${esc(loan.id)}">Xóa</button>
        </div>
      </article>`);

        return `
      <tr data-loan-id="${esc(loan.id)}">
        <td>
          <div class="slip-code">${esc(loan.soPhieu || loan.id)}</div>
          <div class="slip-sub">Mượn: ${esc(fmtDmy(loan.ngayMuon) || "-")}</div>
          ${loan.mucDichMuon ? `<div class="slip-sub">${esc(loan.mucDichMuon)}</div>` : ""}
        </td>
        <td>
          <div><strong>${esc(loan.pbYeuCau || "KINH DOANH HÀ NỘI")}</strong></div>
          <div class="slip-sub">${personParts.join(" · ") || "Chưa ghi người mượn"}</div>
        </td>
        <td>${itemsHtml}</td>
        <td class="center num">
          <div><strong>${fmtNum(ev.totalReturned)} / ${fmtNum(ev.totalLoan)}</strong></div>
          <div class="slip-sub">${ev.remaining > 0 ? `Còn ${fmtNum(ev.remaining)}` : "Đủ"}</div>
        </td>
        <td>
          <div>Hạn: <strong>${esc(fmtDmy(loan.ngayDuKienTra) || "-")}</strong></div>
          ${
            loan.ngayTraThucTe
              ? `<div class="slip-sub" style="color:#14532d;font-weight:600;">Trả ngày: ${esc(fmtDmy(loan.ngayTraThucTe))}</div>`
              : `<div class="slip-sub">Chưa trả xong</div>`
          }
          ${retThumbsHtml}
        </td>
        <td>${getStatusBadgeHtml(loan, ev)}</td>
        <td>
          <div style="white-space:pre-wrap;font-size:12px;">${esc(loan.ghiChu || "")}</div>
          ${
            loan.ghiChuTra
              ? `<div style="white-space:pre-wrap;font-size:12px;color:#14532d;margin-top:4px;"><strong>Trả:</strong> ${esc(loan.ghiChuTra)}</div>`
              : ""
          }
          ${
            !loan.ghiChu && !loan.ghiChuTra
              ? '<span class="slip-sub" style="font-style:italic;">Không có ghi chú</span>'
              : ""
          }
        </td>
        <td>
          <div class="row-actions">
            ${
              ev.statusKey !== "da_tra"
                ? `<button type="button" class="btn btn-ok btn-xs" data-act="return" data-id="${esc(loan.id)}">Trả hàng</button>
                   <button type="button" class="btn btn-quiet btn-xs" data-act="extend" data-id="${esc(loan.id)}">Gia hạn</button>`
                : `<button type="button" class="btn btn-quiet btn-xs" data-act="return" data-id="${esc(loan.id)}">Sửa trả / Ảnh</button>`
            }
            <button type="button" class="btn btn-quiet btn-xs" data-act="edit" data-id="${esc(loan.id)}">Xem/Sửa</button>
            ${retPhotoBtn}
            ${photoBtn}
            <button type="button" class="btn btn-quiet btn-xs" data-act="print" data-id="${esc(loan.id)}">In BM-01</button>
            <button type="button" class="btn btn-danger-soft btn-xs" data-act="del" data-id="${esc(loan.id)}">Xóa</button>
          </div>
        </td>
      </tr>`;
      })
      .join("");

    if (slipsMobile) {
      slipsMobile.innerHTML = mobileCards.join("");
    }
  }

  function renderSkuSummaryTable() {
    const q = matcher.foldVi(state.searchQuery);
    const agg = new Map();

    state.loans.forEach((loan) => {
      (loan.items || []).forEach((it) => {
        const sl = Math.max(0, Number(it.sl) || 0);
        const tra = Math.max(0, Math.min(sl, Number(it.slDaTra) || 0));
        const rem = Math.max(0, sl - tra);
        const key = String(it.msp || it.ten || "").trim().toUpperCase();
        if (!key) return;
        let entry = agg.get(key);
        if (!entry) {
          entry = {
            msp: it.msp || "",
            ten: it.ten || "",
            bo: it.bo || "",
            hoaVan: it.hoaVan || "",
            rem: 0,
            tra: 0,
            holders: []
          };
          agg.set(key, entry);
        }
        entry.rem += rem;
        entry.tra += tra;
        if (rem > 0) {
          const holderName = String(loan.nguoiYeuCau || "").trim() || cfg.DEFAULT_BORROWER || loan.pbYeuCau;
          entry.holders.push(`${loan.soPhieu || loan.id} (${holderName}: ×${rem})`);
        }
      });
    });

    const rows = Array.from(agg.values())
      .filter((r) => r.rem > 0)
      .filter((r) => {
        if (!q) return true;
        return matcher.foldVi(`${r.msp} ${r.ten} ${r.bo} ${r.hoaVan} ${r.holders.join(" ")}`).includes(q);
      })
      .sort((a, b) => b.rem - a.rem || a.msp.localeCompare(b.msp));

    const tbody = $("skuSummaryTbody");
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">Hiện không có sản phẩm nào đang mượn chưa trả.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map(
        (r, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td><strong class="slip-code">${esc(r.msp || "---")}</strong></td>
        <td>${esc(r.ten)}</td>
        <td>${renderItemAttrsHtml(r) || '<span class="slip-sub">—</span>'}</td>
        <td class="num"><strong>${fmtNum(r.rem)}</strong></td>
        <td class="num">${fmtNum(r.tra)}</td>
        <td><div class="slip-sub">${esc(r.holders.join(" | "))}</div></td>
      </tr>`
      )
      .join("");
  }

  // =========================================================
  // SLIP EDITOR (DÙNG CHUNG CHO TẠO TAY & NHẬP TỪ ẢNH)
  // =========================================================

  function renderSlipEditor(hostId, mode) {
    const host = $(hostId);
    const loan = state.editorDraft;
    if (!host || !loan) return;
    state.editorHostMode = mode;

    const reps = getSavedReps();
    const repDatalist = reps.map((name) => `<option value="${esc(name)}"></option>`).join("");
    const purposeOptions = cfg.DEFAULT_PURPOSES
      .map((p) => `<option value="${esc(p)}"></option>`)
      .join("");

    const attachedHtml = loan.photoThumb
      ? `<div class="attached-photo-bar">
          <img id="edAttachedThumb" src="${esc(loan.photoThumb)}" alt="Ảnh đính kèm">
          <div style="flex:1;">
            <div style="font-size:12px;font-weight:700;">Đã đính kèm ảnh chụp phiếu</div>
            <div class="slip-sub">Bấm vào ảnh để xem rõ hơn</div>
          </div>
          <button type="button" id="edRemovePhotoThumb" class="btn btn-quiet btn-xs">Bỏ ảnh</button>
        </div>`
      : "";

    const rowsHtml = (loan.items || []).length
      ? loan.items
          .map((it, idx) => {
            const imgUrl = it.msp ? cfg.IMAGE_URL_TEMPLATE.replace(/\{MSP\}/gi, encodeURIComponent(it.msp)) : "";
            const matchBadge =
              it.matchReason && it.matchConfidence
                ? `<span class="match-pill ${it.matchConfidence >= 0.72 ? "match-ok" : "match-warn"}">${esc(
                    it.matchReason
                  )}</span>`
                : it.ocrRawMsp || it.ocrRawTen
                ? `<span class="match-pill match-warn">Ảnh đọc: ${esc(it.ocrRawMsp || it.ocrRawTen)}</span>`
                : "";
            return `
          <tr data-item-idx="${idx}">
            <td class="center num">${idx + 1}</td>
            <td>
              ${
                imgUrl
                  ? `<img class="item-thumb-mini" src="${esc(imgUrl)}" referrerpolicy="no-referrer" alt="" onerror="this.style.visibility='hidden'">`
                  : ""
              }
            </td>
            <td>
              <input type="text" class="cell-input" data-field="msp" value="${esc(it.msp || "")}" placeholder="Mã SP">
              ${matchBadge}
            </td>
            <td><input type="text" class="cell-input" data-field="ten" value="${esc(it.ten || "")}" placeholder="Tên sản phẩm"></td>
            <td><input type="text" class="cell-input" data-field="bo" value="${esc(it.bo || "")}" placeholder="Bộ"></td>
            <td><input type="text" class="cell-input" data-field="hoaVan" value="${esc(it.hoaVan || "")}" placeholder="Hoa văn"></td>
            <td><input type="text" class="cell-input cell-input-num" data-field="cl" value="${esc(it.cl || "L1")}" style="width:46px;"></td>
            <td><input type="number" class="cell-input cell-input-num" data-field="sl" min="1" value="${Number(it.sl) || 1}" style="width:58px;"></td>
            <td><input type="number" class="cell-input cell-input-num" data-field="slDaTra" min="0" max="${Number(it.sl) || 1}" value="${Number(it.slDaTra) || 0}" style="width:58px;"></td>
            <td><input type="text" class="cell-input" data-field="ghiChu" value="${esc(it.ghiChu || "")}" placeholder="Ghi chú"></td>
            <td><button type="button" class="btn btn-danger-soft btn-xs" data-del-item="${idx}">×</button></td>
          </tr>`;
          })
          .join("")
      : '<tr><td colspan="11" class="empty-cell" style="padding:16px !important;">Chưa có sản phẩm nào. Hãy tìm ở thanh phía trên hoặc dán mã hàng loạt.</td></tr>';

    const saveFooterInHost =
      mode === "photo"
        ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--border);">
            <span class="slip-sub">Kiểm tra lại mã SP và số lượng bên trên trước khi lưu.</span>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="btnPhotoSkipNext" class="btn btn-quiet">Bỏ qua ảnh này</button>
              <button type="button" id="btnPhotoSaveSlip" class="btn btn-primary">Lưu phiếu &amp; tiếp tục</button>
            </div>
          </div>`
        : "";

    host.innerHTML = `
      ${attachedHtml}
      <div class="form-grid-3">
        <div>
          <label for="edSoPhieu" class="field-label">Số phiếu (hoặc ngày phiếu)</label>
          <input type="text" id="edSoPhieu" class="input" value="${esc(loan.soPhieu || "")}" placeholder="VD: 07/12/2026">
        </div>
        <div>
          <label for="edPbYeuCau" class="field-label">PB / BP Yêu cầu</label>
          <input type="text" id="edPbYeuCau" class="input" value="${esc(loan.pbYeuCau || "")}" placeholder="KINH DOANH HÀ NỘI">
        </div>
        <div>
          <label for="edMucDich" class="field-label">Mục đích mượn</label>
          <input type="text" id="edMucDich" class="input" list="purposeDatalist" value="${esc(loan.mucDichMuon || "Mượn mẫu")}">
          <datalist id="purposeDatalist">${purposeOptions}</datalist>
        </div>
        <div>
          <label for="edNgayMuon" class="field-label">Ngày mượn</label>
          <input type="date" id="edNgayMuon" class="input" value="${esc(loan.ngayMuon || "")}">
        </div>
        <div>
          <label for="edNgayDuKien" class="field-label">Ngày dự kiến trả</label>
          <input type="date" id="edNgayDuKien" class="input" value="${esc(loan.ngayDuKienTra || "")}">
        </div>
        <div>
          <label for="edNgayTraThucTe" class="field-label">Ngày trả thực tế (để trống nếu chưa trả)</label>
          <input type="date" id="edNgayTraThucTe" class="input" value="${esc(loan.ngayTraThucTe || "")}">
        </div>
      </div>

      <div class="form-grid-2">
        <div>
          <label for="edNguoiYeuCau" class="field-label">Người yêu cầu / Người mượn</label>
          <input type="text" id="edNguoiYeuCau" class="input" list="repsDatalist" value="${esc(loan.nguoiYeuCau || "")}" placeholder="Tên nhân viên kinh doanh...">
        </div>
        <div>
          <label for="edNguoiNhan" class="field-label">Người nhận hàng</label>
          <input type="text" id="edNguoiNhan" class="input" list="repsDatalist" value="${esc(loan.nguoiNhan || "")}" placeholder="Để trống nếu giống người yêu cầu">
        </div>
        <datalist id="repsDatalist">${repDatalist}</datalist>
      </div>

      <div>
        <label for="edGhiChu" class="field-label">Ghi chú của phiếu (khách hàng, sự kiện, gia hạn, lưu ý trả hàng...)</label>
        <textarea id="edGhiChu" class="textarea" rows="2" placeholder="VD: Mượn mẫu gửi khách VietinBank xem bộ đồ ăn...">${esc(
          loan.ghiChu || ""
        )}</textarea>
      </div>

      <div class="quick-search-bar">
        <div class="quick-search-input-wrap">
          <label for="edQuickSearch" class="field-label">Tìm &amp; thêm sản phẩm từ danh mục Báo giá (10.566 mã)</label>
          <input type="text" id="edQuickSearch" class="input" autocomplete="off" placeholder="Gõ mã MSP (VD: 01071100003) hoặc tên SP, bộ, hoa văn...">
          <div id="edAutocompleteList" class="autocomplete-list" hidden></div>
        </div>
        <div style="width:76px;">
          <label for="edQuickQty" class="field-label">SL</label>
          <input type="number" id="edQuickQty" class="input cell-input-num" min="1" value="1">
        </div>
        <button type="button" id="edBtnAddBlank" class="btn btn-quiet">+ Dòng trống</button>
        <button type="button" id="edBtnOpenBulk" class="btn btn-quiet">Dán nhiều mã</button>
      </div>

      <div class="table-scroll">
        <table class="slip-items-table">
          <thead>
            <tr>
              <th style="width:28px;">#</th>
              <th style="width:42px;">Ảnh</th>
              <th style="width:120px;">Mã SP</th>
              <th style="min-width:165px;">Tên sản phẩm</th>
              <th style="width:82px;">Bộ</th>
              <th style="width:86px;">Hoa văn</th>
              <th style="width:50px;">CL</th>
              <th style="width:62px;">SL mượn</th>
              <th style="width:62px;">Đã trả</th>
              <th style="width:110px;">Ghi chú</th>
              <th style="width:36px;"></th>
            </tr>
          </thead>
          <tbody id="edItemsTbody">${rowsHtml}</tbody>
        </table>
      </div>
      ${saveFooterInHost}
    `;

    bindEditorEvents(hostId);
  }

  function readEditorHeaderIntoDraft() {
    const d = state.editorDraft;
    if (!d) return;
    if ($("edSoPhieu")) d.soPhieu = $("edSoPhieu").value.trim();
    if ($("edPbYeuCau")) d.pbYeuCau = $("edPbYeuCau").value.trim();
    if ($("edMucDich")) d.mucDichMuon = $("edMucDich").value.trim();
    if ($("edNgayMuon")) d.ngayMuon = $("edNgayMuon").value;
    if ($("edNgayDuKien")) d.ngayDuKienTra = $("edNgayDuKien").value;
    if ($("edNgayTraThucTe")) d.ngayTraThucTe = $("edNgayTraThucTe").value;
    if ($("edNguoiYeuCau")) d.nguoiYeuCau = $("edNguoiYeuCau").value.trim();
    if ($("edNguoiNhan")) d.nguoiNhan = $("edNguoiNhan").value.trim();
    if ($("edGhiChu")) d.ghiChu = $("edGhiChu").value.trim();
  }

  function addProductToDraft(product, qty = 1) {
    readEditorHeaderIntoDraft();
    state.editorDraft.items.push({
      msp: product.msp,
      ten: product.ten,
      bo: product.bo,
      hoaVan: product.hoaVan,
      dvt: product.dvt || "Cái",
      cl: product.cl || "L1",
      sl: Math.max(1, Number(qty) || 1),
      slDaTra: 0,
      ngayTraDong: "",
      ghiChu: ""
    });
    renderSlipEditor(state.editorHostMode === "photo" ? "inlinePhotoEditorHost" : "modalSlipEditorHost", state.editorHostMode);
  }

  function bindEditorEvents(hostId) {
    const ngayMuonEl = $("edNgayMuon");
    if (ngayMuonEl) {
      ngayMuonEl.addEventListener("change", () => {
        readEditorHeaderIntoDraft();
        if (state.editorDraft.ngayMuon) {
          state.editorDraft.ngayDuKienTra = importer.addDaysIso(
            state.editorDraft.ngayMuon,
            cfg.DEFAULT_LOAN_DAYS || 15
          );
          if ($("edNgayDuKien")) $("edNgayDuKien").value = state.editorDraft.ngayDuKienTra;
        }
      });
    }

    const ngayTraEl = $("edNgayTraThucTe");
    if (ngayTraEl) {
      ngayTraEl.addEventListener("change", () => {
        readEditorHeaderIntoDraft();
        const val = ngayTraEl.value;
        if (val && state.editorDraft.items.length) {
          const allZero = state.editorDraft.items.every((it) => !it.slDaTra);
          if (allZero) {
            state.editorDraft.items.forEach((it) => {
              it.slDaTra = Number(it.sl) || 0;
              it.ngayTraDong = val;
            });
            renderSlipEditor(hostId, state.editorHostMode);
          }
        }
      });
    }

    if ($("edAttachedThumb")) {
      $("edAttachedThumb").addEventListener("click", () => {
        $("lightboxImg").src = state.editorDraft.photoThumb;
        $("photoLightboxModal").hidden = false;
      });
    }

    if ($("edRemovePhotoThumb")) {
      $("edRemovePhotoThumb").addEventListener("click", () => {
        readEditorHeaderIntoDraft();
        state.editorDraft.photoThumb = "";
        renderSlipEditor(hostId, state.editorHostMode);
      });
    }

    const tbody = $("edItemsTbody");
    if (tbody) {
      tbody.addEventListener("input", (e) => {
        const tr = e.target.closest("tr[data-item-idx]");
        if (!tr) return;
        const idx = Number(tr.dataset.itemIdx);
        const field = e.target.dataset.field;
        const item = state.editorDraft.items[idx];
        if (!item || !field) return;
        if (field === "sl" || field === "slDaTra") {
          item[field] = Math.max(0, Number(e.target.value) || 0);
        } else {
          item[field] = e.target.value;
        }
      });

      tbody.addEventListener("change", (e) => {
        if (e.target.dataset.field === "msp") {
          const tr = e.target.closest("tr[data-item-idx]");
          const idx = Number(tr.dataset.itemIdx);
          const found = matcher.getByMsp(e.target.value);
          if (found) {
            const cur = state.editorDraft.items[idx];
            cur.msp = found.msp;
            cur.ten = found.ten;
            cur.bo = found.bo;
            cur.hoaVan = found.hoaVan;
            cur.dvt = found.dvt || "Cái";
            cur.cl = found.cl || "L1";
            cur.matchConfidence = 1;
            cur.matchReason = "Khớp chính xác mã SP";
            readEditorHeaderIntoDraft();
            renderSlipEditor(hostId, state.editorHostMode);
          }
        }
      });

      tbody.addEventListener("click", (e) => {
        const delBtn = e.target.closest("[data-del-item]");
        if (!delBtn) return;
        readEditorHeaderIntoDraft();
        const idx = Number(delBtn.dataset.delItem);
        state.editorDraft.items.splice(idx, 1);
        renderSlipEditor(hostId, state.editorHostMode);
      });
    }

    if ($("edBtnAddBlank")) {
      $("edBtnAddBlank").addEventListener("click", () => {
        readEditorHeaderIntoDraft();
        state.editorDraft.items.push({
          msp: "",
          ten: "",
          bo: "",
          hoaVan: "",
          dvt: "Cái",
          cl: "L1",
          sl: 1,
          slDaTra: 0,
          ngayTraDong: "",
          ghiChu: ""
        });
        renderSlipEditor(hostId, state.editorHostMode);
      });
    }

    if ($("edBtnOpenBulk")) {
      $("edBtnOpenBulk").addEventListener("click", () => {
        $("bulkPasteTextarea").value = "";
        $("bulkModal").hidden = false;
        setTimeout(() => $("bulkPasteTextarea").focus(), 40);
      });
    }

    // Autocomplete sản phẩm
    const qInput = $("edQuickSearch");
    const acBox = $("edAutocompleteList");
    if (qInput && acBox) {
      const renderAc = () => {
        const val = qInput.value.trim();
        if (!val) {
          acBox.hidden = true;
          state.acMatches = [];
          return;
        }
        state.acMatches = matcher.searchProducts(val, 14);
        state.acActiveIdx = state.acMatches.length ? 0 : -1;
        if (!state.acMatches.length) {
          acBox.innerHTML = '<div class="ac-item"><span class="slip-sub">Không thấy mã phù hợp trong 10.566 sản phẩm</span></div>';
          acBox.hidden = false;
          return;
        }
        acBox.innerHTML = state.acMatches
          .map((p, idx) => {
            const img = cfg.IMAGE_URL_TEMPLATE.replace(/\{MSP\}/gi, encodeURIComponent(p.msp));
            return `
          <div class="ac-item${idx === state.acActiveIdx ? " active" : ""}" data-ac-idx="${idx}">
            <img class="ac-thumb" src="${esc(img)}" referrerpolicy="no-referrer" alt="" onerror="this.style.visibility='hidden'">
            <div class="ac-main">
              <div class="ac-title">${esc(p.msp)} · ${esc(p.ten)}</div>
              <div class="ac-sub">Bộ: ${esc(p.bo)} · Hoa văn: ${esc(p.hoaVan)} · ĐVT: ${esc(p.dvt)}</div>
            </div>
          </div>`;
          })
          .join("");
        acBox.hidden = false;
      };

      qInput.addEventListener("input", renderAc);
      qInput.addEventListener("keydown", (e) => {
        if (acBox.hidden || !state.acMatches.length) return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          state.acActiveIdx = (state.acActiveIdx + 1) % state.acMatches.length;
          acBox.querySelectorAll(".ac-item").forEach((el, i) => el.classList.toggle("active", i === state.acActiveIdx));
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          state.acActiveIdx = (state.acActiveIdx - 1 + state.acMatches.length) % state.acMatches.length;
          acBox.querySelectorAll(".ac-item").forEach((el, i) => el.classList.toggle("active", i === state.acActiveIdx));
        } else if (e.key === "Enter") {
          e.preventDefault();
          const chosen = state.acMatches[state.acActiveIdx >= 0 ? state.acActiveIdx : 0];
          if (chosen) {
            const qty = Math.max(1, Number($("edQuickQty").value) || 1);
            addProductToDraft(chosen, qty);
          }
        } else if (e.key === "Escape") {
          acBox.hidden = true;
        }
      });

      acBox.addEventListener("mousedown", (e) => {
        const itemEl = e.target.closest("[data-ac-idx]");
        if (!itemEl) return;
        e.preventDefault();
        const chosen = state.acMatches[Number(itemEl.dataset.acIdx)];
        if (chosen) {
          const qty = Math.max(1, Number($("edQuickQty").value) || 1);
          addProductToDraft(chosen, qty);
        }
      });

      document.addEventListener("click", (e) => {
        if (!qInput.contains(e.target) && !acBox.contains(e.target)) {
          acBox.hidden = true;
        }
      });
    }

    if ($("btnPhotoSaveSlip")) {
      $("btnPhotoSaveSlip").addEventListener("click", async () => {
        const ok = await commitCurrentDraft();
        if (ok && state.photoQueue[state.photoIndex]) {
          state.photoQueue[state.photoIndex].saved = true;
          renderPhotoQueueStrip();
          const nextIdx = state.photoQueue.findIndex((x, i) => i > state.photoIndex && !x.saved);
          if (nextIdx !== -1) {
            await selectPhotoAt(nextIdx);
          } else {
            showToast("Đã lưu phiếu từ ảnh thành công", "is-ok");
          }
        }
      });
    }

    if ($("btnPhotoSkipNext")) {
      $("btnPhotoSkipNext").addEventListener("click", async () => {
        if (state.photoIndex + 1 < state.photoQueue.length) {
          await selectPhotoAt(state.photoIndex + 1);
        } else {
          $("photoImporterSection").hidden = true;
        }
      });
    }
  }

  async function commitCurrentDraft() {
    readEditorHeaderIntoDraft();
    const d = state.editorDraft;
    if (!d) return false;
    if (!d.soPhieu) {
      showToast("Vui lòng nhập Số phiếu", "is-err");
      return false;
    }
    const cleanItems = (d.items || []).filter(
      (it) => String(it.msp || "").trim() || String(it.ten || "").trim()
    );
    if (!cleanItems.length) {
      showToast("Phiếu mượn cần có ít nhất 1 sản phẩm", "is-err");
      return false;
    }
    d.items = cleanItems.map((it) => {
      const sl = Math.max(1, Number(it.sl) || 1);
      const slDaTra = Math.max(0, Math.min(sl, Number(it.slDaTra) || 0));
      return {
        msp: String(it.msp || "").trim(),
        ten: String(it.ten || "").trim(),
        bo: String(it.bo || "").trim(),
        hoaVan: String(it.hoaVan || "").trim(),
        dvt: String(it.dvt || "Cái").trim(),
        cl: String(it.cl || "L1").trim(),
        sl,
        slDaTra,
        ngayTraDong: it.ngayTraDong || (slDaTra >= sl ? d.ngayTraThucTe || "" : ""),
        ghiChu: String(it.ghiChu || "").trim()
      };
    });

    if (!d.id) {
      d.id = "PM-" + Date.now().toString(36).toUpperCase();
    }
    d.updatedAt = new Date().toISOString();
    if (d.nguoiYeuCau) {
      localStorage.setItem(cfg.STORAGE_KEYS.BORROWER_PREF, d.nguoiYeuCau);
    }

    const idx = state.loans.findIndex((x) => x.id === d.id);
    if (idx >= 0) state.loans[idx] = d;
    else state.loans.unshift(d);

    renderMainTable();
    setSyncUi("syncing", "Đang lưu...");
    try {
      const res = await sync.saveLoanRemote(d, state.loans);
      if (res.syncedRemote && res.loan) {
        const i2 = state.loans.findIndex((x) => x.id === d.id);
        if (i2 >= 0) state.loans[i2] = res.loan;
        setSyncUi("synced", "Đã đồng bộ Sheet");
        renderMainTable();
        showToast(`Đã lưu phiếu ${d.soPhieu} lên Google Sheet`, "is-ok");
      } else {
        setSyncUi("local", "Lưu trên máy");
        showToast(`Đã lưu phiếu ${d.soPhieu} trên trình duyệt`, "is-ok");
      }
    } catch (err) {
      setSyncUi("error", "Lỗi đồng bộ");
      showToast(`Đã lưu trên máy (chưa đẩy Sheet: ${err.message})`, "is-err");
    }
    return true;
  }

  // =========================================================
  // PHOTO IMPORT QUEUE & DUAL AI/OCR
  // =========================================================

  async function enqueuePhotoFiles(files) {
    const imageFiles = Array.from(files || []).filter((f) => f && f.type && f.type.startsWith("image/"));
    if (!imageFiles.length) return;
    $("photoImporterSection").hidden = false;
    const startIdx = state.photoQueue.length;
    imageFiles.forEach((file) => {
      state.photoQueue.push({
        file,
        rotateDeg: 0,
        zoom: 1,
        assets: null,
        parsedResult: null,
        saved: false
      });
    });
    renderPhotoQueueStrip();
    await selectPhotoAt(startIdx);
  }

  function renderPhotoQueueStrip() {
    const strip = $("photoQueueStrip");
    if (!strip) return;
    if (state.photoQueue.length <= 1) {
      strip.hidden = true;
      strip.innerHTML = "";
      return;
    }
    strip.hidden = false;
    strip.innerHTML = state.photoQueue
      .map((item, idx) => {
        const src = item.assets ? item.assets.thumbDataUrl || item.assets.previewDataUrl : "";
        return `<div class="queue-thumb${idx === state.photoIndex ? " active" : ""}${
          item.saved ? " is-saved" : ""
        }" data-q-idx="${idx}" title="Ảnh ${idx + 1}">
          ${src ? `<img src="${esc(src)}" alt="Ảnh ${idx + 1}">` : `<div style="color:#fff;font-size:11px;text-align:center;line-height:46px;">#${idx + 1}</div>`}
        </div>`;
      })
      .join("");
  }

  async function selectPhotoAt(idx, forceMode = "") {
    if (idx < 0 || idx >= state.photoQueue.length) return;
    state.photoIndex = idx;
    const entry = state.photoQueue[idx];
    $("photoWorkspaceSplit").hidden = false;
    $("photoQueueCounter").textContent = `Ảnh ${idx + 1} / ${state.photoQueue.length}`;
    $("btnPrevPhoto").disabled = idx === 0;
    $("btnNextPhoto").disabled = idx >= state.photoQueue.length - 1;

    if (!entry.assets || forceMode === "rotate") {
      $("ocrEngineStatus").textContent = "Đang xử lý ảnh...";
      entry.assets = await importer.preparePhotoAssets(entry.file, entry.rotateDeg);
    }

    const imgEl = $("photoPreviewImg");
    imgEl.src = entry.assets.previewDataUrl;
    imgEl.style.transform = `scale(${entry.zoom || 1})`;
    renderPhotoQueueStrip();

    if (!entry.parsedResult || (forceMode && forceMode !== "rotate")) {
      const modeArg = forceMode === "ai" || forceMode === "ocr" ? forceMode : "auto";
      $("ocrEngineStatus").textContent =
        modeArg === "ocr" ? "Đang chạy OCR tiếng Việt trên trình duyệt..." : "Đang đọc thông tin phiếu mượn từ ảnh...";
      $("btnToggleRawOcr").hidden = true;
      $("rawOcrOutput").hidden = true;

      try {
        const res = await importer.extractLoanFromAssets(entry.assets, {
          mode: modeArg,
          onProgress: (st, prog) => {
            $("ocrEngineStatus").textContent = `OCR (${st}): ${Math.round((prog || 0) * 100)}%`;
          }
        });
        entry.parsedResult = res;
        $("ocrEngineStatus").textContent = `Đã đọc xong (${res.engineLabel}) · Tìm thấy ${res.parsed.items.length} dòng SP`;
        if (res.rawText) {
          $("rawOcrOutput").textContent = res.rawText;
          $("btnToggleRawOcr").hidden = false;
        }
      } catch (err) {
        entry.parsedResult = {
          engineLabel: "Chưa đọc tự động",
          rawText: "",
          parsed: importer.normalizeParsedResult({})
        };
        $("ocrEngineStatus").textContent = `Lỗi đọc ảnh: ${err.message} (có thể nhập tay bên phải)`;
      }
    } else {
      $("ocrEngineStatus").textContent = `Đã đọc (${entry.parsedResult.engineLabel}) · ${entry.parsedResult.parsed.items.length} dòng SP`;
    }

    const p = entry.parsedResult.parsed;
    state.editorDraft = createEmptyLoan({
      soPhieu: p.soPhieu,
      pbYeuCau: p.pbYeuCau,
      ngayMuon: p.ngayMuon,
      ngayDuKienTra: p.ngayDuKienTra,
      ngayTraThucTe: p.ngayTraThucTe,
      mucDichMuon: p.mucDichMuon,
      nguoiYeuCau: p.nguoiYeuCau,
      nguoiNhan: p.nguoiNhan,
      ghiChu: p.ghiChu,
      sourceType: "photo",
      photoThumb: entry.assets.thumbDataUrl || "",
      items: p.items
    });
    renderSlipEditor("inlinePhotoEditorHost", "photo");
  }

  // =========================================================
  // RETURN MODAL & EXTEND ACTION
  // =========================================================

  function getLoanReturnPhotos(loan) {
    if (!loan) return [];
    if (Array.isArray(loan.returnPhotos) && loan.returnPhotos.length) {
      return loan.returnPhotos.filter(Boolean);
    }
    return loan.returnPhotoThumb ? [loan.returnPhotoThumb] : [];
  }

  function openPhotoLightbox(title, photos, startIdx = 0) {
    const list = (Array.isArray(photos) ? photos : []).filter(Boolean);
    if (!list.length) return;
    const idx = Math.max(0, Math.min(list.length - 1, Number(startIdx) || 0));
    const titleEl = $("lightboxTitle");
    if (titleEl) titleEl.textContent = title || "Ảnh đính kèm";
    $("lightboxImg").src = list[idx];

    const strip = $("lightboxThumbs");
    if (strip) {
      if (list.length <= 1) {
        strip.hidden = true;
        strip.innerHTML = "";
      } else {
        strip.hidden = false;
        strip.innerHTML = list
          .map(
            (src, i) =>
              `<button type="button" class="lightbox-thumb-btn${i === idx ? " active" : ""}" data-lb-idx="${i}"><img src="${esc(src)}" alt="Ảnh ${i + 1}"></button>`
          )
          .join("");
        strip.querySelectorAll("[data-lb-idx]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const nextIdx = Number(btn.dataset.lbIdx) || 0;
            $("lightboxImg").src = list[nextIdx];
            strip.querySelectorAll(".lightbox-thumb-btn").forEach((b, j) => {
              b.classList.toggle("active", j === nextIdx);
            });
          });
        });
      }
    }
    $("photoLightboxModal").hidden = false;
  }

  function renderReturnPhotoPreviews() {
    const list = state.returningPhotos || [];
    const wrap = $("retPhotoPreviewList");
    const meta = $("retPhotoMeta");
    if (meta) {
      meta.textContent = list.length
        ? `Đã đính kèm ${list.length}/3 ảnh bằng chứng trả hàng (bấm vào ảnh để phóng to)`
        : "Chưa đính kèm ảnh trả hàng · Chụp trực tiếp trên điện thoại hoặc chọn/dán ảnh";
    }
    if (!wrap) return;
    if (!list.length) {
      wrap.hidden = true;
      wrap.innerHTML = "";
      return;
    }
    wrap.hidden = false;
    wrap.innerHTML = list
      .map(
        (src, idx) => `
      <div class="ret-photo-item">
        <img src="${esc(src)}" alt="Ảnh trả ${idx + 1}" data-ret-zoom="${idx}">
        <button type="button" class="ret-photo-del" data-ret-del="${idx}" title="Xóa ảnh này" aria-label="Xóa ảnh ${idx + 1}">×</button>
      </div>`
      )
      .join("");
  }

  async function addReturnPhotoFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && (!f.type || f.type.startsWith("image/")));
    if (!files.length) return;
    const slotsLeft = 3 - state.returningPhotos.length;
    if (slotsLeft <= 0) {
      showToast("Mỗi phiếu chỉ lưu tối đa 3 ảnh bằng chứng trả hàng", "is-err");
      return;
    }
    const loan = state.loans.find((l) => l.id === state.returningLoanId);
    const existingBase = loan ? Object.assign({}, loan, { photoThumb: "", returnPhotos: [], returnPhotoThumb: "" }) : {};
    const baseLen = JSON.stringify(existingBase).length;
    const existingThumbLen = loan && loan.photoThumb ? String(loan.photoThumb).length : 0;
    const totalBudget = Math.max(12000, 42000 - baseLen - existingThumbLen);
    const targetCount = Math.min(3, state.returningPhotos.length + Math.min(slotsLeft, files.length));
    const perPhotoBudget = Math.max(8000, Math.floor(totalBudget / Math.max(1, targetCount)));

    const picked = files.slice(0, slotsLeft);
    const meta = $("retPhotoMeta");
    if (meta) meta.textContent = "Đang nén ảnh để lưu đồng bộ lên Google Sheet...";
    try {
      if (typeof importer.recompressDataUrl === "function") {
        for (let i = 0; i < state.returningPhotos.length; i++) {
          if (state.returningPhotos[i] && state.returningPhotos[i].length > perPhotoBudget) {
            state.returningPhotos[i] = await importer.recompressDataUrl(state.returningPhotos[i], perPhotoBudget);
          }
        }
      }
      for (let i = 0; i < picked.length; i++) {
        const compressed = await importer.compressProofPhoto(picked[i], perPhotoBudget);
        if (compressed) state.returningPhotos.push(compressed);
      }
      renderReturnPhotoPreviews();
    } catch (err) {
      showToast("Không đọc được ảnh: " + err.message, "is-err");
      renderReturnPhotoPreviews();
    }
  }

  function openReturnModal(loanId) {
    const loan = state.loans.find((l) => l.id === loanId);
    if (!loan) return;
    state.returningLoanId = loanId;
    state.returningPhotos = getLoanReturnPhotos(loan).slice(0, 3);
    renderReturnPhotoPreviews();
    const holderLabel = String(loan.nguoiYeuCau || "").trim() || cfg.DEFAULT_BORROWER || loan.pbYeuCau || "";
    $("returnModalSub").textContent = `Phiếu ${loan.soPhieu || loan.id} · ${holderLabel}`;

    const items = Array.isArray(loan.items) ? loan.items : [];
    const hasAnyReturned = items.some((it) => (Number(it.slDaTra) || 0) > 0);
    const defaultRetDate = loan.ngayTraThucTe || isoToday();

    const retDateEl = $("retDateInput");
    retDateEl.value = defaultRetDate;
    retDateEl.dataset.prevDate = defaultRetDate;
    $("retNoteInput").value = loan.ghiChuTra || "";

    const hintEl = $("returnModalHint");
    if (hintEl) {
      hintEl.innerHTML = hasAnyReturned
        ? "Đang hiển thị số lượng đã trả hiện tại. Bấm <strong>Điền trả đủ tất cả dòng</strong> để hoàn trả phần còn lại hoặc chỉnh trực tiếp từng dòng."
        : "Mặc định điền sẵn trả đủ toàn bộ. Nếu chỉ trả một phần, hãy sửa lại số ở cột <strong>SL Đã trả</strong> (hoặc bấm <strong>Đặt lại 0</strong>).";
    }

    const tbody = $("returnItemsTbody");
    tbody.innerHTML = items
      .map((it, idx) => {
        const sl = Math.max(0, Number(it.sl) || 0);
        const curTra = Math.max(0, Math.min(sl, Number(it.slDaTra) || 0));
        const initialTra = !hasAnyReturned ? sl : curTra;
        const initialRowDate = !hasAnyReturned
          ? defaultRetDate
          : it.ngayTraDong || (curTra > 0 ? defaultRetDate : "");
        return `
      <tr data-ret-idx="${idx}">
        <td class="center num">${idx + 1}</td>
        <td><strong class="slip-code">${esc(it.msp || "---")}</strong></td>
        <td>
          <div>${esc(it.ten)}</div>
          ${renderItemAttrsHtml(it) ? `<div style="margin-top:3px;">${renderItemAttrsHtml(it)}</div>` : ""}
        </td>
        <td class="center num"><strong>${fmtNum(sl)}</strong></td>
        <td><input type="number" class="cell-input cell-input-num" data-ret-qty="${idx}" min="0" max="${sl}" value="${initialTra}"></td>
        <td><input type="date" class="cell-input" data-ret-date="${idx}" value="${esc(initialRowDate)}"></td>
        <td><input type="text" class="cell-input" data-ret-note="${idx}" value="${esc(it.ghiChuTra || "")}" placeholder="Ghi chú trả SP"></td>
      </tr>`;
      })
      .join("");

    $("returnModal").hidden = false;
  }

  async function confirmReturnModal() {
    const loan = state.loans.find((l) => xMatches(l, state.returningLoanId));
    if (!loan) return;
    const retDate = $("retDateInput").value || isoToday();
    const retNote = $("retNoteInput").value.trim();

    const updated = JSON.parse(JSON.stringify(loan));
    updated.ghiChuTra = retNote;
    updated.returnPhotos = (state.returningPhotos || []).slice(0, 3);
    delete updated.returnPhotoThumb;
    if (!String(updated.nguoiYeuCau || "").trim()) {
      updated.nguoiYeuCau = getDefaultBorrower();
    }
    if (!String(updated.nguoiNhan || "").trim()) {
      updated.nguoiNhan = updated.nguoiYeuCau;
    }

    let totalSl = 0;
    let totalTra = 0;
    (updated.items || []).forEach((it, idx) => {
      const qtyInput = document.querySelector(`[data-ret-qty="${idx}"]`);
      const dateInput = document.querySelector(`[data-ret-date="${idx}"]`);
      const noteInput = document.querySelector(`[data-ret-note="${idx}"]`);
      const sl = Math.max(0, Number(it.sl) || 0);
      const tra = Math.max(0, Math.min(sl, Number(qtyInput ? qtyInput.value : it.slDaTra) || 0));
      it.slDaTra = tra;
      it.ngayTraDong = tra > 0 ? ((dateInput && dateInput.value) || retDate) : "";
      if (noteInput) it.ghiChuTra = noteInput.value.trim();
      totalSl += sl;
      totalTra += tra;
    });

    if (totalSl > 0 && totalTra >= totalSl) {
      updated.ngayTraThucTe = retDate;
      updated.status = "da_tra";
    } else if (totalTra > 0) {
      updated.ngayTraThucTe = retDate;
      updated.status = "tra_mot_phan";
    } else {
      updated.ngayTraThucTe = "";
      updated.status = "dang_muon";
    }

    const idx = state.loans.findIndex((l) => l.id === updated.id);
    if (idx >= 0) state.loans[idx] = updated;

    const btnConfirm = $("btnConfirmReturn");
    if (btnConfirm) {
      btnConfirm.disabled = true;
      btnConfirm.textContent = "Đang lưu...";
    }
    setSyncUi("syncing", "Đang lưu...");

    try {
      const res = await sync.saveLoanRemote(updated, state.loans);
      if (res.syncedRemote && res.loan && idx >= 0) state.loans[idx] = res.loan;
      $("returnModal").hidden = true;
      setSyncUi("synced", "Đã đồng bộ Sheet");
      renderMainTable();

      if (updated.status === "da_tra") {
        showToast(`Đã lưu trạng thái Đã trả (${fmtNum(totalTra)}/${fmtNum(totalSl)} SP · ngày ${fmtDmy(retDate)})`, "is-ok");
      } else if (updated.status === "tra_mot_phan") {
        showToast(`Đã lưu Trả một phần (${fmtNum(totalTra)}/${fmtNum(totalSl)} SP)`, "is-ok");
      } else {
        showToast(`Đã đặt lại trạng thái Đang mượn (0/${fmtNum(totalSl)} SP)`, "is-ok");
      }
    } catch (err) {
      if (err && err.unauthorized) {
        $("returnModal").hidden = true;
        sync.adminLogout();
        showAdminGate("Phiên Admin hết hạn. Vui lòng đăng nhập lại.");
        return;
      }
      $("returnModal").hidden = true;
      renderMainTable();
      setSyncUi("error", "Lỗi đồng bộ");
      showToast(`Đã cập nhật trên máy (${err.message})`, "is-err");
    } finally {
      if (btnConfirm) {
        btnConfirm.disabled = false;
        btnConfirm.textContent = "Xác nhận cập nhật trả";
      }
    }
  }

  function xMatches(l, id) {
    return l && l.id === id;
  }

  async function extendLoanDue(loanId) {
    const loan = state.loans.find((l) => l.id === loanId);
    if (!loan) return;
    const baseDue = loan.ngayDuKienTra || isoToday();
    const suggested = importer.addDaysIso(baseDue, 15);
    const input = window.prompt(
      `Nhập ngày dự kiến trả mới cho phiếu ${loan.soPhieu || loan.id} (định dạng YYYY-MM-DD hoặc DD/MM/YYYY):`,
      fmtDmy(suggested)
    );
    if (!input) return;
    const iso = importer.toIsoDate(input);
    if (!iso) {
      showToast("Ngày không hợp lệ (dùng DD/MM/YYYY)", "is-err");
      return;
    }
    const updated = JSON.parse(JSON.stringify(loan));
    updated.ngayDuKienTra = iso;
    const extNote = `Gia hạn đến ${fmtDmy(iso)}`;
    updated.ghiChu = updated.ghiChu ? `${updated.ghiChu} | ${extNote}` : extNote;

    const idx = state.loans.findIndex((l) => l.id === updated.id);
    if (idx >= 0) state.loans[idx] = updated;
    renderMainTable();
    try {
      await sync.saveLoanRemote(updated, state.loans);
      setSyncUi("synced", "Đã đồng bộ Sheet");
      showToast(`Đã gia hạn phiếu ${updated.soPhieu} đến ${fmtDmy(iso)}`, "is-ok");
    } catch (err) {
      setSyncUi("error", "Lỗi đồng bộ");
      showToast(`Đã lưu gia hạn trên máy (${err.message})`, "is-err");
    }
  }

  // =========================================================
  // SETTINGS, CSV, PRINT, BOOTSTRAP
  // =========================================================

  function exportLoansCsv() {
    const rows = getFilteredLoans();
    if (!rows.length) {
      showToast("Không có dữ liệu để xuất CSV", "is-err");
      return;
    }
    const csvCell = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const lines = [
      [
        "Số Phiếu",
        "PB/BP Yêu Cầu",
        "Ngày Mượn",
        "Ngày Dự Kiến Trả",
        "Ngày Trả Thực Tế",
        "Trạng Thái",
        "Mục Đích",
        "Người Yêu Cầu",
        "Người Nhận",
        "Mã SP",
        "Tên Sản Phẩm",
        "Bộ",
        "Hoa Văn",
        "SL Mượn",
        "SL Đã Trả",
        "Còn Lại",
        "Ghi Chú Phiếu"
      ].map(csvCell).join(",")
    ];

    rows.forEach((l) => {
      const ev = evaluateLoan(l);
      const stLabel =
        ev.statusKey === "da_tra"
          ? "Đã trả"
          : ev.isOverdue
          ? `Quá hạn ${ev.overdueDays} ngày`
          : ev.statusKey === "tra_mot_phan"
          ? "Trả một phần"
          : "Đang mượn";
      const items = (l.items && l.items.length ? l.items : [{}]);
      items.forEach((it) => {
        const sl = Number(it.sl) || 0;
        const tra = Number(it.slDaTra) || 0;
        lines.push(
          [
            l.soPhieu,
            l.pbYeuCau,
            fmtDmy(l.ngayMuon),
            fmtDmy(l.ngayDuKienTra),
            fmtDmy(it.ngayTraDong || l.ngayTraThucTe),
            stLabel,
            l.mucDichMuon,
            String(l.nguoiYeuCau || "").trim() || cfg.DEFAULT_BORROWER || "Nguyễn Đức Anh",
            String(l.nguoiNhan || "").trim() || String(l.nguoiYeuCau || "").trim() || cfg.DEFAULT_BORROWER || "Nguyễn Đức Anh",
            it.msp || "",
            it.ten || "",
            it.bo || "",
            it.hoaVan || "",
            sl,
            tra,
            Math.max(0, sl - tra),
            it.ghiChu || l.ghiChu || ""
          ]
            .map(csvCell)
            .join(",")
        );
      });
    });

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `HANG_MUON_MINHLONG_${isoToday()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function printLoanSlip(loan) {
    const logoUrl = new URL("./assets/minhlong-logo.jpg", window.location.href).href;
    const prepared = Object.assign({}, loan, {
      nguoiYeuCau: String(loan.nguoiYeuCau || "").trim() || cfg.DEFAULT_BORROWER || "Nguyễn Đức Anh",
      nguoiNhan:
        String(loan.nguoiNhan || "").trim() ||
        String(loan.nguoiYeuCau || "").trim() ||
        cfg.DEFAULT_BORROWER ||
        "Nguyễn Đức Anh"
    });
    const html = printTpl.buildPrintHtml(prepared, logoUrl);
    const w = window.open("", "_blank");
    if (!w) {
      showToast("Trình duyệt đang chặn cửa sổ bật lên để in", "is-err");
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  function openSettingsModal() {
    $("cfgGasUrlInput").value = sync.getAppsScriptUrl();
    $("cfgSheetLink").href = sync.getSpreadsheetUrl();
    $("cfgGeminiKeyInput").value = sync.getLocalGeminiKey();
    $("cfgGasCodeBox").value = window.GAS_SOURCE_CODE || "";
    $("cfgGasFeedback").hidden = true;
    $("cfgGeminiFeedback").hidden = true;
    $("settingsModal").hidden = false;
  }

  async function refreshFromSheet(showFeedback = false) {
    if (!state.isAdmin) return;
    setSyncUi("syncing", "Đang tải Sheet...");
    const res = await sync.pullLoans();
    if (res.source === "unauthorized") {
      sync.adminLogout();
      showAdminGate("Phiên Admin hết hạn hoặc mật khẩu đã đổi. Vui lòng đăng nhập lại.");
      return;
    }
    state.loans = Array.isArray(res.loans) ? res.loans : [];
    renderMainTable();

    if (res.source === "remote") {
      setSyncUi("synced", "Đã nối Sheet");
      $("headerSyncMeta").textContent = `${res.spreadsheetName || "Google Sheet"} · Tab PhieuMuonHang`;
      if (showFeedback) showToast(`Đã tải ${state.loans.length} phiếu mượn từ Google Sheet`, "is-ok");
    } else if (res.error) {
      setSyncUi("local", "Đang dùng bộ nhớ máy");
      if (showFeedback) showToast("Chưa đọc được tab PhieuMuonHang (hãy Deploy bản Code.gs mới nếu chưa cập nhật)");
    } else {
      setSyncUi("local", "Lưu trên máy");
    }
  }

  function bindGlobalEvents() {
    // Segmented filter tabs
    document.querySelectorAll(".segmented-nav .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.dataset.tab || "all";
        document.querySelectorAll(".segmented-nav .seg-btn").forEach((b) => {
          const on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
        renderMainTable();
      });
    });

    $("loanSearchInput").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderMainTable();
    });

    $("borrowerFilterSelect").addEventListener("change", (e) => {
      state.borrowerFilter = e.target.value;
      renderMainTable();
    });

    $("btnRefreshLoans").addEventListener("click", () => refreshFromSheet(true));
    $("btnExportCsv").addEventListener("click", exportLoansCsv);

    // Mở/đóng khu vực nhập ảnh
    $("btnTogglePhotoImporter").addEventListener("click", () => {
      const sec = $("photoImporterSection");
      sec.hidden = !sec.hidden;
    });
    $("btnClosePhotoImporter").addEventListener("click", () => {
      $("photoImporterSection").hidden = true;
    });

    // Chọn ảnh / Kéo thả / Paste Ctrl+V
    const dropZone = $("photoDropZone");
    $("photoFileInput").addEventListener("change", (e) => {
      enqueuePhotoFiles(e.target.files);
      e.target.value = "";
    });
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("is-dragover");
    });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("is-dragover"));
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("is-dragover");
      enqueuePhotoFiles(e.dataTransfer.files);
    });
    document.addEventListener("paste", (e) => {
      if (!state.isAdmin) return;
      const items = (e.clipboardData && e.clipboardData.items) || [];
      const files = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          const f = items[i].getAsFile();
          if (f) files.push(f);
        }
      }
      if (!files.length) return;
      const retModal = $("returnModal");
      if (retModal && !retModal.hidden) {
        addReturnPhotoFiles(files);
        return;
      }
      enqueuePhotoFiles(files);
    });

    $("photoQueueStrip").addEventListener("click", (e) => {
      const thumb = e.target.closest("[data-q-idx]");
      if (thumb) selectPhotoAt(Number(thumb.dataset.qIdx));
    });
    $("btnPrevPhoto").addEventListener("click", () => selectPhotoAt(state.photoIndex - 1));
    $("btnNextPhoto").addEventListener("click", () => selectPhotoAt(state.photoIndex + 1));
    $("btnRotatePhoto").addEventListener("click", () => {
      const entry = state.photoQueue[state.photoIndex];
      if (!entry) return;
      entry.rotateDeg = ((entry.rotateDeg || 0) + 90) % 360;
      selectPhotoAt(state.photoIndex, "rotate");
    });
    $("btnZoomPhoto").addEventListener("click", () => {
      const entry = state.photoQueue[state.photoIndex];
      if (!entry) return;
      entry.zoom = entry.zoom === 1 ? 1.8 : entry.zoom === 1.8 ? 2.5 : 1;
      $("photoPreviewImg").style.transform = `scale(${entry.zoom})`;
    });
    $("btnRescanAi").addEventListener("click", () => selectPhotoAt(state.photoIndex, "ai"));
    $("btnRescanOcr").addEventListener("click", () => selectPhotoAt(state.photoIndex, "ocr"));
    $("btnToggleRawOcr").addEventListener("click", () => {
      $("rawOcrOutput").hidden = !$("rawOcrOutput").hidden;
    });

    // Tạo phiếu tay
    $("btnCreateManualSlip").addEventListener("click", () => {
      state.editorDraft = createEmptyLoan();
      $("slipModalTitle").textContent = "Tạo phiếu mượn hàng mới";
      renderSlipEditor("modalSlipEditorHost", "modal");
      $("slipModal").hidden = false;
    });

    $("btnSaveModalSlip").addEventListener("click", async () => {
      const ok = await commitCurrentDraft();
      if (ok) $("slipModal").hidden = true;
    });

    // Bulk paste
    $("btnApplyBulkItems").addEventListener("click", () => {
      const raw = $("bulkPasteTextarea").value || "";
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) {
        $("bulkModal").hidden = true;
        return;
      }
      readEditorHeaderIntoDraft();
      let added = 0;
      lines.forEach((line) => {
        const parts = line.split(/[\t,;]+|\s{2,}|\s+/).filter(Boolean);
        const msp = parts[0] || "";
        const sl = Math.max(1, Number(parts[1]) || 1);
        const matched = matcher.matchExtractedItem({ msp });
        const p = matched.product;
        state.editorDraft.items.push({
          msp: p ? p.msp : msp,
          ten: p ? p.ten : msp,
          bo: p ? p.bo : "",
          hoaVan: p ? p.hoaVan : "",
          dvt: p ? p.dvt : "Cái",
          cl: p ? p.cl : "L1",
          sl,
          slDaTra: 0,
          ngayTraDong: "",
          ghiChu: ""
        });
        added++;
      });
      $("bulkModal").hidden = true;
      renderSlipEditor(state.editorHostMode === "photo" ? "inlinePhotoEditorHost" : "modalSlipEditorHost", state.editorHostMode);
      showToast(`Đã thêm ${added} dòng vào phiếu`, "is-ok");
    });

    // Actions trên bảng phiếu & thẻ mobile
    async function handleSlipActionClick(e) {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act;
      const id = btn.dataset.id;
      const loan = state.loans.find((l) => l.id === id);
      if (!loan) return;

      if (act === "return") {
        openReturnModal(id);
      } else if (act === "extend") {
        extendLoanDue(id);
      } else if (act === "edit") {
        state.editorDraft = JSON.parse(JSON.stringify(loan));
        if (!String(state.editorDraft.nguoiYeuCau || "").trim()) {
          state.editorDraft.nguoiYeuCau = getDefaultBorrower();
        }
        if (!String(state.editorDraft.nguoiNhan || "").trim()) {
          state.editorDraft.nguoiNhan = state.editorDraft.nguoiYeuCau;
        }
        $("slipModalTitle").textContent = `Chỉnh sửa phiếu ${loan.soPhieu || loan.id}`;
        renderSlipEditor("modalSlipEditorHost", "modal");
        $("slipModal").hidden = false;
      } else if (act === "photo" && loan.photoThumb) {
        openPhotoLightbox(`Ảnh chụp phiếu mượn — ${loan.soPhieu || loan.id}`, [loan.photoThumb], 0);
      } else if (act === "return-photo") {
        const retImgs = getLoanReturnPhotos(loan);
        const startIdx = Number(btn.dataset.photoIdx || 0) || 0;
        openPhotoLightbox(`Ảnh bằng chứng đã trả hàng — ${loan.soPhieu || loan.id}`, retImgs, startIdx);
      } else if (act === "print") {
        printLoanSlip(loan);
      } else if (act === "del") {
        if (!window.confirm(`Xóa phiếu mượn "${loan.soPhieu || loan.id}"?`)) return;
        state.loans = state.loans.filter((x) => x.id !== id);
        renderMainTable();
        try {
          await sync.deleteLoanRemote(id, state.loans);
          showToast("Đã xóa phiếu mượn", "is-ok");
        } catch (err) {
          showToast(`Đã xóa trên máy (${err.message})`, "is-err");
        }
      }
    }
    $("slipsTbody").addEventListener("click", handleSlipActionClick);
    if ($("slipsMobileList")) {
      $("slipsMobileList").addEventListener("click", handleSlipActionClick);
    }

    // Return proof photo upload/camera/preview handlers
    if ($("btnRetTakePhoto") && $("retPhotoCameraInput")) {
      $("btnRetTakePhoto").addEventListener("click", () => $("retPhotoCameraInput").click());
      $("retPhotoCameraInput").addEventListener("change", (e) => {
        addReturnPhotoFiles(e.target.files);
        e.target.value = "";
      });
    }
    if ($("btnRetPickPhoto") && $("retPhotoFileInput")) {
      $("btnRetPickPhoto").addEventListener("click", () => $("retPhotoFileInput").click());
      $("retPhotoFileInput").addEventListener("change", (e) => {
        addReturnPhotoFiles(e.target.files);
        e.target.value = "";
      });
    }
    if ($("retPhotoPreviewList")) {
      $("retPhotoPreviewList").addEventListener("click", (e) => {
        const delBtn = e.target.closest("[data-ret-del]");
        if (delBtn) {
          const idx = Number(delBtn.dataset.retDel);
          state.returningPhotos.splice(idx, 1);
          renderReturnPhotoPreviews();
          return;
        }
        const zoomImg = e.target.closest("[data-ret-zoom]");
        if (zoomImg) {
          const idx = Number(zoomImg.dataset.retZoom) || 0;
          openPhotoLightbox("Ảnh bằng chứng trả hàng vừa tải lên", state.returningPhotos, idx);
        }
      });
    }

    // Return modal buttons
    $("btnReturnAllItems").addEventListener("click", () => {
      const d = $("retDateInput").value || isoToday();
      document.querySelectorAll("[data-ret-qty]").forEach((inp) => {
        inp.value = inp.getAttribute("max") || inp.value;
      });
      document.querySelectorAll("[data-ret-date]").forEach((inp) => {
        inp.value = d;
      });
    });
    $("btnResetReturnZero").addEventListener("click", () => {
      document.querySelectorAll("[data-ret-qty]").forEach((inp) => {
        inp.value = "0";
      });
      document.querySelectorAll("[data-ret-date]").forEach((inp) => {
        inp.value = "";
      });
    });
    $("retDateInput").addEventListener("change", (e) => {
      const newVal = e.target.value;
      const prevVal = e.target.dataset.prevDate || "";
      document.querySelectorAll("[data-ret-date]").forEach((inp) => {
        const idx = inp.getAttribute("data-ret-date");
        const qtyInp = document.querySelector(`[data-ret-qty="${idx}"]`);
        const qtyVal = Number(qtyInp ? qtyInp.value : 0) || 0;
        if (inp.value === prevVal || (!inp.value && qtyVal > 0)) {
          inp.value = newVal;
        }
      });
      e.target.dataset.prevDate = newVal;
    });
    $("btnConfirmReturn").addEventListener("click", confirmReturnModal);

    // Settings modal buttons
    $("btnOpenSettingsModal").addEventListener("click", openSettingsModal);
    $("btnTestAndSaveGas").addEventListener("click", async () => {
      const url = $("cfgGasUrlInput").value.trim();
      const fb = $("cfgGasFeedback");
      fb.hidden = false;
      fb.className = "feedback-msg";
      fb.textContent = "Đang kiểm tra kết nối...";
      try {
        sync.setAppsScriptUrl(url);
        const ping = await sync.pingConnection(url);
        fb.className = "feedback-msg is-ok";
        fb.textContent = `Kết nối thành công tới "${ping.spreadsheetName}" (Tab PhieuMuonHang: ${ping.loanCount || 0} phiếu).`;
        await refreshFromSheet(false);
      } catch (err) {
        fb.className = "feedback-msg is-err";
        fb.textContent = "Lỗi kết nối: " + err.message;
      }
    });

    $("btnSaveGeminiLocal").addEventListener("click", () => {
      const key = $("cfgGeminiKeyInput").value.trim();
      sync.setLocalGeminiKey(key);
      const fb = $("cfgGeminiFeedback");
      fb.hidden = false;
      fb.className = "feedback-msg is-ok";
      fb.textContent = key ? "Đã lưu Gemini API Key trên trình duyệt này." : "Đã xóa Gemini API Key khỏi máy này.";
    });

    $("btnSaveGeminiSheet").addEventListener("click", async () => {
      const key = $("cfgGeminiKeyInput").value.trim();
      const fb = $("cfgGeminiFeedback");
      fb.hidden = false;
      fb.className = "feedback-msg";
      fb.textContent = "Đang lưu Gemini API Key vào tab CauHinh trên Google Sheet...";
      try {
        sync.setLocalGeminiKey(key);
        await sync.saveGeminiKeyRemote(key);
        fb.className = "feedback-msg is-ok";
        fb.textContent = "Đã lưu Gemini API Key vào Sheet CauHinh cho cả nhóm dùng chung.";
      } catch (err) {
        fb.className = "feedback-msg is-err";
        fb.textContent = "Lưu vào Sheet thất bại (key vẫn đã được lưu trên máy này): " + err.message;
      }
    });

    $("btnCopyUnifiedGas").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("cfgGasCodeBox").value || "");
        showToast("Đã sao chép mã Code.gs hợp nhất", "is-ok");
      } catch {
        $("cfgGasCodeBox").select();
        document.execCommand("copy");
        showToast("Đã sao chép mã Code.gs hợp nhất", "is-ok");
      }
    });

    $("btnAdminLogout").addEventListener("click", () => {
      sync.adminLogout();
      showAdminGate();
      showToast("Đã thoát chế độ Admin");
    });

    // Đóng modal chung
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = $(btn.dataset.closeModal);
        if (target) target.hidden = true;
      });
    });
    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => {
        if (e.target === bd) bd.hidden = true;
      });
    });
  }

  function showAdminGate(errorMsg = "") {
    state.isAdmin = false;
    state.loans = [];
    const slipsTbody = $("slipsTbody");
    const skuTbody = $("skuSummaryTbody");
    if (slipsTbody) slipsTbody.innerHTML = "";
    if (skuTbody) skuTbody.innerHTML = "";

    ["slipModal", "returnModal", "bulkModal", "settingsModal", "photoLightboxModal"].forEach((id) => {
      const m = $(id);
      if (m) m.hidden = true;
    });

    const header = $("appHeader");
    const workspace = $("appWorkspace");
    const gate = $("adminGateScreen");
    if (header) header.hidden = true;
    if (workspace) workspace.hidden = true;
    if (gate) gate.hidden = false;

    const pwd = $("adminGatePassword");
    if (pwd) pwd.value = "";
    const errEl = $("adminGateError");
    if (errEl) {
      if (errorMsg) {
        errEl.textContent = errorMsg;
        errEl.hidden = false;
      } else {
        errEl.textContent = "";
        errEl.hidden = true;
      }
    }
    if (pwd) setTimeout(() => pwd.focus(), 40);
  }

  async function unlockAdminWorkspace() {
    state.isAdmin = true;
    const gate = $("adminGateScreen");
    const header = $("appHeader");
    const workspace = $("appWorkspace");
    if (gate) gate.hidden = true;
    if (header) header.hidden = false;
    if (workspace) workspace.hidden = false;

    if (!state.eventsBound) {
      bindGlobalEvents();
      state.eventsBound = true;
    }

    const cached = await sync.readLocalState();
    if (cached && Array.isArray(cached.loans)) {
      state.loans = cached.loans;
    }
    renderMainTable();
    await refreshFromSheet(false);
  }

  function bindAdminGateEvents() {
    const form = $("adminGateForm");
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pwdInput = $("adminGatePassword");
      const errEl = $("adminGateError");
      const btn = $("btnAdminGateSubmit");
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = "Đang xác thực...";
      try {
        await sync.adminLogin(pwdInput.value);
        await unlockAdminWorkspace();
      } catch (err) {
        errEl.textContent = (err && err.message) || "Mật khẩu Admin không đúng";
        errEl.hidden = false;
        pwdInput.focus();
        pwdInput.select();
      } finally {
        btn.disabled = false;
        btn.textContent = "Đăng nhập Admin";
      }
    });
  }

  async function init() {
    bindAdminGateEvents();
    if (sync.isAdminLoggedIn()) {
      await unlockAdminWorkspace();
      return;
    }
    showAdminGate();
  }

  document.addEventListener("DOMContentLoaded", () => {
    init();
    document.addEventListener("keydown", (e) => {
      if (document.querySelector(".modal-backdrop:not([hidden])")) return;
      const isCmdK = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k";
      const tag = (e.target && e.target.tagName) || "";
      const isEditable =
        tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable);
      const isSlash = !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === "/";
      if (!isCmdK && !isSlash) return;
      const s = document.getElementById("loanSearchInput");
      if (s && !s.closest("[hidden]")) {
        e.preventDefault();
        if (isSlash) {
          const ac = new AbortController();
          s.addEventListener("beforeinput", (ev) => { if (ev.data === "/") ev.preventDefault(); }, { signal: ac.signal });
          setTimeout(() => ac.abort(), 80);
        }
        s.focus();
        s.select();
      }
    });
  });
})();
