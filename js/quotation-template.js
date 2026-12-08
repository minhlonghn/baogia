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

  const BO_PRETTY_MAP = {
    CAME: "Camellia",
    CAMELLIA: "Camellia",
    "MAUDON IFP": "Mẫu Đơn",
    MAUDON: "Mẫu Đơn",
    JAS: "Jasmine",
    JASMINE: "Jasmine",
    ANNA: "Anna",
    DAISY: "Daisy",
    TULIP: "Tulip",
    LOTUS: "Sen",
    SEN: "Sen",
    HCUNG: "Hoàng Cung",
    "HEALTHY COOK": "Dưỡng Sinh",
    BINHHOA: "",
    "MISC-ASSORTMENT": "",
    MISC: ""
  };

  const HOAVAN_PRETTY_MAP = {
    VCV: "Chỉ vàng",
    CBK: "Chỉ bạch kim",
    VCBK: "Chỉ bạch kim",
    TRG: "Trắng"
  };

  function composeB2bProductName(item) {
    if (!item) return "";
    const explicit = String(item.tenB2b || "").trim();
    if (explicit) return explicit;

    const ten = String(item.ten || "").trim();
    const rawBo = String(item.bo || "").trim();
    const rawHv = String(item.hoaVan || "").trim();

    const boUpper = rawBo.toUpperCase();
    const prettyBo = Object.prototype.hasOwnProperty.call(BO_PRETTY_MAP, boUpper)
      ? BO_PRETTY_MAP[boUpper]
      : rawBo;

    const hvUpper = rawHv.toUpperCase();
    const prettyHv = Object.prototype.hasOwnProperty.call(HOAVAN_PRETTY_MAP, hvUpper)
      ? HOAVAN_PRETTY_MAP[hvUpper]
      : rawHv;

    const parts = [];
    if (ten) parts.push(ten);
    if (prettyBo && !ten.toLowerCase().includes(prettyBo.toLowerCase())) {
      parts.push(prettyBo);
    }
    if (prettyHv && !ten.toLowerCase().includes(prettyHv.toLowerCase())) {
      parts.push(prettyHv);
    }
    return parts.join(" - ");
  }

  function computeTotals(items, vatPercent, quoteOrOpts) {
    const opts = quoteOrOpts && typeof quoteOrOpts === "object" ? quoteOrOpts : {};
    const isB2b = opts.quoteType === "b2b";
    const vatRate = Number(vatPercent != null ? vatPercent : 8);

    let totalQty = 0;
    let itemsSubtotal = 0;

    const rows = (items || []).map((item, idx) => {
      const sl = Math.max(0, Number(item.sl) || 0);
      const giaLe = Math.max(0, Number(item.giaLe) || 0);
      const giaLeCoVat = Math.round(giaLe * (1 + vatRate / 100));
      const giaBan = Math.max(0, Number(item.giaBan) || 0);
      const hasCk = item.ck != null && item.ck !== "" && !Number.isNaN(Number(item.ck));
      const ck = hasCk
        ? Number(item.ck)
        : (giaLe > 0 ? Number(((1 - giaBan / giaLe) * 100).toFixed(2)) : 0);

      const giaIn = isB2b ? Math.max(0, Math.round(Number(item.giaIn) || 0)) : 0;
      const giaHop = isB2b ? Math.max(0, Math.round(Number(item.giaHop) || 0)) : 0;
      const giaTui = isB2b ? Math.max(0, Math.round(Number(item.giaTui) || 0)) : 0;
      const donGiaB2b = giaBan + giaIn + giaHop + giaTui;
      const effectiveUnit = isB2b ? donGiaB2b : giaBan;

      const thanhTien = Math.round(sl * effectiveUnit);
      const tongCongCoVat = Math.round(thanhTien * (1 + vatRate / 100));

      totalQty += sl;
      itemsSubtotal += thanhTien;

      return Object.assign({}, item, {
        stt: idx + 1,
        tenB2bDisplay: composeB2bProductName(item),
        sl,
        giaLe,
        giaLeCoVat,
        ck,
        giaBan,
        giaIn,
        giaHop,
        giaTui,
        donGiaB2b,
        thanhTien,
        tongCongCoVat
      });
    });

    const hasGiaIn = rows.some((r) => r.giaIn > 0);
    const hasGiaHop = rows.some((r) => r.giaHop > 0);
    const hasGiaTui = rows.some((r) => r.giaTui > 0);
    const showGiaIn = isB2b && (hasGiaIn || (!hasGiaHop && !hasGiaTui));
    const showGiaHop = isB2b && hasGiaHop;
    const showGiaTui = isB2b && hasGiaTui;

    const shippingFee = isB2b ? Math.max(0, Math.round(Number(opts.phiVanChuyen) || 0)) : 0;
    const subtotal = itemsSubtotal + shippingFee;
    const vatAmount = Math.round((subtotal * vatRate) / 100);
    const grandTotal = subtotal + vatAmount;

    return {
      isB2b,
      rows,
      totalQty,
      itemsSubtotal,
      shippingFee,
      subtotal,
      vatRate,
      vatAmount,
      grandTotal,
      showGiaIn,
      showGiaHop,
      showGiaTui
    };
  }

  function renderMultilineNotesHtml(text, italic) {
    const lines = String(text || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return "";
    return lines
      .map((line) => `<div class="indent">${italic ? `<em>${escapeHtml(line)}</em>` : escapeHtml(line)}</div>`)
      .join("\n        ");
  }

  function buildB2bQuotationHTML(quote, s, totals) {
    const headerImgSrc = window.MINHLONG_HEADER_DATA_URI || "";
    const dateParts = extractDateParts(quote.ngayBg);
    const dateText = formatDmy(quote.ngayBg);
    const validUntilText = formatDmy(quote.hieuLucDen);
    const greetingTarget = quote.tenKhachHang || quote.nguoiLienHe || "";
    const contactWithTel = [quote.nguoiLienHe, quote.telKh].map((v) => String(v || "").trim()).filter(Boolean).join(" - ");
    const imageTemplate = s.image_url_template || window.APP_CONFIG.IMAGE_URL_TEMPLATE;

    const showGiaIn = totals.showGiaIn;
    const showGiaHop = totals.showGiaHop;
    const showGiaTui = totals.showGiaTui;
    const subColCount = 2 + (showGiaIn ? 1 : 0) + (showGiaHop ? 1 : 0) + (showGiaTui ? 1 : 0);
    // STT, SẢN PHẨM, HÌNH ẢNH, ĐVT, GIÁ BÁN LẺ + subColCount + SỐ LƯỢNG, THÀNH TIỀN (-VAT), TỔNG CỘNG (+VAT)
    const totalCols = 5 + subColCount + 3;
    const summaryLabelColspan = totalCols - 1;

    const itemRowsHtml = totals.rows.length
      ? totals.rows
          .map((row) => {
            const imgSrc = row.hideImage
              ? ""
              : (row.customImage || (row.msp ? getImageUrl(row.msp, imageTemplate) : ""));
            const thanhTienCell = row.sl === 0 || row.thanhTien === 0 ? "-" : fmtMoney(row.thanhTien);
            const tongCongCell = row.sl === 0 || row.tongCongCoVat === 0 ? "-" : fmtMoney(row.tongCongCoVat);
            return `
          <tr class="item-row">
            <td class="col-stt">${row.stt}</td>
            <td class="col-sp-b2b">${escapeHtml(row.tenB2bDisplay || row.ten || row.msp)}</td>
            <td class="col-img-b2b">${
              imgSrc
                ? `<img src="${escapeHtml(imgSrc)}" referrerpolicy="no-referrer" alt="${escapeHtml(row.tenB2bDisplay || row.msp)}" onerror="this.style.display='none'">`
                : ""
            }</td>
            <td class="col-dvt">${escapeHtml(row.dvt)}</td>
            <td class="col-num">${row.giaLeCoVat > 0 ? fmtMoney(row.giaLeCoVat) : "-"}</td>
            <td class="col-num">${row.giaBan > 0 ? fmtMoney(row.giaBan) : "-"}</td>${
              showGiaIn ? `\n            <td class="col-fee-b2b">${row.giaIn > 0 ? fmtMoney(row.giaIn) : "-"}</td>` : ""
            }${
              showGiaHop ? `\n            <td class="col-fee-b2b">${row.giaHop > 0 ? fmtMoney(row.giaHop) : "-"}</td>` : ""
            }${
              showGiaTui ? `\n            <td class="col-fee-b2b">${row.giaTui > 0 ? fmtMoney(row.giaTui) : "-"}</td>` : ""
            }
            <td class="col-num col-dongia">${row.donGiaB2b > 0 ? fmtMoney(row.donGiaB2b) : "-"}</td>
            <td class="col-sl">${fmtInt(row.sl)}</td>
            <td class="col-tt-b2b">${thanhTienCell}</td>
            <td class="col-tongcong">${tongCongCell}</td>
          </tr>`;
          })
          .join("\n")
      : `
          <tr class="item-row">
            <td colspan="${totalCols}" style="text-align:center;color:#666;padding:18px;">Chưa có sản phẩm trong báo giá B2B</td>
          </tr>`;

    let summaryRowsHtml = "";
    if (quote.b2bOptionsMode) {
      if (totals.shippingFee > 0) {
        summaryRowsHtml = `
        <tr>
          <td colspan="${summaryLabelColspan}" class="summary-label">PHÍ VẬN CHUYỂN DỰ KIẾN (CHƯA VAT) :</td>
          <td class="summary-val">${fmtMoney(totals.shippingFee)}</td>
        </tr>`;
      }
    } else {
      const shippingRows = totals.shippingFee > 0
        ? `
        <tr>
          <td colspan="${summaryLabelColspan}" class="summary-label">TIỀN HÀNG (CHƯA VAT) :</td>
          <td class="summary-val">${fmtMoney(totals.itemsSubtotal)}</td>
        </tr>
        <tr>
          <td colspan="${summaryLabelColspan}" class="summary-label">PHÍ VẬN CHUYỂN (CHƯA VAT) :</td>
          <td class="summary-val">${fmtMoney(totals.shippingFee)}</td>
        </tr>`
        : "";

      summaryRowsHtml = `${shippingRows}
        <tr>
          <td colspan="${summaryLabelColspan}" class="summary-label">THÀNH TIỀN (CHƯA VAT) :</td>
          <td class="summary-val">${fmtMoney(totals.subtotal)}</td>
        </tr>
        <tr>
          <td colspan="${summaryLabelColspan}" class="summary-label">THUẾ VAT ${totals.vatRate}% :</td>
          <td class="summary-val">${fmtMoney(totals.vatAmount)}</td>
        </tr>
        <tr>
          <td colspan="${summaryLabelColspan}" class="summary-label highlight-yellow">TỔNG GIÁ TRỊ THANH TOÁN :</td>
          <td class="summary-val highlight-yellow">${fmtMoney(totals.grandTotal)}</td>
        </tr>`;
    }

    const b2bDef = window.APP_CONFIG.B2B_DEFAULTS || {};
    const ghiChuText = quote.ghiChu != null && quote.ghiChu !== ""
      ? quote.ghiChu
      : (b2bDef.ghi_chu || `- Báo giá trên đã bao gồm chi phí in ấn & VAT (${totals.vatRate}%).`);
    const ptttTitle = quote.ptttTitle != null ? quote.ptttTitle : "";
    const ptttLine1 = quote.ptttLine1 != null ? quote.ptttLine1 : (b2bDef.pttt_line1 || "");
    const ptttLine2 = quote.ptttLine2 != null ? quote.ptttLine2 : (b2bDef.pttt_line2 || "");
    const tkTen = quote.tkTen != null ? quote.tkTen : "";
    const tkSo = quote.tkSo != null ? quote.tkSo : "";
    const diaDiemGiaoHang = quote.diaDiemGiaoHang != null ? quote.diaDiemGiaoHang : "";
    const diaDanhKy = quote.diaDanhKy || b2bDef.dia_danh_ky || "Hà Nội";
    const partnerLabel = quote.tenKhachHang
      ? `Quý khách hàng ${escapeHtml(quote.tenKhachHang)}`
      : "Quý khách hàng";

    const colgroupHtml = `
      <colgroup>
        <col style="width:28px;">
        <col>
        <col style="width:66px;">
        <col style="width:28px;">
        <col style="width:54px;">
        <col style="width:54px;">${showGiaIn ? '\n        <col style="width:52px;">' : ""}${showGiaHop ? '\n        <col style="width:48px;">' : ""}${showGiaTui ? '\n        <col style="width:48px;">' : ""}
        <col style="width:54px;">
        <col style="width:45px;">
        <col style="width:72px;">
        <col style="width:74px;">
      </colgroup>`;

    return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bảng Báo Giá B2B - ${escapeHtml(quote.tenKhachHang || quote.soBg || "Minh Long I")}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px 0;
      background: #eef1f5;
      font-family: Verdana, Geneva, Tahoma, sans-serif;
      color: #000;
      font-size: 8.5pt;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }
    .page-wrap {
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      padding: 10mm 10mm 14mm 10mm;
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
      width: 112px;
      white-space: nowrap;
      font-weight: bold;
    }
    .info-label-right {
      width: 68px;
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
      table-layout: fixed;
      border-collapse: collapse;
      font-size: 7pt;
      font-variant-numeric: tabular-nums;
      border: 1.25pt solid #000;
    }
    .quote-table thead {
      display: table-header-group;
    }
    .quote-table th,
    .quote-table td {
      border: 0.75pt solid #222;
      padding: 4px 3px;
      vertical-align: middle;
      overflow-wrap: break-word;
    }
    .quote-table thead th {
      background: #b4c6e7;
      color: #000;
      font-weight: bold;
      font-size: 7pt;
      text-align: center;
      line-height: 1.22;
      padding: 4.5px 2.5px;
    }
    .item-row {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .col-stt { width: 24px; text-align: center; }
    .col-sp-b2b { width: auto; text-align: left; padding-left: 5px !important; padding-right: 5px !important; }
    .col-img-b2b { width: 68px; text-align: center; padding: 3px; }
    .col-img-b2b img {
      max-width: 62px;
      max-height: 58px;
      width: auto;
      height: auto;
      object-fit: contain;
      display: block;
      margin: 0 auto;
    }
    .col-dvt { width: 28px; text-align: center; }
    .col-sl { width: 38px; text-align: center; font-weight: bold; }
    .col-num { width: 54px; text-align: right; white-space: nowrap; }
    .col-fee-b2b { width: 48px; text-align: right; white-space: nowrap; }
    .col-dongia { width: 54px; font-weight: bold; }
    .col-tt-b2b { width: 66px; text-align: right; white-space: nowrap; }
    .col-tongcong { width: 70px; text-align: right; white-space: nowrap; font-weight: bold; }
    .summary-label {
      text-align: right;
      font-weight: bold;
      padding: 5px 8px;
    }
    .summary-val {
      text-align: right;
      font-weight: bold;
      padding: 5px 5px;
      white-space: nowrap;
    }
    .highlight-yellow {
      background: #ffff00 !important;
    }
    .terms-block {
      margin-top: 14px;
      font-size: 8.5pt;
      line-height: 1.5;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .terms-section {
      margin-bottom: 8px;
    }
    .indent {
      padding-left: 16px;
    }
    .bank-block {
      color: #c00000;
      margin-bottom: 8px;
    }
    .closing-line {
      margin: 8px 0 6px 0;
    }
    .sign-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 8px;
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
        margin: 9mm 9mm;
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
        <td style="width: 44%;">${escapeHtml(quote.soBg)}</td>
        <td class="info-label-right">QLKH:</td>
        <td>${escapeHtml(quote.tenNvkd)}</td>
      </tr>
      <tr>
        <td class="info-label">Khách hàng:</td>
        <td>${escapeHtml(quote.tenKhachHang)}</td>
        <td class="info-label-right">Tel:</td>
        <td>${escapeHtml(quote.telNvkd)}</td>
      </tr>
      <tr>
        <td class="info-label">Người liên hệ:</td>
        <td>${escapeHtml(contactWithTel)}</td>
        <td class="info-label-right">Email:</td>
        <td>${escapeHtml(quote.emailNvkd)}</td>
      </tr>
      <tr>
        <td class="info-label">Địa chỉ:</td>
        <td>${escapeHtml(quote.diaChi)}</td>
        <td class="info-label-right">Ngày:</td>
        <td>${escapeHtml(dateText)}</td>
      </tr>
    </table>

    <div class="greeting">
      <div><strong>Kính gửi:</strong> ${escapeHtml(greetingTarget)};</div>
      <div>Cảm ơn sự quan tâm của Quý khách đến sản phẩm của Công ty chúng tôi.</div>
      <div>Theo yêu cầu của Quý khách, chúng tôi xin gửi bảng chào giá các sản phẩm theo chi tiết như sau:</div>
    </div>

    <table class="quote-table">${colgroupHtml}
      <thead>
        <tr>
          <th rowspan="2" class="col-stt">STT</th>
          <th rowspan="2" class="col-sp-b2b">SẢN PHẨM</th>
          <th rowspan="2" class="col-img-b2b">HÌNH ẢNH</th>
          <th rowspan="2" class="col-dvt">ĐVT</th>
          <th rowspan="2" class="col-num">GIÁ<br>BÁN LẺ</th>
          <th colspan="${subColCount}">GIÁ BÁN (-VAT)</th>
          <th rowspan="2" class="col-sl">SỐ<br>LƯỢNG</th>
          <th rowspan="2" class="col-tt-b2b">THÀNH TIỀN<br>(-VAT)</th>
          <th rowspan="2" class="col-tongcong">TỔNG CỘNG<br>(+VAT)</th>
        </tr>
        <tr>
          <th class="col-num">GIÁ BÁN<br>(-VAT)</th>${
            showGiaIn ? '\n          <th class="col-fee-b2b">PHÍ IN<br>(Dự kiến)</th>' : ""
          }${
            showGiaHop ? '\n          <th class="col-fee-b2b">LÀM<br>HỘP</th>' : ""
          }${
            showGiaTui ? '\n          <th class="col-fee-b2b">LÀM<br>TÚI</th>' : ""
          }
          <th class="col-num col-dongia">ĐƠN<br>GIÁ</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml}
        ${summaryRowsHtml}
      </tbody>
    </table>

    <div class="terms-block">
      <div class="terms-section">
        <div><strong><u>GHI CHÚ:</u></strong></div>
        ${renderMultilineNotesHtml(ghiChuText, false)}
      </div>

      <div class="terms-section">
        <div><strong><u>Phương thức thanh toán:</u></strong> ${escapeHtml(ptttTitle)}</div>
        ${ptttLine1 ? `<div class="indent">${escapeHtml(ptttLine1)}</div>` : ""}
        ${ptttLine2 ? `<div class="indent">${escapeHtml(ptttLine2)}</div>` : ""}
      </div>

      ${
        tkTen || tkSo
          ? `<div class="bank-block">
        <div><strong><em><u>Thông tin chuyển khoản:</u></em></strong></div>
        ${tkTen ? `<div>- Tên tài khoản: ${escapeHtml(tkTen)}</div>` : ""}
        ${tkSo ? `<div>- Số tài khoản : ${escapeHtml(tkSo)}</div>` : ""}
      </div>`
          : ""
      }

      ${
        diaDiemGiaoHang
          ? `<div style="margin-bottom: 4px;">
        <strong><u>Địa điểm giao hàng:</u></strong> ${escapeHtml(diaDiemGiaoHang)}
      </div>`
          : ""
      }

      <div style="margin-bottom: 4px;">
        <strong>Báo giá có hiệu lực đến ngày :</strong>
        <span style="display:inline-block; min-width:16px;"></span>
        <strong>${escapeHtml(validUntilText)}</strong>
      </div>

      <div class="closing-line">
        Rất hi vọng được hợp tác với ${partnerLabel}, mọi thắc mắc vui lòng liên hệ với nhân viên phụ trách.
      </div>

      <table class="sign-table">
        <tr>
          <td style="width: 50%;">
            <div><strong>Trân trọng,</strong></div>
          </td>
          <td style="width: 50%; text-align: center;">
            <div><em>${escapeHtml(diaDanhKy)}, ngày ${escapeHtml(dateParts.dd)} tháng ${escapeHtml(dateParts.mm)} năm ${escapeHtml(dateParts.yyyy)}</em></div>
            <div style="font-weight: bold; margin-top: 3px;">Phòng Kinh Doanh</div>
          </td>
        </tr>
      </table>
    </div>
  </div>
</body>
</html>`;
  }

  function buildQuotationHTML(quote, settings) {
    const s = Object.assign({}, window.APP_CONFIG.DEFAULT_SETTINGS, settings || {});
    const totals = computeTotals(
      quote.items,
      quote.vatPercent != null ? quote.vatPercent : s.vat_percent,
      quote
    );

    if (quote.quoteType === "b2b") {
      return buildB2bQuotationHTML(quote, s, totals);
    }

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
            const imgSrc = row.hideImage
              ? ""
              : (row.customImage || (row.msp ? getImageUrl(row.msp, imageTemplate) : ""));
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
        ${renderMultilineNotesHtml(ghiChuText, true)}
      </div>

      <div class="terms-section">
        <div><strong><em><u>Phương thức thanh toán:</u></em></strong> ${escapeHtml(ptttTitle)}</div>
        ${ptttLine1 ? `<div class="indent">${escapeHtml(ptttLine1)}</div>` : ""}
        ${ptttLine2 ? `<div class="indent">${escapeHtml(ptttLine2)}</div>` : ""}
      </div>

      ${
        tkTen || tkSo
          ? `<div class="bank-block">
        <div><strong><em><u>Thông tin chuyển khoản:</u></em></strong></div>
        ${tkTen ? `<div>- Tên tài khoản: ${escapeHtml(tkTen)}</div>` : ""}
        ${tkSo ? `<div>- Số tài khoản : ${escapeHtml(tkSo)}</div>` : ""}
      </div>`
          : ""
      }

      ${
        diaDiemGiaoHang
          ? `<div style="margin-bottom: 4px;">
        <strong><em><u>Địa điểm giao hàng:</u></em></strong> ${escapeHtml(diaDiemGiaoHang)}
      </div>`
          : ""
      }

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
    composeB2bProductName,
    buildQuotationHTML,
    getImageUrl,
    fmtMoney,
    fmtInt,
    formatDmy
  };
})();
