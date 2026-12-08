(function () {
  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtInt(n) {
    const num = Math.round(Number(n) || 0);
    return num.toLocaleString("en-US");
  }

  function fmtMoney(n) {
    const num = Math.round(Number(n) || 0);
    return num.toLocaleString("en-US");
  }

  function fmtPercent(n) {
    const num = Number(n) || 0;
    const rounded = Number(num.toFixed(2));
    return `${rounded}%`;
  }

  function formatDmy(isoDate) {
    if (!isoDate) return "";
    const parts = String(isoDate).split("-");
    if (parts.length !== 3) return isoDate;
    return `${parts[2].padStart(2, "0")}/${parts[1].padStart(2, "0")}/${parts[0]}`;
  }

  function extractDateParts(isoDate) {
    const parts = String(isoDate || "").split("-");
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      return {
        dd: parts[2].padStart(2, "0"),
        mm: parts[1].padStart(2, "0"),
        yyyy: parts[0]
      };
    }
    const now = new Date();
    return {
      dd: String(now.getDate()).padStart(2, "0"),
      mm: String(now.getMonth() + 1).padStart(2, "0"),
      yyyy: String(now.getFullYear())
    };
  }

  function getImageUrl(msp, template) {
    const tpl = template || window.APP_CONFIG.IMAGE_URL_TEMPLATE;
    return tpl.replace(/\{MSP\}/gi, encodeURIComponent(String(msp || "").trim()));
  }

  function computeTotals(items, vatPercent) {
    let totalQty = 0;
    let subtotal = 0;
    const rows = (items || []).map((item, idx) => {
      const sl = Math.max(0, Number(item.sl) || 0);
      const giaLe = Math.max(0, Number(item.giaLe) || 0);
      const giaBan = Math.max(0, Number(item.giaBan) || 0);
      const hasCk = item.ck != null && item.ck !== "" && !Number.isNaN(Number(item.ck));
      const ck = hasCk
        ? Number(item.ck)
        : (giaLe > 0 ? Number(((1 - giaBan / giaLe) * 100).toFixed(2)) : 0);
      const thanhTien = Math.round(sl * giaBan);
      totalQty += sl;
      subtotal += thanhTien;
      return Object.assign({}, item, {
        stt: idx + 1,
        sl,
        giaLe,
        ck,
        giaBan,
        thanhTien
      });
    });
    const vatRate = Number(vatPercent != null ? vatPercent : 8);
    const vatAmount = Math.round((subtotal * vatRate) / 100);
    const grandTotal = subtotal + vatAmount;
    return { rows, totalQty, subtotal, vatRate, vatAmount, grandTotal };
  }

  function buildQuotationHTML(quote, settings) {
    const s = Object.assign({}, window.APP_CONFIG.DEFAULT_SETTINGS, settings || {});
    const totals = computeTotals(quote.items, quote.vatPercent != null ? quote.vatPercent : s.vat_percent);
    const headerImgSrc = window.MINHLONG_HEADER_DATA_URI || "";
    const dateParts = extractDateParts(quote.ngayBg);
    const dateText = formatDmy(quote.ngayBg);
    const validUntilText = formatDmy(quote.hieuLucDen);
    const greetingTarget = quote.tenKhachHang || quote.nguoiLienHe || "";
    const contactWithTel = [quote.nguoiLienHe, quote.telKh].map((v) => String(v || "").trim()).filter(Boolean).join(" - ");
    const imageTemplate = s.image_url_template || window.APP_CONFIG.IMAGE_URL_TEMPLATE;
    const showDiscount = !quote.hideDiscount;
    const totalCols = showDiscount ? 12 : 11;
    const rightSummaryColspan = showDiscount ? 4 : 3;

    const itemRowsHtml = totals.rows.length
      ? totals.rows
          .map((row) => {
            const imgSrc = row.customImage || (row.msp ? getImageUrl(row.msp, imageTemplate) : "");
            const thanhTienCell = row.sl === 0 || row.thanhTien === 0 ? "-" : fmtMoney(row.thanhTien);
            const ckCell = showDiscount ? `\n            <td class="col-ck">${fmtPercent(row.ck)}</td>` : "";
            return `
          <tr class="item-row">
            <td class="col-stt">${row.stt}</td>
            <td class="col-msp">${escapeHtml(row.msp)}</td>
            <td class="col-ten">${escapeHtml(row.ten)}</td>
            <td class="col-bo">${escapeHtml(row.bo)}</td>
            <td class="col-hv">${escapeHtml(row.hoaVan)}</td>
            <td class="col-dvt">${escapeHtml(row.dvt)}</td>
            <td class="col-sl">${fmtInt(row.sl)}</td>
            <td class="col-img">${
              imgSrc
                ? `<img src="${escapeHtml(imgSrc)}" referrerpolicy="no-referrer" alt="${escapeHtml(row.msp)}" onerror="this.style.display='none'">`
                : ""
            }</td>
            <td class="col-num">${fmtMoney(row.giaLe)}</td>${ckCell}
            <td class="col-num">${fmtMoney(row.giaBan)}</td>
            <td class="col-num">${thanhTienCell}</td>
          </tr>`;
          })
          .join("\n")
      : `
          <tr class="item-row">
            <td colspan="${totalCols}" style="text-align:center;color:#666;padding:18px;">Chưa có sản phẩm trong báo giá</td>
          </tr>`;

    const ghiChuText = quote.ghiChu != null ? quote.ghiChu : `Giá trên đã bao gồm VAT (${totals.vatRate}%).`;
    const ptttTitle = quote.ptttTitle != null ? quote.ptttTitle : s.pttt_title;
    const ptttLine1 = quote.ptttLine1 != null ? quote.ptttLine1 : s.pttt_line1;
    const ptttLine2 = quote.ptttLine2 != null ? quote.ptttLine2 : s.pttt_line2;
    const tkTen = quote.tkTen != null ? quote.tkTen : s.tk_ten;
    const tkSo = quote.tkSo != null ? quote.tkSo : s.tk_so;
    const diaDiemGiaoHang = quote.diaDiemGiaoHang != null ? quote.diaDiemGiaoHang : s.dia_diem_giao_hang;
    const diaDanhKy = quote.diaDanhKy != null ? quote.diaDanhKy : s.dia_danh_ky;

    return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bảng Báo Giá - ${escapeHtml(quote.tenKhachHang || quote.soBg || "Minh Long I")}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px 0;
      background: #eef1f5;
      font-family: Verdana, Geneva, Tahoma, sans-serif;
      color: #000;
      font-size: 9pt;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }
    .page-wrap {
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      padding: 10mm 12mm 14mm 12mm;
      background: #fff;
      box-shadow: 0 2px 14px rgba(0, 0, 0, 0.12);
    }
    .banner {
      text-align: center;
      margin-bottom: 4px;
    }
    .banner img {
      width: 100%;
      max-width: 685px;
      height: auto;
      display: block;
      margin: 0 auto;
    }
    .doc-title {
      text-align: center;
      font-size: 15pt;
      font-weight: bold;
      color: #1b365d;
      margin: 8px 0 10px 0;
      letter-spacing: 0.8px;
    }
    .info-box {
      width: 100%;
      border: 1.25pt solid #000;
      border-collapse: collapse;
      margin-bottom: 9px;
      font-size: 8.5pt;
    }
    .info-box td {
      padding: 3.5px 8px;
      vertical-align: top;
      border: none;
    }
    .info-label {
      width: 122px;
      white-space: nowrap;
      font-weight: bold;
    }
    .info-label-right {
      width: 90px;
      white-space: nowrap;
      font-weight: bold;
    }
    .greeting {
      font-size: 8.5pt;
      margin: 7px 0 9px 0;
      line-height: 1.45;
    }
    .quote-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
      font-variant-numeric: tabular-nums;
      border: 1.25pt solid #000;
    }
    .quote-table thead {
      display: table-header-group;
    }
    .quote-table th,
    .quote-table td {
      border: 0.75pt solid #222;
      padding: 5px 5px;
      vertical-align: middle;
    }
    .quote-table thead th {
      background: #b4c6e7;
      color: #000;
      font-weight: bold;
      font-size: 8pt;
      text-align: center;
      line-height: 1.28;
      padding: 6px 4px;
    }
    .item-row {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .col-stt { width: 26px; text-align: center; }
    .col-msp { width: 72px; text-align: left; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .col-ten { min-width: 104px; text-align: left; }
    .col-bo { width: 60px; text-align: center; }
    .col-hv { width: 58px; text-align: center; }
    .col-dvt { width: 32px; text-align: center; }
    .col-sl { width: 30px; text-align: center; }
    .col-img { width: 76px; text-align: center; padding: 3px; }
    .col-img img {
      max-width: 70px;
      max-height: 60px;
      width: auto;
      height: auto;
      object-fit: contain;
      display: block;
      margin: 0 auto;
    }
    .col-ck { width: 38px; text-align: center; white-space: nowrap; }
    .col-num { width: 62px; text-align: right; white-space: nowrap; }
    .summary-label {
      text-align: right;
      font-weight: bold;
      padding: 5px 6px;
    }
    .summary-val {
      text-align: right;
      font-weight: bold;
      padding: 5px 5px;
      white-space: nowrap;
    }
    .summary-qty {
      text-align: center;
      font-weight: bold;
    }
    .no-border {
      border: none !important;
      background: transparent !important;
    }
    .highlight-yellow {
      background: #ffff00 !important;
    }
    .terms-block {
      margin-top: 16px;
      font-size: 8.5pt;
      line-height: 1.5;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .terms-section {
      margin-bottom: 10px;
    }
    .indent {
      padding-left: 26px;
    }
    .bank-block {
      color: #c00000;
      margin-bottom: 8px;
    }
    .sign-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
      font-size: 8.5pt;
    }
    .sign-table td {
      border: none;
      vertical-align: top;
      padding: 0 0 36px 0;
    }
    @media print {
      @page {
        size: A4 portrait;
        margin: 10mm 10mm;
      }
      body {
        margin: 0;
        padding: 0;
        background: #fff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .page-wrap {
        width: 100%;
        min-height: auto;
        padding: 0;
        margin: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <div class="page-wrap">
    <div class="banner">
      ${headerImgSrc ? `<img src="${headerImgSrc}" alt="CÔNG TY TNHH MINH LONG I">` : `<div style="font-weight:bold;color:#1b4f9c;font-size:14pt;">CÔNG TY TNHH MINH LONG I</div>`}
    </div>

    <div class="doc-title">BẢNG BÁO GIÁ</div>

    <table class="info-box">
      <tr>
        <td class="info-label">Số BG:</td>
        <td style="width: 42%;">${escapeHtml(quote.soBg)}</td>
        <td class="info-label-right">Ngày:</td>
        <td>${escapeHtml(dateText)}</td>
      </tr>
      <tr>
        <td class="info-label">Tên khách hàng:</td>
        <td>${escapeHtml(quote.tenKhachHang)}</td>
        <td class="info-label-right">Tên NVKD:</td>
        <td>${escapeHtml(quote.tenNvkd)}</td>
      </tr>
      <tr>
        <td class="info-label">Địa chỉ:</td>
        <td>${escapeHtml(quote.diaChi)}</td>
        <td class="info-label-right">Tel:</td>
        <td>${escapeHtml(quote.telNvkd)}</td>
      </tr>
      <tr>
        <td class="info-label">Người liên hệ:</td>
        <td>${escapeHtml(contactWithTel)}</td>
        <td class="info-label-right">Email:</td>
        <td>${escapeHtml(quote.emailNvkd)}</td>
      </tr>
    </table>

    <div class="greeting">
      <div><strong>Kính gửi:</strong> ${escapeHtml(greetingTarget)};</div>
      <div>Rất cám ơn sự quan tâm của Quý khách đến sản phẩm của Công ty chúng tôi.</div>
      <div>Theo yêu cầu của Quý khách, chúng tôi xin gửi bảng chào giá các sản phẩm sứ theo chi tiết như sau:</div>
    </div>

    <table class="quote-table">
      <thead>
        <tr>
          <th class="col-stt">STT</th>
          <th class="col-msp">MÃ HÀNG</th>
          <th class="col-ten">TÊN HÀNG</th>
          <th class="col-bo">BỘ</th>
          <th class="col-hv">HOA VĂN</th>
          <th class="col-dvt">ĐVT</th>
          <th class="col-sl">SL</th>
          <th class="col-img">Hình Ảnh</th>
          <th class="col-num">GIÁ LẺ<br>(-VAT)</th>${showDiscount ? '\n          <th class="col-ck">CK</th>' : ""}
          <th class="col-num">GIÁ BÁN<br>(-VAT)</th>
          <th class="col-num">THÀNH TIỀN<br>(-VAT)</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml}
        <tr>
          <td colspan="6" class="summary-label">SỐ LƯỢNG</td>
          <td class="summary-qty">${fmtInt(totals.totalQty)}</td>
          <td colspan="${rightSummaryColspan}" class="summary-label">TỔNG TIỀN (-VAT)</td>
          <td class="summary-val">${fmtMoney(totals.subtotal)}</td>
        </tr>
        <tr>
          <td colspan="7" class="no-border"></td>
          <td colspan="${rightSummaryColspan}" class="summary-label">VAT ${totals.vatRate}%</td>
          <td class="summary-val">${fmtMoney(totals.vatAmount)}</td>
        </tr>
        <tr>
          <td colspan="7" class="no-border"></td>
          <td colspan="${rightSummaryColspan}" class="summary-label highlight-yellow">TỔNG TIỀN THANH TOÁN</td>
          <td class="summary-val highlight-yellow">${fmtMoney(totals.grandTotal)}</td>
        </tr>
      </tbody>
    </table>

    <div class="terms-block">
      <div class="terms-section">
        <div><strong><em><u>Ghi chú:</u></em></strong></div>
        <div class="indent"><em>${escapeHtml(ghiChuText)}</em></div>
      </div>

      <div class="terms-section">
        <div><strong><em><u>Phương thức thanh toán:</u></em></strong> ${escapeHtml(ptttTitle)}</div>
        ${ptttLine1 ? `<div class="indent">${escapeHtml(ptttLine1)}</div>` : ""}
        ${ptttLine2 ? `<div class="indent">${escapeHtml(ptttLine2)}</div>` : ""}
      </div>

      <div class="bank-block">
        <div><strong><em><u>Thông tin chuyển khoản:</u></em></strong></div>
        ${tkTen ? `<div>- Tên tài khoản: ${escapeHtml(tkTen)}</div>` : ""}
        ${tkSo ? `<div>- Số tài khoản : ${escapeHtml(tkSo)}</div>` : ""}
      </div>

      <div style="margin-bottom: 4px;">
        <strong><em><u>Địa điểm giao hàng:</u></em></strong> ${escapeHtml(diaDiemGiaoHang)}
      </div>

      <div style="margin-bottom: 4px;">
        <strong><em>Báo giá có hiệu lực đến ngày</em></strong>
        <span style="display:inline-block; min-width:90px;"></span>
        <strong>${escapeHtml(validUntilText)}</strong>
      </div>

      <table class="sign-table">
        <tr>
          <td style="width: 55%;">
            <div>Trân trọng,</div>
          </td>
          <td style="width: 45%; text-align: right;">
            ${escapeHtml(diaDanhKy)}, Ngày ${escapeHtml(dateParts.dd)} tháng ${escapeHtml(dateParts.mm)} năm ${escapeHtml(dateParts.yyyy)}
          </td>
        </tr>
      </table>
    </div>
  </div>
</body>
</html>`;
  }

  window.QuotationTemplate = {
    computeTotals,
    buildQuotationHTML,
    getImageUrl,
    fmtMoney,
    fmtInt,
    formatDmy
  };
})();
