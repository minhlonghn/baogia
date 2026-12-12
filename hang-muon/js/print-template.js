(function () {
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtDmy(iso) {
    if (!iso) return "";
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso).trim());
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
  }

  function fmtDateParts(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "").trim());
    if (m) return { dd: m[3], mm: m[2], yyyy: m[1] };
    return { dd: "...", mm: "...", yyyy: "..." };
  }

  function buildPrintHtml(loan, logoSrc) {
    const items = Array.isArray(loan.items) ? loan.items : [];
    const dp = fmtDateParts(loan.ngayMuon);
    const totalCols = 11;

    const rowsHtml = items.length
      ? items
          .map((it, idx) => {
            const returnDate = it.ngayTraDong
              ? fmtDmy(it.ngayTraDong)
              : loan.ngayTraThucTe
              ? fmtDmy(loan.ngayTraThucTe)
              : "";
            const itemNote = it.ghiChu || (it.slDaTra > 0 && it.slDaTra < it.sl ? `Đã trả ${it.slDaTra}/${it.sl}` : "");
            return `
        <tr>
          <td class="c-center">${idx + 1}</td>
          <td class="c-center">${esc(it.msp)}</td>
          <td class="c-left">${esc(it.ten)}</td>
          <td class="c-center">${esc(it.bo)}</td>
          <td class="c-center">${esc(it.hoaVan)}</td>
          <td class="c-center">${esc(it.cl || "L1")}</td>
          <td class="c-center c-bold">${esc(it.sl)}</td>
          <td class="c-center">${esc(idx === 0 ? loan.mucDichMuon || "Mượn mẫu" : '"')}</td>
          <td class="c-center">${idx === 0 ? esc(fmtDmy(loan.ngayDuKienTra)) : ""}</td>
          <td class="c-center">${esc(returnDate)}</td>
          <td class="c-left">${esc(itemNote || (idx === 0 ? loan.ghiChu || "" : ""))}</td>
        </tr>`;
          })
          .join("\n")
      : `<tr><td colspan="${totalCols}" style="text-align:center;padding:18px;">Chưa có sản phẩm trong phiếu mượn</td></tr>`;

    return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>Phiếu Mượn Hàng - ${esc(loan.soPhieu || loan.id)}</title>
  <style>
    * { box-sizing: border-box; }
    @page { size: A4 landscape; margin: 10mm 11mm; }
    body {
      margin: 0;
      padding: 16px;
      background: #e2e8f0;
      font-family: "Times New Roman", Times, serif;
      color: #000;
      font-size: 10.5pt;
      line-height: 1.35;
    }
    .sheet {
      width: 275mm;
      min-height: 185mm;
      margin: 0 auto;
      padding: 8mm 10mm;
      background: #fff;
      box-shadow: 0 4px 20px rgba(0,0,0,0.12);
    }
    .head-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 6px;
    }
    .head-table td {
      border: 1pt solid #000;
      padding: 6px 10px;
      vertical-align: middle;
    }
    .logo-cell {
      width: 96px;
      text-align: center;
    }
    .logo-cell img {
      width: 62px;
      height: auto;
      display: block;
      margin: 0 auto;
    }
    .title-cell {
      text-align: center;
      font-size: 15pt;
      font-weight: 700;
      letter-spacing: 0.03em;
    }
    .code-cell {
      width: 165px;
      font-size: 9.5pt;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin: 8px 0 6px;
      font-size: 10.5pt;
    }
    .meta-row strong { font-weight: 700; }
    .sub-head {
      font-weight: 700;
      margin: 4px 0 6px;
    }
    .items-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5pt;
    }
    .items-table th, .items-table td {
      border: 0.75pt solid #000;
      padding: 5px 5px;
      vertical-align: middle;
    }
    .items-table th {
      text-align: center;
      font-weight: 700;
      background: #f8fafc;
    }
    .c-center { text-align: center; }
    .c-left { text-align: left; }
    .c-bold { font-weight: 700; }
    .notes {
      margin-top: 8px;
      font-size: 9.5pt;
      font-style: italic;
    }
    .notes-title {
      font-weight: 700;
      font-style: italic;
      text-decoration: underline;
      margin-bottom: 2px;
    }
    .sign-title {
      margin-top: 12px;
      font-weight: 700;
    }
    .sign-grid {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
      text-align: center;
      font-size: 9.5pt;
    }
    .sign-grid td {
      vertical-align: top;
      padding: 4px 6px;
    }
    .sign-role {
      font-weight: 700;
    }
    .sign-sub {
      font-style: italic;
      font-size: 9pt;
    }
    .sign-space {
      height: 56px;
    }
    .sign-name {
      font-weight: 700;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { box-shadow: none; width: 100%; padding: 0; min-height: auto; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <table class="head-table">
      <tr>
        <td class="logo-cell">${logoSrc ? `<img src="${esc(logoSrc)}" alt="Minh Long">` : "MINH LONG"}</td>
        <td class="title-cell">PHIẾU YÊU CẦU MƯỢN &amp; GIA HẠN SẢN PHẨM</td>
        <td class="code-cell">
          <div>BM-01/QĐ/KD/005</div>
          <div>Lbh: 01</div>
        </td>
      </tr>
    </table>

    <div class="meta-row">
      <div><strong>PB/BP YÊU CẦU:</strong> ${esc(loan.pbYeuCau || "KINH DOANH HÀ NỘI")}</div>
      <div style="margin-right: 40px;"><strong>SỐ PHIẾU:</strong> &nbsp;&nbsp; ${esc(loan.soPhieu || fmtDmy(loan.ngayMuon))}</div>
    </div>

    <div class="sub-head">I - Mượn mới:</div>

    <table class="items-table">
      <thead>
        <tr>
          <th style="width:34px;">STT</th>
          <th style="width:94px;">MÃ SP</th>
          <th>TÊN SP</th>
          <th style="width:82px;">BỘ</th>
          <th style="width:96px;">HOA VĂN</th>
          <th style="width:62px;">CHẤT<br>LƯỢNG</th>
          <th style="width:56px;">SỐ<br>LƯỢNG</th>
          <th style="width:88px;">MỤC ĐÍCH MƯỢN</th>
          <th style="width:80px;">NGÀY DỰ<br>KIẾN TRẢ</th>
          <th style="width:80px;">NGÀY TRẢ<br>THỰC TẾ</th>
          <th style="width:110px;">GHI CHÚ</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="notes">
      <div class="notes-title">Ghi chú:</div>
      <div>- PB/BP mượn hàng khi phát sinh nhu cầu mượn hàng từ SR/ TK phải làm 2 "Phiếu yêu cầu mượn hàng" và ký sống trên cả 2 phiếu (1 phiếu cho BP.cho mượn và 1 phiếu do PB/BP mượn hàng lưu)</div>
      <div>- Trường hợp PB/BP mượn sản phẩm là hàng Trắng/ Ngà thì nội dung được thể hiện trong cột "Hoa văn" là "Trắng/ Ngà".</div>
    </div>

    <div class="sign-title">Ký xác nhận mượn và cho mượn hàng:</div>
    <table class="sign-grid">
      <tr>
        <td colspan="2" class="sign-role">PB/BP cho hàng</td>
        <td></td>
        <td colspan="2" class="sign-role">PB/BP mượn hàng</td>
      </tr>
      <tr>
        <td style="width:20%;">
          <div class="sign-role">Người xuất hàng/ Kế toán</div>
          <div class="sign-sub">(Ký và ghi rõ họ tên)</div>
          <div class="sign-space"></div>
          <div>Ngày ... Tháng ... Năm ...</div>
        </td>
        <td style="width:20%;">
          <div class="sign-role">TPB/BP cho mượn</div>
          <div class="sign-sub">(Ký và ghi rõ họ tên)</div>
          <div class="sign-space"></div>
          <div>Ngày ... Tháng ... Năm ...</div>
        </td>
        <td style="width:20%;">
          <div class="sign-role">Người nhận</div>
          <div class="sign-sub">(Ký và ghi rõ họ tên)</div>
          <div class="sign-space"></div>
          <div class="sign-name">${esc(loan.nguoiNhan || "")}</div>
          <div>Ngày ${esc(dp.dd)} Tháng ${esc(dp.mm)} Năm ${esc(dp.yyyy)}</div>
        </td>
        <td style="width:20%;">
          <div class="sign-role">TP/ PKD</div>
          <div class="sign-sub">(Ký và ghi rõ họ tên)</div>
          <div class="sign-space"></div>
          <div>Ngày ... Tháng ... Năm ...</div>
        </td>
        <td style="width:20%;">
          <div class="sign-role">Người yêu cầu</div>
          <div class="sign-sub">(Ký và ghi rõ họ tên)</div>
          <div class="sign-space"></div>
          <div class="sign-name">${esc(loan.nguoiYeuCau || "")}</div>
          <div>Ngày ${esc(dp.dd)} Tháng ${esc(dp.mm)} Năm ${esc(dp.yyyy)}</div>
        </td>
      </tr>
    </table>
  </div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
</body>
</html>`;
  }

  window.LoanPrintTemplate = {
    buildPrintHtml,
    fmtDmy
  };
})();
