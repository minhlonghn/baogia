(function () {
  const tpl = window.QuotationTemplate;

  const FONT_NAME = "Verdana";
  const THIN_BORDER = { style: "thin", color: { argb: "FF000000" } };
  const MED_BORDER = { style: "medium", color: { argb: "FF000000" } };

  function colLetter(colIdx1Based) {
    let n = colIdx1Based;
    let s = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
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

  function parseDataUri(dataUri) {
    const m = /^data:image\/(png|jpeg|jpg);base64,(.+)$/i.exec(String(dataUri || ""));
    if (!m) return null;
    return {
      extension: m[1].toLowerCase() === "jpg" ? "jpeg" : m[1].toLowerCase(),
      base64: m[2]
    };
  }

  async function fetchProductImageViaScript(scriptUrl, msp) {
    if (!scriptUrl || !msp) return null;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
    try {
      const target = new URL(scriptUrl);
      target.searchParams.set("action", "image");
      target.searchParams.set("msp", msp);
      const res = await fetch(target.toString(), {
        method: "GET",
        redirect: "follow",
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || !data.ok || !data.base64) return null;
      const ext = String(data.contentType || "").toLowerCase().includes("jpeg") ? "jpeg" : "png";
      return { base64: data.base64, extension: ext };
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchImagesMap(rows, scriptUrl) {
    const map = new Map();
    if (!scriptUrl || !rows.length) return map;

    const uniqueMsps = Array.from(
      new Set(
        rows
          .filter((r) => !r.hideImage && !r.customImage)
          .map((r) => String(r.msp || "").trim())
          .filter(Boolean)
      )
    );
    const concurrency = 4;
    let cursor = 0;

    async function worker() {
      while (cursor < uniqueMsps.length) {
        const idx = cursor++;
        const msp = uniqueMsps[idx];
        const img = await fetchProductImageViaScript(scriptUrl, msp);
        if (img) map.set(msp, img);
      }
    }

    const workers = [];
    for (let i = 0; i < Math.min(concurrency, uniqueMsps.length); i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
    return map;
  }

  function styleRangeBoxBorder(ws, r1, c1, r2, c2) {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const border = {};
        if (r === r1) border.top = MED_BORDER;
        if (r === r2) border.bottom = MED_BORDER;
        if (c === c1) border.left = MED_BORDER;
        if (c === c2) border.right = MED_BORDER;
        if (Object.keys(border).length) {
          ws.getCell(r, c).border = border;
        }
      }
    }
  }

  function applyCellBorder(cell, borderObj) {
    cell.border = borderObj || {
      top: THIN_BORDER,
      left: THIN_BORDER,
      bottom: THIN_BORDER,
      right: THIN_BORDER
    };
  }

  async function buildB2bWorkbookBuffer(ExcelJS, quote, s, totals, imagesMap, imageTemplate) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Minh Long I Quotation App";
    wb.created = new Date();

    const ws = wb.addWorksheet("Bao Gia B2B", {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: "portrait",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: {
          left: 0.35,
          right: 0.35,
          top: 0.38,
          bottom: 0.38,
          header: 0.2,
          footer: 0.2
        }
      }
    });

    const showGiaIn = totals.showGiaIn;
    const showGiaHop = totals.showGiaHop;
    const showGiaTui = totals.showGiaTui;

    const colDefs = [
      { key: "stt", width: 5 },
      { key: "sp", width: 28 },
      { key: "img", width: 15 },
      { key: "dvt", width: 6.5 },
      { key: "giaLe", width: 13 },
      { key: "giaBan", width: 13 }
    ];
    if (showGiaIn) colDefs.push({ key: "giaIn", label: "PHÍ IN\n(Dự kiến)", width: 12 });
    if (showGiaHop) colDefs.push({ key: "giaHop", label: "LÀM HỘP", width: 11.5 });
    if (showGiaTui) colDefs.push({ key: "giaTui", label: "LÀM TÚI", width: 11.5 });
    colDefs.push(
      { key: "donGia", width: 13 },
      { key: "sl", width: 9 },
      { key: "thanhTien", width: 15 },
      { key: "tongCong", width: 16 }
    );

    ws.columns = colDefs.map((c) => ({ width: c.width }));
    const totalCols = colDefs.length;
    const lastColLetter = colLetter(totalCols);

    const idxOf = (k) => colDefs.findIndex((c) => c.key === k) + 1;
    const colGiaBan = idxOf("giaBan");
    const colDonGia = idxOf("donGia");
    const colSl = idxOf("sl");
    const colThanhTien = idxOf("thanhTien");
    const colTongCong = idxOf("tongCong");

    // 1. Header Banner (Rows 1..4)
    for (let r = 1; r <= 4; r++) ws.getRow(r).height = 24;
    const bannerParsed = parseDataUri(window.MINHLONG_HEADER_DATA_URI);
    if (bannerParsed) {
      const bannerId = wb.addImage({
        base64: bannerParsed.base64,
        extension: bannerParsed.extension
      });
      ws.addImage(bannerId, {
        tl: { col: 0.4, row: 0.1 },
        ext: { width: 685, height: 95 }
      });
    } else {
      ws.mergeCells(`A1:${lastColLetter}2`);
      const cell = ws.getCell("A1");
      cell.value = "CÔNG TY TNHH MINH LONG I";
      cell.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: "FF1B365D" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    }

    ws.getRow(5).height = 8;

    // 2. Document Title (Row 6)
    ws.mergeCells(`A6:${lastColLetter}6`);
    ws.getRow(6).height = 26;
    const titleCell = ws.getCell("A6");
    titleCell.value = "BẢNG BÁO GIÁ";
    titleCell.font = { name: FONT_NAME, size: 15, bold: true, color: { argb: "FF1B365D" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };

    ws.getRow(7).height = 6;

    // 3. Info Box (Rows 8..11)
    const dateText = tpl.formatDmy(quote.ngayBg);
    const contactWithTel = [quote.nguoiLienHe, quote.telKh].map((v) => String(v || "").trim()).filter(Boolean).join(" - ");
    const infoRows = [
      ["Số BG:", quote.soBg || "", "QLKH:", quote.tenNvkd || ""],
      ["Khách hàng:", quote.tenKhachHang || "", "Tel:", quote.telNvkd || ""],
      ["Người liên hệ:", contactWithTel, "Email:", quote.emailNvkd || ""],
      ["Địa chỉ:", quote.diaChi || "", "Ngày:", dateText]
    ];

    const rightLblCol = Math.max(6, totalCols - 3);
    infoRows.forEach((pair, idx) => {
      const r = 8 + idx;
      ws.getRow(r).height = 19;
      ws.mergeCells(r, 1, r, 2);
      ws.mergeCells(r, 3, r, rightLblCol - 1);
      ws.mergeCells(r, rightLblCol + 1, r, totalCols);

      const cLeftLbl = ws.getCell(r, 1);
      cLeftLbl.value = pair[0];
      cLeftLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
      cLeftLbl.alignment = { horizontal: "left", vertical: "middle" };

      const cLeftVal = ws.getCell(r, 3);
      cLeftVal.value = pair[1];
      cLeftVal.font = { name: FONT_NAME, size: 8.5 };
      cLeftVal.alignment = { horizontal: "left", vertical: "middle", wrapText: true };

      const cRightLbl = ws.getCell(r, rightLblCol);
      cRightLbl.value = pair[2];
      cRightLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
      cRightLbl.alignment = { horizontal: "left", vertical: "middle" };

      const cRightVal = ws.getCell(r, rightLblCol + 1);
      cRightVal.value = pair[3];
      cRightVal.font = { name: FONT_NAME, size: 8.5 };
      cRightVal.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    });
    styleRangeBoxBorder(ws, 8, 1, 11, totalCols);

    ws.getRow(12).height = 8;

    // 4. Greeting (Rows 13..15)
    const greetingTarget = quote.tenKhachHang || quote.nguoiLienHe || "";
    ws.mergeCells(`A13:${lastColLetter}13`);
    ws.getRow(13).height = 17;
    ws.getCell("A13").value = {
      richText: [
        { text: "Kính gửi: ", font: { name: FONT_NAME, size: 8.5, bold: true } },
        { text: `${greetingTarget};`, font: { name: FONT_NAME, size: 8.5 } }
      ]
    };

    ws.mergeCells(`A14:${lastColLetter}14`);
    ws.getRow(14).height = 17;
    ws.getCell("A14").value = "Cảm ơn sự quan tâm của Quý khách đến sản phẩm của Công ty chúng tôi.";
    ws.getCell("A14").font = { name: FONT_NAME, size: 8.5 };

    ws.mergeCells(`A15:${lastColLetter}15`);
    ws.getRow(15).height = 17;
    ws.getCell("A15").value = "Theo yêu cầu của Quý khách, chúng tôi xin gửi bảng chào giá các sản phẩm theo chi tiết như sau:";
    ws.getCell("A15").font = { name: FONT_NAME, size: 8.5 };

    ws.getRow(16).height = 6;

    // 5. Two-row B2B Table Header (Rows 17..18)
    const hRow1 = 17;
    const hRow2 = 18;
    ws.getRow(hRow1).height = 20;
    ws.getRow(hRow2).height = 26;

    const styleHeaderCell = (cell, text) => {
      if (text !== undefined) cell.value = text;
      cell.font = { name: FONT_NAME, size: 8, bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB4C6E7" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      applyCellBorder(cell);
    };

    const topRowspans = [
      [1, "STT"],
      [2, "SẢN PHẨM"],
      [3, "HÌNH ẢNH"],
      [4, "ĐVT"],
      [5, "GIÁ BÁN LẺ"],
      [colSl, "SỐ\nLƯỢNG"],
      [colThanhTien, "THÀNH TIỀN\n(-VAT)"],
      [colTongCong, "TỔNG CỘNG\n(+VAT)"]
    ];

    topRowspans.forEach(([c, label]) => {
      ws.mergeCells(hRow1, c, hRow2, c);
      styleHeaderCell(ws.getCell(hRow1, c), label);
      styleHeaderCell(ws.getCell(hRow2, c));
    });

    ws.mergeCells(hRow1, colGiaBan, hRow1, colDonGia);
    for (let c = colGiaBan; c <= colDonGia; c++) {
      styleHeaderCell(ws.getCell(hRow1, c), c === colGiaBan ? "GIÁ BÁN (-VAT)" : undefined);
    }

    styleHeaderCell(ws.getCell(hRow2, colGiaBan), "GIÁ BÁN\n(-VAT)");
    let feeCursor = colGiaBan + 1;
    if (showGiaIn) styleHeaderCell(ws.getCell(hRow2, feeCursor++), "PHÍ IN\n(Dự kiến)");
    if (showGiaHop) styleHeaderCell(ws.getCell(hRow2, feeCursor++), "LÀM HỘP");
    if (showGiaTui) styleHeaderCell(ws.getCell(hRow2, feeCursor++), "LÀM TÚI");
    styleHeaderCell(ws.getCell(hRow2, colDonGia), "ĐƠN GIÁ");

    // 6. Item Rows
    const firstItemRow = 19;
    let currentRow = firstItemRow;
    let embeddedImages = 0;

    if (totals.rows.length === 0) {
      ws.mergeCells(currentRow, 1, currentRow, totalCols);
      ws.getRow(currentRow).height = 24;
      const emptyCell = ws.getCell(currentRow, 1);
      emptyCell.value = "Chưa có sản phẩm trong báo giá B2B";
      emptyCell.font = { name: FONT_NAME, size: 8.5, italic: true, color: { argb: "FF666666" } };
      emptyCell.alignment = { horizontal: "center", vertical: "middle" };
      for (let c = 1; c <= totalCols; c++) applyCellBorder(ws.getCell(currentRow, c));
      currentRow++;
    } else {
      const lGiaBan = colLetter(colGiaBan);
      const lBeforeDonGia = colLetter(colDonGia - 1);
      const lDonGia = colLetter(colDonGia);
      const lSl = colLetter(colSl);
      const lThanhTien = colLetter(colThanhTien);

      totals.rows.forEach((row) => {
        const r = currentRow++;
        ws.getRow(r).height = 60;

        const cStt = ws.getCell(r, 1);
        cStt.value = row.stt;
        cStt.font = { name: FONT_NAME, size: 8 };
        cStt.alignment = { horizontal: "center", vertical: "middle" };

        const cSp = ws.getCell(r, 2);
        cSp.value = String(row.tenB2bDisplay || row.ten || row.msp || "");
        cSp.font = { name: FONT_NAME, size: 8 };
        cSp.alignment = { horizontal: "left", vertical: "middle", wrapText: true };

        const cImg = ws.getCell(r, 3);
        const mspKey = String(row.msp || "").trim();
        if (!row.hideImage) {
          const customImg = row.customImage ? parseDataUri(row.customImage) : null;
          const imgData = customImg || (mspKey ? imagesMap.get(mspKey) : null);
          if (imgData) {
            const imgId = wb.addImage({
              base64: imgData.base64,
              extension: imgData.extension
            });
            ws.addImage(imgId, {
              tl: { col: 2.12, row: r - 1 + 0.08 },
              ext: { width: 70, height: 66 }
            });
            embeddedImages++;
          } else if (mspKey) {
            const url = tpl.getImageUrl(mspKey, imageTemplate);
            cImg.value = { text: "Xem ảnh", hyperlink: url };
            cImg.font = { name: FONT_NAME, size: 8, color: { argb: "FF0F6CBD" }, underline: true };
            cImg.alignment = { horizontal: "center", vertical: "middle" };
          }
        }

        const cDvt = ws.getCell(r, 4);
        cDvt.value = String(row.dvt || "");
        cDvt.font = { name: FONT_NAME, size: 8 };
        cDvt.alignment = { horizontal: "center", vertical: "middle" };

        const cGiaLe = ws.getCell(r, 5);
        cGiaLe.value = Number(row.giaLeCoVat) || 0;
        cGiaLe.numFmt = '#,##0;-#,##0;"-"';
        cGiaLe.font = { name: FONT_NAME, size: 8 };
        cGiaLe.alignment = { horizontal: "right", vertical: "middle" };

        const cGiaBan = ws.getCell(r, colGiaBan);
        cGiaBan.value = Number(row.giaBan) || 0;
        cGiaBan.numFmt = '#,##0;-#,##0;"-"';
        cGiaBan.font = { name: FONT_NAME, size: 8 };
        cGiaBan.alignment = { horizontal: "right", vertical: "middle" };

        let fCol = colGiaBan + 1;
        if (showGiaIn) {
          const cell = ws.getCell(r, fCol++);
          cell.value = Number(row.giaIn) || 0;
          cell.numFmt = '#,##0;-#,##0;"-"';
          cell.font = { name: FONT_NAME, size: 8 };
          cell.alignment = { horizontal: "right", vertical: "middle" };
        }
        if (showGiaHop) {
          const cell = ws.getCell(r, fCol++);
          cell.value = Number(row.giaHop) || 0;
          cell.numFmt = '#,##0;-#,##0;"-"';
          cell.font = { name: FONT_NAME, size: 8 };
          cell.alignment = { horizontal: "right", vertical: "middle" };
        }
        if (showGiaTui) {
          const cell = ws.getCell(r, fCol++);
          cell.value = Number(row.giaTui) || 0;
          cell.numFmt = '#,##0;-#,##0;"-"';
          cell.font = { name: FONT_NAME, size: 8 };
          cell.alignment = { horizontal: "right", vertical: "middle" };
        }

        const cDonGia = ws.getCell(r, colDonGia);
        cDonGia.value = colDonGia > colGiaBan
          ? { formula: `SUM(${lGiaBan}${r}:${lBeforeDonGia}${r})`, result: row.donGiaB2b }
          : (Number(row.donGiaB2b) || 0);
        cDonGia.numFmt = '#,##0;-#,##0;"-"';
        cDonGia.font = { name: FONT_NAME, size: 8, bold: true };
        cDonGia.alignment = { horizontal: "right", vertical: "middle" };

        const cSl = ws.getCell(r, colSl);
        cSl.value = Number(row.sl) || 0;
        cSl.numFmt = "#,##0";
        cSl.font = { name: FONT_NAME, size: 8, bold: true };
        cSl.alignment = { horizontal: "center", vertical: "middle" };

        const cTt = ws.getCell(r, colThanhTien);
        cTt.value = { formula: `${lDonGia}${r}*${lSl}${r}`, result: row.thanhTien };
        cTt.numFmt = '#,##0;-#,##0;"-"';
        cTt.font = { name: FONT_NAME, size: 8 };
        cTt.alignment = { horizontal: "right", vertical: "middle" };

        const cTc = ws.getCell(r, colTongCong);
        cTc.value = {
          formula: `ROUND(${lThanhTien}${r}*(1+${totals.vatRate}/100),0)`,
          result: row.tongCongCoVat
        };
        cTc.numFmt = '#,##0;-#,##0;"-"';
        cTc.font = { name: FONT_NAME, size: 8, bold: true };
        cTc.alignment = { horizontal: "right", vertical: "middle" };

        for (let c = 1; c <= totalCols; c++) applyCellBorder(ws.getCell(r, c));
      });
    }

    const lastItemRow = currentRow - 1;
    const hasItems = totals.rows.length > 0;
    const lThanhTien = colLetter(colThanhTien);

    // 7. Summary Rows
    const writeSummaryRow = (label, valOrFormula, highlight = false) => {
      const r = currentRow++;
      ws.getRow(r).height = highlight ? 22 : 20;
      ws.mergeCells(r, 1, r, totalCols - 2);
      ws.mergeCells(r, totalCols - 1, r, totalCols);

      const cLbl = ws.getCell(r, 1);
      cLbl.value = label;
      cLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
      cLbl.alignment = { horizontal: "right", vertical: "middle" };

      const cVal = ws.getCell(r, totalCols - 1);
      cVal.value = valOrFormula;
      cVal.numFmt = "#,##0";
      cVal.font = { name: FONT_NAME, size: 8.5, bold: true };
      cVal.alignment = { horizontal: "right", vertical: "middle" };

      for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(r, c);
        if (highlight) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
        }
        applyCellBorder(cell);
      }
      return r;
    };

    if (quote.b2bOptionsMode) {
      if (totals.shippingFee > 0) {
        writeSummaryRow("PHÍ VẬN CHUYỂN DỰ KIẾN (CHƯA VAT) :", totals.shippingFee, false);
      }
    } else {
      const valColLetter = colLetter(totalCols - 1);
      let sumRow;
      if (totals.shippingFee > 0) {
        const itemsRow = writeSummaryRow(
          "TIỀN HÀNG (CHƯA VAT) :",
          hasItems
            ? { formula: `SUM(${lThanhTien}${firstItemRow}:${lThanhTien}${lastItemRow})`, result: totals.itemsSubtotal }
            : 0
        );
        const shipRow = writeSummaryRow("PHÍ VẬN CHUYỂN (CHƯA VAT) :", totals.shippingFee);
        sumRow = writeSummaryRow("THÀNH TIỀN (CHƯA VAT) :", {
          formula: `${valColLetter}${itemsRow}+${valColLetter}${shipRow}`,
          result: totals.subtotal
        });
      } else {
        sumRow = writeSummaryRow(
          "THÀNH TIỀN (CHƯA VAT) :",
          hasItems
            ? { formula: `SUM(${lThanhTien}${firstItemRow}:${lThanhTien}${lastItemRow})`, result: totals.subtotal }
            : 0
        );
      }
      const vatRow = writeSummaryRow(`THUẾ VAT ${totals.vatRate}% :`, {
        formula: `ROUND(${valColLetter}${sumRow}*${totals.vatRate}/100,0)`,
        result: totals.vatAmount
      });
      writeSummaryRow(
        "TỔNG GIÁ TRỊ THANH TOÁN :",
        { formula: `${valColLetter}${sumRow}+${valColLetter}${vatRow}`, result: totals.grandTotal },
        true
      );
    }

    // 8. Footer Terms Block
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
    const validUntilText = tpl.formatDmy(quote.hieuLucDen);
    const dateParts = extractDateParts(quote.ngayBg);
    const partnerLabel = quote.tenKhachHang
      ? `Quý khách hàng ${quote.tenKhachHang}`
      : "Quý khách hàng";

    let r = currentRow + 1;
    const writeMergedLine = (rowNum, richOrText, opts = {}) => {
      ws.mergeCells(rowNum, 1, rowNum, totalCols);
      ws.getRow(rowNum).height = opts.height || 17;
      const cell = ws.getCell(rowNum, 1);
      cell.value = richOrText;
      if (!richOrText || typeof richOrText === "string") {
        cell.font = Object.assign({ name: FONT_NAME, size: 8.5 }, opts.font || {});
      }
      cell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    };

    writeMergedLine(r++, "GHI CHÚ:", { font: { bold: true, underline: true } });
    String(ghiChuText || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line) => writeMergedLine(r++, `   ${line}`));
    r++;

    writeMergedLine(r++, {
      richText: [
        { text: "Phương thức thanh toán: ", font: { name: FONT_NAME, size: 8.5, bold: true, underline: true } },
        { text: String(ptttTitle || ""), font: { name: FONT_NAME, size: 8.5 } }
      ]
    });
    if (ptttLine1) writeMergedLine(r++, `   ${ptttLine1}`);
    if (ptttLine2) writeMergedLine(r++, `   ${ptttLine2}`);

    if (tkTen || tkSo) {
      r++;
      writeMergedLine(r++, "Thông tin chuyển khoản:", {
        font: { bold: true, italic: true, underline: true, color: { argb: "FFC00000" } }
      });
      if (tkTen) writeMergedLine(r++, `- Tên tài khoản: ${tkTen}`, { font: { color: { argb: "FFC00000" } } });
      if (tkSo) writeMergedLine(r++, `- Số tài khoản : ${tkSo}`, { font: { color: { argb: "FFC00000" } } });
    }

    if (diaDiemGiaoHang) {
      writeMergedLine(r++, {
        richText: [
          { text: "Địa điểm giao hàng: ", font: { name: FONT_NAME, size: 8.5, bold: true, underline: true } },
          { text: String(diaDiemGiaoHang), font: { name: FONT_NAME, size: 8.5 } }
        ]
      });
    }

    writeMergedLine(r++, {
      richText: [
        { text: "Báo giá có hiệu lực đến ngày :   ", font: { name: FONT_NAME, size: 8.5, bold: true } },
        { text: String(validUntilText || ""), font: { name: FONT_NAME, size: 8.5, bold: true } }
      ]
    });

    writeMergedLine(
      r++,
      `Rất hi vọng được hợp tác với ${partnerLabel}, mọi thắc mắc vui lòng liên hệ với nhân viên phụ trách.`,
      { height: 20 }
    );

    r++;
    ws.getRow(r).height = 19;
    const midCol = Math.floor(totalCols / 2);
    ws.mergeCells(r, 1, r, midCol);
    const cSignLeft = ws.getCell(r, 1);
    cSignLeft.value = "Trân trọng,";
    cSignLeft.font = { name: FONT_NAME, size: 8.5, bold: true };
    cSignLeft.alignment = { horizontal: "left", vertical: "middle" };

    ws.mergeCells(r, midCol + 1, r, totalCols);
    const cSignRight = ws.getCell(r, midCol + 1);
    cSignRight.value = `${diaDanhKy}, ngày ${dateParts.dd} tháng ${dateParts.mm} năm ${dateParts.yyyy}`;
    cSignRight.font = { name: FONT_NAME, size: 8.5, italic: true };
    cSignRight.alignment = { horizontal: "center", vertical: "middle" };

    const deptRow = r + 1;
    ws.getRow(deptRow).height = 19;
    ws.mergeCells(deptRow, midCol + 1, deptRow, totalCols);
    const cDept = ws.getCell(deptRow, midCol + 1);
    cDept.value = "Phòng Kinh Doanh";
    cDept.font = { name: FONT_NAME, size: 8.5, bold: true };
    cDept.alignment = { horizontal: "center", vertical: "middle" };

    const buffer = await wb.xlsx.writeBuffer();
    return {
      buffer,
      embeddedImages,
      totalImages: totals.rows.filter((x) => !x.hideImage && (x.customImage || x.msp)).length
    };
  }

  async function buildWorkbookBuffer(quote, settings, options = {}) {
    const ExcelJS = window.ExcelJS || (typeof globalThis !== "undefined" ? globalThis.ExcelJS : null);
    if (!ExcelJS) throw new Error("Thư viện ExcelJS chưa sẵn sàng");

    const s = Object.assign({}, window.APP_CONFIG.DEFAULT_SETTINGS, settings || {});
    const totals = tpl.computeTotals(
      quote.items,
      quote.vatPercent != null ? quote.vatPercent : s.vat_percent,
      quote
    );
    const imageTemplate = s.image_url_template || window.APP_CONFIG.IMAGE_URL_TEMPLATE;
    const scriptUrl = options.scriptUrl != null
      ? options.scriptUrl
      : (window.SheetsAPI ? window.SheetsAPI.getAppsScriptUrl() : "");

    const imagesMap = await fetchImagesMap(totals.rows, scriptUrl);

    if (quote.quoteType === "b2b") {
      return await buildB2bWorkbookBuffer(ExcelJS, quote, s, totals, imagesMap, imageTemplate);
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = "Minh Long I Quotation App";
    wb.created = new Date();

    const ws = wb.addWorksheet("Bao Gia", {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: "portrait",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: {
          left: 0.4,
          right: 0.4,
          top: 0.4,
          bottom: 0.4,
          header: 0.2,
          footer: 0.2
        }
      }
    });

    const showDiscount = !quote.hideDiscount;
    const totalCols = showDiscount ? 12 : 11;
    const lastColLetter = showDiscount ? "L" : "K";

    ws.columns = showDiscount
      ? [
          { width: 5 },    // A: STT
          { width: 14 },   // B: MÃ HÀNG
          { width: 26 },   // C: TÊN HÀNG
          { width: 12 },   // D: BỘ
          { width: 12 },   // E: HOA VĂN
          { width: 6.5 },  // F: ĐVT
          { width: 6.5 },  // G: SL
          { width: 14 },   // H: Hình Ảnh
          { width: 13 },   // I: GIÁ LẺ (-VAT)
          { width: 8 },    // J: CK
          { width: 13 },   // K: GIÁ BÁN (-VAT)
          { width: 15 }    // L: THÀNH TIỀN (-VAT)
        ]
      : [
          { width: 6 },    // A: STT
          { width: 15 },   // B: MÃ HÀNG
          { width: 28 },   // C: TÊN HÀNG
          { width: 13 },   // D: BỘ
          { width: 13 },   // E: HOA VĂN
          { width: 7 },    // F: ĐVT
          { width: 7 },    // G: SL
          { width: 15 },   // H: Hình Ảnh
          { width: 14 },   // I: GIÁ LẺ (-VAT)
          { width: 14 },   // J: GIÁ BÁN (-VAT)
          { width: 16 }    // K: THÀNH TIỀN (-VAT)
        ];

    // 1. Header Banner (Rows 1..4)
    for (let r = 1; r <= 4; r++) ws.getRow(r).height = 24;
    const bannerParsed = parseDataUri(window.MINHLONG_HEADER_DATA_URI);
    if (bannerParsed) {
      const bannerId = wb.addImage({
        base64: bannerParsed.base64,
        extension: bannerParsed.extension
      });
      ws.addImage(bannerId, {
        tl: { col: 0.4, row: 0.1 },
        ext: { width: 685, height: 95 }
      });
    } else {
      ws.mergeCells(`A1:${lastColLetter}2`);
      const cell = ws.getCell("A1");
      cell.value = "CÔNG TY TNHH MINH LONG I";
      cell.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: "FF1B365D" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    }

    ws.getRow(5).height = 8;

    // 2. Document Title (Row 6)
    ws.mergeCells(`A6:${lastColLetter}6`);
    ws.getRow(6).height = 26;
    const titleCell = ws.getCell("A6");
    titleCell.value = "BẢNG BÁO GIÁ";
    titleCell.font = { name: FONT_NAME, size: 15, bold: true, color: { argb: "FF1B365D" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };

    ws.getRow(7).height = 6;

    // 3. Info Box (Rows 8..11)
    const dateText = tpl.formatDmy(quote.ngayBg);
    const contactWithTel = [quote.nguoiLienHe, quote.telKh].map((v) => String(v || "").trim()).filter(Boolean).join(" - ");
    const infoRows = [
      ["Số BG:", quote.soBg || "", "Ngày:", dateText],
      ["Tên khách hàng:", quote.tenKhachHang || "", "Tên NVKD:", quote.tenNvkd || ""],
      ["Địa chỉ:", quote.diaChi || "", "Tel:", quote.telNvkd || ""],
      ["Người liên hệ:", contactWithTel, "Email:", quote.emailNvkd || ""]
    ];

    infoRows.forEach((pair, idx) => {
      const r = 8 + idx;
      ws.getRow(r).height = 19;
      ws.mergeCells(r, 1, r, 2);
      ws.mergeCells(r, 3, r, 7);
      ws.mergeCells(r, 9, r, totalCols);

      const cLeftLbl = ws.getCell(r, 1);
      cLeftLbl.value = pair[0];
      cLeftLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
      cLeftLbl.alignment = { horizontal: "left", vertical: "middle" };

      const cLeftVal = ws.getCell(r, 3);
      cLeftVal.value = pair[1];
      cLeftVal.font = { name: FONT_NAME, size: 8.5 };
      cLeftVal.alignment = { horizontal: "left", vertical: "middle", wrapText: true };

      const cRightLbl = ws.getCell(r, 8);
      cRightLbl.value = pair[2];
      cRightLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
      cRightLbl.alignment = { horizontal: "left", vertical: "middle" };

      const cRightVal = ws.getCell(r, 9);
      cRightVal.value = pair[3];
      cRightVal.font = { name: FONT_NAME, size: 8.5 };
      cRightVal.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    });
    styleRangeBoxBorder(ws, 8, 1, 11, totalCols);

    ws.getRow(12).height = 8;

    // 4. Greeting (Rows 13..15)
    const greetingTarget = quote.tenKhachHang || quote.nguoiLienHe || "";
    ws.mergeCells(`A13:${lastColLetter}13`);
    ws.getRow(13).height = 17;
    ws.getCell("A13").value = {
      richText: [
        { text: "Kính gửi: ", font: { name: FONT_NAME, size: 8.5, bold: true } },
        { text: `${greetingTarget};`, font: { name: FONT_NAME, size: 8.5 } }
      ]
    };

    ws.mergeCells(`A14:${lastColLetter}14`);
    ws.getRow(14).height = 17;
    ws.getCell("A14").value = "Rất cám ơn sự quan tâm của Quý khách đến sản phẩm của Công ty chúng tôi.";
    ws.getCell("A14").font = { name: FONT_NAME, size: 8.5 };

    ws.mergeCells(`A15:${lastColLetter}15`);
    ws.getRow(15).height = 17;
    ws.getCell("A15").value = "Theo yêu cầu của Quý khách, chúng tôi xin gửi bảng chào giá các sản phẩm sứ theo chi tiết như sau:";
    ws.getCell("A15").font = { name: FONT_NAME, size: 8.5 };

    ws.getRow(16).height = 6;

    // 5. Table Header (Row 17)
    const headerRowIdx = 17;
    ws.getRow(headerRowIdx).height = 30;
    const headers = [
      "STT",
      "MÃ HÀNG",
      "TÊN HÀNG",
      "BỘ",
      "HOA VĂN",
      "ĐVT",
      "SL",
      "Hình Ảnh",
      "GIÁ LẺ\n(-VAT)"
    ];
    if (showDiscount) headers.push("CK");
    headers.push("GIÁ BÁN\n(-VAT)", "THÀNH TIỀN\n(-VAT)");
    headers.forEach((hText, i) => {
      const cell = ws.getCell(headerRowIdx, i + 1);
      cell.value = hText;
      cell.font = { name: FONT_NAME, size: 8.5, bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB4C6E7" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      applyCellBorder(cell);
    });

    // 6. Item Rows
    const firstItemRow = 18;
    let currentRow = firstItemRow;
    let embeddedImages = 0;

    if (totals.rows.length === 0) {
      ws.mergeCells(currentRow, 1, currentRow, totalCols);
      ws.getRow(currentRow).height = 24;
      const emptyCell = ws.getCell(currentRow, 1);
      emptyCell.value = "Chưa có sản phẩm trong báo giá";
      emptyCell.font = { name: FONT_NAME, size: 8.5, italic: true, color: { argb: "FF666666" } };
      emptyCell.alignment = { horizontal: "center", vertical: "middle" };
      for (let c = 1; c <= totalCols; c++) applyCellBorder(ws.getCell(currentRow, c));
      currentRow++;
    } else {
      totals.rows.forEach((row) => {
        const r = currentRow++;
        ws.getRow(r).height = 56;

        const cStt = ws.getCell(r, 1);
        cStt.value = row.stt;
        cStt.font = { name: FONT_NAME, size: 8 };
        cStt.alignment = { horizontal: "center", vertical: "middle" };

        const cMsp = ws.getCell(r, 2);
        cMsp.value = String(row.msp || "");
        cMsp.numFmt = "@";
        cMsp.font = { name: FONT_NAME, size: 8 };
        cMsp.alignment = { horizontal: "left", vertical: "middle" };

        const cTen = ws.getCell(r, 3);
        cTen.value = String(row.ten || "");
        cTen.font = { name: FONT_NAME, size: 8 };
        cTen.alignment = { horizontal: "left", vertical: "middle", wrapText: true };

        const cBo = ws.getCell(r, 4);
        cBo.value = String(row.bo || "");
        cBo.font = { name: FONT_NAME, size: 8 };
        cBo.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

        const cHv = ws.getCell(r, 5);
        cHv.value = String(row.hoaVan || "");
        cHv.font = { name: FONT_NAME, size: 8 };
        cHv.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

        const cDvt = ws.getCell(r, 6);
        cDvt.value = String(row.dvt || "");
        cDvt.font = { name: FONT_NAME, size: 8 };
        cDvt.alignment = { horizontal: "center", vertical: "middle" };

        const cSl = ws.getCell(r, 7);
        cSl.value = Number(row.sl) || 0;
        cSl.numFmt = "#,##0";
        cSl.font = { name: FONT_NAME, size: 8 };
        cSl.alignment = { horizontal: "center", vertical: "middle" };

        const cImg = ws.getCell(r, 8);
        const mspKey = String(row.msp || "").trim();
        if (!row.hideImage) {
          const customImg = row.customImage ? parseDataUri(row.customImage) : null;
          const imgData = customImg || (mspKey ? imagesMap.get(mspKey) : null);
          if (imgData) {
            const imgId = wb.addImage({
              base64: imgData.base64,
              extension: imgData.extension
            });
            ws.addImage(imgId, {
              tl: { col: 7.12, row: r - 1 + 0.08 },
              ext: { width: 66, height: 62 }
            });
            embeddedImages++;
          } else if (mspKey) {
            const url = tpl.getImageUrl(mspKey, imageTemplate);
            cImg.value = { text: "Xem ảnh", hyperlink: url };
            cImg.font = { name: FONT_NAME, size: 8, color: { argb: "FF0F6CBD" }, underline: true };
            cImg.alignment = { horizontal: "center", vertical: "middle" };
          }
        }

        const cGiaLe = ws.getCell(r, 9);
        cGiaLe.value = Number(row.giaLe) || 0;
        cGiaLe.numFmt = "#,##0";
        cGiaLe.font = { name: FONT_NAME, size: 8 };
        cGiaLe.alignment = { horizontal: "right", vertical: "middle" };

        if (showDiscount) {
          const ckVal = Number(row.ck) || 0;
          const cCk = ws.getCell(r, 10);
          cCk.value = ckVal / 100;
          cCk.numFmt = Number.isInteger(ckVal) ? "0%" : "0.0%";
          cCk.font = { name: FONT_NAME, size: 8 };
          cCk.alignment = { horizontal: "center", vertical: "middle" };

          const cGiaBan = ws.getCell(r, 11);
          cGiaBan.value = row.giaLe > 0
            ? { formula: `ROUND(I${r}*(1-J${r}),0)`, result: row.giaBan }
            : (Number(row.giaBan) || 0);
          cGiaBan.numFmt = "#,##0";
          cGiaBan.font = { name: FONT_NAME, size: 8 };
          cGiaBan.alignment = { horizontal: "right", vertical: "middle" };

          const cTotal = ws.getCell(r, 12);
          cTotal.value = { formula: `G${r}*K${r}`, result: row.thanhTien };
          cTotal.numFmt = '#,##0;-#,##0;"-"';
          cTotal.font = { name: FONT_NAME, size: 8 };
          cTotal.alignment = { horizontal: "right", vertical: "middle" };
        } else {
          const cGiaBan = ws.getCell(r, 10);
          cGiaBan.value = Number(row.giaBan) || 0;
          cGiaBan.numFmt = "#,##0";
          cGiaBan.font = { name: FONT_NAME, size: 8 };
          cGiaBan.alignment = { horizontal: "right", vertical: "middle" };

          const cTotal = ws.getCell(r, 11);
          cTotal.value = { formula: `G${r}*J${r}`, result: row.thanhTien };
          cTotal.numFmt = '#,##0;-#,##0;"-"';
          cTotal.font = { name: FONT_NAME, size: 8 };
          cTotal.alignment = { horizontal: "right", vertical: "middle" };
        }

        for (let c = 1; c <= totalCols; c++) applyCellBorder(ws.getCell(r, c));
      });
    }

    const lastItemRow = currentRow - 1;
    const hasItems = totals.rows.length > 0;

    // 7. Summary Rows
    const sumRow = currentRow++;
    ws.getRow(sumRow).height = 20;
    ws.mergeCells(sumRow, 1, sumRow, 6);
    const cQtyLbl = ws.getCell(sumRow, 1);
    cQtyLbl.value = "SỐ LƯỢNG";
    cQtyLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
    cQtyLbl.alignment = { horizontal: "right", vertical: "middle" };

    const cQtyVal = ws.getCell(sumRow, 7);
    cQtyVal.value = hasItems
      ? { formula: `SUM(G${firstItemRow}:G${lastItemRow})`, result: totals.totalQty }
      : 0;
    cQtyVal.numFmt = "#,##0";
    cQtyVal.font = { name: FONT_NAME, size: 8.5, bold: true };
    cQtyVal.alignment = { horizontal: "center", vertical: "middle" };

    ws.mergeCells(sumRow, 8, sumRow, totalCols - 1);
    const cSubLbl = ws.getCell(sumRow, 8);
    cSubLbl.value = "TỔNG TIỀN (-VAT)";
    cSubLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
    cSubLbl.alignment = { horizontal: "right", vertical: "middle" };

    const cSubVal = ws.getCell(sumRow, totalCols);
    cSubVal.value = hasItems
      ? { formula: `SUM(${lastColLetter}${firstItemRow}:${lastColLetter}${lastItemRow})`, result: totals.subtotal }
      : 0;
    cSubVal.numFmt = "#,##0";
    cSubVal.font = { name: FONT_NAME, size: 8.5, bold: true };
    cSubVal.alignment = { horizontal: "right", vertical: "middle" };

    for (let c = 1; c <= totalCols; c++) applyCellBorder(ws.getCell(sumRow, c));

    const vatRow = currentRow++;
    ws.getRow(vatRow).height = 20;
    ws.mergeCells(vatRow, 8, vatRow, totalCols - 1);
    const cVatLbl = ws.getCell(vatRow, 8);
    cVatLbl.value = `VAT ${totals.vatRate}%`;
    cVatLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
    cVatLbl.alignment = { horizontal: "right", vertical: "middle" };

    const cVatVal = ws.getCell(vatRow, totalCols);
    cVatVal.value = { formula: `ROUND(${lastColLetter}${sumRow}*${totals.vatRate}/100,0)`, result: totals.vatAmount };
    cVatVal.numFmt = "#,##0";
    cVatVal.font = { name: FONT_NAME, size: 8.5, bold: true };
    cVatVal.alignment = { horizontal: "right", vertical: "middle" };

    for (let c = 8; c <= totalCols; c++) applyCellBorder(ws.getCell(vatRow, c));

    const grandRow = currentRow++;
    ws.getRow(grandRow).height = 22;
    ws.mergeCells(grandRow, 8, grandRow, totalCols - 1);
    const cGrandLbl = ws.getCell(grandRow, 8);
    cGrandLbl.value = "TỔNG TIỀN THANH TOÁN";
    cGrandLbl.font = { name: FONT_NAME, size: 8.5, bold: true };
    cGrandLbl.alignment = { horizontal: "right", vertical: "middle" };

    const cGrandVal = ws.getCell(grandRow, totalCols);
    cGrandVal.value = { formula: `${lastColLetter}${sumRow}+${lastColLetter}${vatRow}`, result: totals.grandTotal };
    cGrandVal.numFmt = "#,##0";
    cGrandVal.font = { name: FONT_NAME, size: 8.5, bold: true };
    cGrandVal.alignment = { horizontal: "right", vertical: "middle" };

    for (let c = 8; c <= totalCols; c++) {
      const cell = ws.getCell(grandRow, c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
      applyCellBorder(cell);
    }

    // 8. Footer Terms Block
    const ghiChuText = quote.ghiChu != null ? quote.ghiChu : `Giá trên đã bao gồm VAT (${totals.vatRate}%).`;
    const ptttTitle = quote.ptttTitle != null ? quote.ptttTitle : s.pttt_title;
    const ptttLine1 = quote.ptttLine1 != null ? quote.ptttLine1 : s.pttt_line1;
    const ptttLine2 = quote.ptttLine2 != null ? quote.ptttLine2 : s.pttt_line2;
    const tkTen = quote.tkTen != null ? quote.tkTen : s.tk_ten;
    const tkSo = quote.tkSo != null ? quote.tkSo : s.tk_so;
    const diaDiemGiaoHang = quote.diaDiemGiaoHang != null ? quote.diaDiemGiaoHang : s.dia_diem_giao_hang;
    const diaDanhKy = quote.diaDanhKy != null ? quote.diaDanhKy : s.dia_danh_ky;
    const validUntilText = tpl.formatDmy(quote.hieuLucDen);
    const dateParts = extractDateParts(quote.ngayBg);

    let r = grandRow + 2;

    const writeMergedLine = (rowNum, richOrText, opts = {}) => {
      ws.mergeCells(rowNum, 1, rowNum, totalCols);
      ws.getRow(rowNum).height = opts.height || 17;
      const cell = ws.getCell(rowNum, 1);
      cell.value = richOrText;
      if (!richOrText || typeof richOrText === "string") {
        cell.font = Object.assign({ name: FONT_NAME, size: 8.5 }, opts.font || {});
      }
      cell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    };

    writeMergedLine(r++, "Ghi chú:", { font: { bold: true, italic: true, underline: true } });
    String(ghiChuText || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line) => writeMergedLine(r++, `     ${line}`, { font: { italic: true } }));
    r++;

    writeMergedLine(r++, {
      richText: [
        { text: "Phương thức thanh toán: ", font: { name: FONT_NAME, size: 8.5, bold: true, italic: true, underline: true } },
        { text: String(ptttTitle || ""), font: { name: FONT_NAME, size: 8.5 } }
      ]
    });
    if (ptttLine1) writeMergedLine(r++, `     ${ptttLine1}`);
    if (ptttLine2) writeMergedLine(r++, `     ${ptttLine2}`);

    if (tkTen || tkSo) {
      r++;
      writeMergedLine(r++, "Thông tin chuyển khoản:", {
        font: { bold: true, italic: true, underline: true, color: { argb: "FFC00000" } }
      });
      if (tkTen) {
        writeMergedLine(r++, `- Tên tài khoản: ${tkTen}`, { font: { color: { argb: "FFC00000" } } });
      }
      if (tkSo) {
        writeMergedLine(r++, `- Số tài khoản : ${tkSo}`, { font: { color: { argb: "FFC00000" } } });
      }
    }

    if (diaDiemGiaoHang) {
      writeMergedLine(r++, {
        richText: [
          { text: "Địa điểm giao hàng: ", font: { name: FONT_NAME, size: 8.5, bold: true, italic: true, underline: true } },
          { text: String(diaDiemGiaoHang || ""), font: { name: FONT_NAME, size: 8.5 } }
        ]
      });
    }

    writeMergedLine(r++, {
      richText: [
        { text: "Báo giá có hiệu lực đến ngày            ", font: { name: FONT_NAME, size: 8.5, bold: true, italic: true } },
        { text: String(validUntilText || ""), font: { name: FONT_NAME, size: 8.5, bold: true } }
      ]
    });

    r++;
    ws.getRow(r).height = 20;
    ws.mergeCells(r, 1, r, 6);
    const cSignLeft = ws.getCell(r, 1);
    cSignLeft.value = "Trân trọng,";
    cSignLeft.font = { name: FONT_NAME, size: 8.5 };
    cSignLeft.alignment = { horizontal: "left", vertical: "middle" };

    ws.mergeCells(r, 7, r, totalCols);
    const cSignRight = ws.getCell(r, 7);
    cSignRight.value = `${diaDanhKy}, Ngày ${dateParts.dd} tháng ${dateParts.mm} năm ${dateParts.yyyy}`;
    cSignRight.font = { name: FONT_NAME, size: 8.5 };
    cSignRight.alignment = { horizontal: "right", vertical: "middle" };

    const buffer = await wb.xlsx.writeBuffer();
    return { buffer, embeddedImages, totalImages: totals.rows.filter((x) => !x.hideImage && (x.customImage || x.msp)).length };
  }

  function makeSafeFilename(quote) {
    const datePart = (quote.ngayBg || new Date().toISOString().slice(0, 10)).replace(/-/g, "").slice(2);
    const rawCustomer = (quote.tenKhachHang || quote.nguoiLienHe || "KHACH_HANG")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32);
    const prefix = quote.quoteType === "b2b" ? "BAO_GIA_B2B" : "BAO_GIA";
    return `${datePart}_${prefix}_${rawCustomer || "MINHLONG"}.xlsx`;
  }

  async function exportExcelFile(quote, settings, options = {}) {
    const { buffer, embeddedImages, totalImages } = await buildWorkbookBuffer(quote, settings, options);
    const filename = makeSafeFilename(quote);
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { filename, embeddedImages, totalImages };
  }

  window.ExcelExporter = {
    buildWorkbookBuffer,
    exportExcelFile
  };
})();
