(function () {
  const tpl = window.QuotationTemplate;

  const FONT_NAME = "Verdana";
  const THIN_BORDER = { style: "thin", color: { argb: "FF000000" } };
  const MED_BORDER = { style: "medium", color: { argb: "FF000000" } };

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
          .filter((r) => !r.customImage)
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

  async function buildWorkbookBuffer(quote, settings, options = {}) {
    const ExcelJS = window.ExcelJS || (typeof globalThis !== "undefined" ? globalThis.ExcelJS : null);
    if (!ExcelJS) throw new Error("Thư viện ExcelJS chưa sẵn sàng");

    const s = Object.assign({}, window.APP_CONFIG.DEFAULT_SETTINGS, settings || {});
    const totals = tpl.computeTotals(quote.items, quote.vatPercent != null ? quote.vatPercent : s.vat_percent);
    const imageTemplate = s.image_url_template || window.APP_CONFIG.IMAGE_URL_TEMPLATE;
    const scriptUrl = options.scriptUrl != null
      ? options.scriptUrl
      : (window.SheetsAPI ? window.SheetsAPI.getAppsScriptUrl() : "");

    const imagesMap = await fetchImagesMap(totals.rows, scriptUrl);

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

    // Columns A..L (12 cols) or A..K (11 cols when CK is hidden)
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
      ws.mergeCells(r, 1, r, 2); // A..B left label
      ws.mergeCells(r, 3, r, 7); // C..G left value
      ws.mergeCells(r, 9, r, totalCols); // I..lastCol right value (col H = 8 is right label)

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

    // VAT Row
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

    // Grand Total Row (#FFFF00)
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
    writeMergedLine(r++, `     ${ghiChuText}`, { font: { italic: true } });
    r++;

    writeMergedLine(r++, {
      richText: [
        { text: "Phương thức thanh toán: ", font: { name: FONT_NAME, size: 8.5, bold: true, italic: true, underline: true } },
        { text: String(ptttTitle || ""), font: { name: FONT_NAME, size: 8.5 } }
      ]
    });
    if (ptttLine1) writeMergedLine(r++, `     ${ptttLine1}`);
    if (ptttLine2) writeMergedLine(r++, `     ${ptttLine2}`);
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

    writeMergedLine(r++, {
      richText: [
        { text: "Địa điểm giao hàng: ", font: { name: FONT_NAME, size: 8.5, bold: true, italic: true, underline: true } },
        { text: String(diaDiemGiaoHang || ""), font: { name: FONT_NAME, size: 8.5 } }
      ]
    });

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
    return { buffer, embeddedImages, totalImages: totals.rows.filter((x) => x.customImage || x.msp).length };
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
    return `${datePart}_BAO_GIA_${rawCustomer || "MINHLONG"}.xlsx`;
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
