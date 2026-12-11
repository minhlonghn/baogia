(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.InventoryXlsxParser = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const utf8Decoder = new TextDecoder("utf-8");

  function foldVi(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function decodeXmlEntities(str) {
    if (!str || str.indexOf("&") === -1) return str || "";
    return str
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
  }

  // Hỗ trợ giải nén Deflate-Raw trên cả trình duyệt (DecompressionStream) và Node.js (zlib)
  async function inflateRawBytes(compressedUint8) {
    if (typeof DecompressionStream !== "undefined") {
      const ds = new DecompressionStream("deflate-raw");
      const writer = ds.writable.getWriter();
      writer.write(compressedUint8);
      writer.close();
      const reader = ds.readable.getReader();
      const chunks = [];
      let totalLen = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        chunks.push(value);
        totalLen += value.byteLength;
      }
      const out = new Uint8Array(totalLen);
      let offset = 0;
      for (let i = 0; i < chunks.length; i++) {
        out.set(chunks[i], offset);
        offset += chunks[i].byteLength;
      }
      return out;
    }
    if (typeof require === "function") {
      const zlib = require("zlib");
      return new Uint8Array(zlib.inflateRawSync(Buffer.from(compressedUint8)));
    }
    throw new Error("Trình duyệt không hỗ trợ giải nén file Excel (.xlsx). Vui lòng dùng Chrome, Edge hoặc Safari mới.");
  }

  async function unzipXlsxEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    if (bytes.byteLength < 22 || view.getUint32(0, true) !== 0x04034b50) {
      throw new Error("File không đúng định dạng Excel (.xlsx). Nếu đang dùng file .xls cũ, vui lòng Lưu thành .xlsx.");
    }

    let eocdOffset = -1;
    const minSearch = Math.max(0, bytes.byteLength - 65557);
    for (let i = bytes.byteLength - 22; i >= minSearch; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error("Không đọc được danh mục nén của file .xlsx (thiếu EOCD).");
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const entries = new Map();

    let ptr = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const compression = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const name = utf8Decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      entries.set(name, { compression, compSize, localHeaderOffset });
      ptr += 46 + nameLen + extraLen + commentLen;
    }

    async function readTextEntry(entryName) {
      const info = entries.get(entryName);
      if (!info) return null;
      const lh = info.localHeaderOffset;
      if (view.getUint32(lh, true) !== 0x04034b50) {
        throw new Error("Header nén bị lỗi tại " + entryName);
      }
      const localNameLen = view.getUint16(lh + 26, true);
      const localExtraLen = view.getUint16(lh + 28, true);
      const dataStart = lh + 30 + localNameLen + localExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + info.compSize);

      if (info.compression === 0) {
        return utf8Decoder.decode(slice);
      }
      if (info.compression === 8) {
        const inflated = await inflateRawBytes(slice);
        return utf8Decoder.decode(inflated);
      }
      throw new Error("Phương thức nén không hỗ trợ (" + info.compression + ") trong " + entryName);
    }

    return { entries, readTextEntry };
  }

  function parseSharedStringsXml(xmlText) {
    if (!xmlText) return [];
    const list = [];
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let siMatch;
    while ((siMatch = siRegex.exec(xmlText)) !== null) {
      let inner = siMatch[1];
      // Bỏ qua thẻ phiên âm <rPh> nếu có trong file Excel châu Á
      if (inner.indexOf("<rPh") !== -1) {
        inner = inner.replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, "");
      }
      let combined = "";
      const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
      let tMatch;
      while ((tMatch = tRegex.exec(inner)) !== null) {
        combined += decodeXmlEntities(tMatch[1]);
      }
      list.push(combined);
    }
    return list;
  }

  function parseWorkbookSheets(workbookXml, relsXml) {
    const relMap = new Map();
    const relTagRegex = /<Relationship\b([^>]*?)\/?>/g;
    let rm;
    while ((rm = relTagRegex.exec(relsXml || "")) !== null) {
      const attrs = rm[1];
      const idMatch = /\bId="([^"]+)"/.exec(attrs);
      const targetMatch = /\bTarget="([^"]+)"/.exec(attrs);
      if (idMatch && targetMatch) {
        let target = targetMatch[1].replace(/\\/g, "/");
        if (target.startsWith("/")) {
          target = target.replace(/^\/+/, "");
        } else if (!target.startsWith("xl/")) {
          target = "xl/" + target.replace(/^\.?\//, "");
        }
        relMap.set(idMatch[1], target);
      }
    }

    const sheets = [];
    const sheetTagRegex = /<sheet\b([^>]*?)\/?>/g;
    let sm;
    while ((sm = sheetTagRegex.exec(workbookXml || "")) !== null) {
      const attrs = sm[1];
      const nameMatch = /\bname="([^"]+)"/.exec(attrs);
      const ridMatch = /\br:id="([^"]+)"/.exec(attrs) || /\bid="([^"]+)"/.exec(attrs);
      const stateMatch = /\bstate="([^"]+)"/.exec(attrs);
      if (nameMatch && ridMatch) {
        const entryPath = relMap.get(ridMatch[1]);
        if (entryPath) {
          sheets.push({
            name: decodeXmlEntities(nameMatch[1]),
            entryPath,
            hidden: stateMatch ? stateMatch[1] !== "visible" : false
          });
        }
      }
    }
    return sheets;
  }

  function colLettersToIndex(ref) {
    let col = 0;
    for (let i = 0; i < ref.length; i++) {
      const code = ref.charCodeAt(i);
      if (code >= 65 && code <= 90) {
        col = col * 26 + (code - 64);
      } else if (code >= 97 && code <= 122) {
        col = col * 26 + (code - 96);
      } else {
        break;
      }
    }
    return col - 1;
  }

  function parseWorksheetRows(sheetXml, sharedStrings, maxColsNeeded) {
    const rows = [];
    if (!sheetXml) return rows;

    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let rowMatch;

    while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
      const rowInner = rowMatch[1];
      if (!rowInner) continue;
      const rowArr = [];
      let nextSeqCol = 0;
      let hasAnyValue = false;

      cellRegex.lastIndex = 0;
      let cellMatch;
      while ((cellMatch = cellRegex.exec(rowInner)) !== null) {
        const attrs = cellMatch[1];
        const cellInner = cellMatch[2] || "";

        const rMatch = /\br="([A-Za-z]+)\d+"/.exec(attrs);
        const colIdx = rMatch ? colLettersToIndex(rMatch[1]) : nextSeqCol;
        nextSeqCol = colIdx + 1;

        if (maxColsNeeded && colIdx >= maxColsNeeded) continue;
        if (!cellInner) continue;

        const tMatch = /\bt="([^"]+)"/.exec(attrs);
        const cellType = tMatch ? tMatch[1] : "";
        let val = "";

        if (cellType === "s") {
          const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cellInner);
          if (vMatch) {
            const sstIdx = parseInt(vMatch[1], 10);
            val = sharedStrings[sstIdx] != null ? sharedStrings[sstIdx] : "";
          }
        } else if (cellType === "inlineStr") {
          const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
          let tm;
          while ((tm = tRegex.exec(cellInner)) !== null) {
            val += decodeXmlEntities(tm[1]);
          }
        } else {
          const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cellInner);
          if (vMatch) {
            val = decodeXmlEntities(vMatch[1]);
          }
        }

        if (val !== "") {
          rowArr[colIdx] = val;
          hasAnyValue = true;
        }
      }

      if (hasAnyValue) {
        rows.push(rowArr);
      }
    }
    return rows;
  }

  function parseNumeric(raw) {
    if (raw == null || raw === "") return 0;
    if (typeof raw === "number") return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : 0;
    let s = String(raw).trim();
    if (!s || s === "-") return 0;
    // Loại bỏ dấu phân tách hàng nghìn (vd "1,053" -> "1053")
    s = s.replace(/,/g, "");
    const n = Number(s);
    if (!Number.isFinite(n)) return 0;
    return Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : Math.round(n * 100) / 100;
  }

  function isLikelyNumberString(raw) {
    if (raw == null) return false;
    const s = String(raw).trim().replace(/,/g, "");
    if (!s) return false;
    return /^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s);
  }

  /**
   * Kiểm tra Quy tắc 3: Sheet có DDLT... (theo dõi đơn hàng) -> Bỏ qua không nhập
   */
  function isDdltOrderSheet(sheetName, rows) {
    const foldedName = foldVi(sheetName);
    if (foldedName.includes("ddlt")) return true;
    if (!rows.length) return false;

    const firstRow = rows[0] || [];
    const hA = foldVi(firstRow[0]);
    const hB = foldVi(firstRow[1]);
    const hC = foldVi(firstRow[2]);
    const hE = foldVi(firstRow[4]);

    if (
      (hA === "don hang" || hB === "so don") &&
      (hC === "ngay ct" || hE === "san pham")
    ) {
      return true;
    }

    const sampleLimit = Math.min(rows.length, 45);
    for (let i = 0; i < sampleLimit; i++) {
      const r = rows[i] || [];
      const colA = String(r[0] || "").trim().toUpperCase();
      const colB = String(r[1] || "").trim().toUpperCase();
      if (colA.startsWith("DDLT") || colB.startsWith("DDLT")) {
        return true;
      }
    }
    return false;
  }

  /**
   * Nhận diện dòng tiêu đề và cấu trúc cột động cho cả 2 định dạng:
   * - Định dạng 11 cột (Kho Hà Nội): A=MSP, B=Tên, C=Bộ, D=Hoa Văn, E=Kho, F=CL, G=ĐVT, H=TT, I=TA, J=Dòng SP, K=ĐH giữ tồn
   * - Định dạng 8 cột (Kho Nhà Máy, không có cột ĐVT): A=MSP, B=Tên, C=Bộ, D=Hoa Văn, E=Kho, F=CL, G=TT, H=TA
   */
  function detectSheetLayout(rows) {
    const first = rows[0] || [];
    const hA = foldVi(first[0]);
    const hE = foldVi(first[4]);
    const hG = foldVi(first[6]);
    const hH = foldVi(first[7]);
    const hI = foldVi(first[8]);

    const hasHeaderRow =
      hA === "ma san pham" ||
      hA === "msp" ||
      hA === "ma sp" ||
      hA === "ma hang" ||
      hE === "kho" ||
      hG === "tt" ||
      hG === "ton thuc" ||
      hH === "tt" ||
      hH === "ton thuc" ||
      hH === "ta" ||
      hH === "ton ao" ||
      hI === "ta" ||
      hI === "ton ao";

    // Trường hợp 8 cột (Kho Nhà Máy: Cột G = Tồn thực / TT, Cột H = Tồn ảo / TA, không có cột ĐVT)
    if (
      ((hH === "ta" || hH === "ton ao") && hG !== "dvt" && hG !== "don vi tinh" && hI !== "ta" && hI !== "ton ao") ||
      hG === "tt" ||
      hG === "ton thuc"
    ) {
      return {
        startIdx: hasHeaderRow ? 1 : 0,
        hasDvt: false,
        colDvt: -1,
        colTt: 6,
        colTa: 7,
        colDongSp: -1,
        colDhGiuTon: -1
      };
    }

    // Trường hợp 11 cột (Kho Hà Nội: Cột G = ĐVT, Cột H = Tồn thực / TT, Cột I = Tồn ảo / TA)
    if (hG === "dvt" || hG === "don vi tinh" || hI === "ta" || hI === "ton ao" || hH === "tt" || hH === "ton thuc") {
      return {
        startIdx: hasHeaderRow ? 1 : 0,
        hasDvt: true,
        colDvt: 6,
        colTt: 7,
        colTa: 8,
        colDongSp: 9,
        colDhGiuTon: 10
      };
    }

    // Tự động suy luận từ 25 dòng dữ liệu đầu tiên nếu sheet thiếu header
    let gNumeric = 0;
    let gTextUnit = 0;
    let iNumeric = 0;
    let checked = 0;
    for (let i = hasHeaderRow ? 1 : 0; i < rows.length && checked < 25; i++) {
      const r = rows[i] || [];
      if (!String(r[0] || "").trim() || !String(r[4] || "").trim()) continue;
      checked++;
      if (isLikelyNumberString(r[6])) gNumeric++;
      else if (String(r[6] || "").trim()) gTextUnit++;
      if (isLikelyNumberString(r[8])) iNumeric++;
    }

    if (gTextUnit > gNumeric || iNumeric > checked / 2) {
      return {
        startIdx: hasHeaderRow ? 1 : 0,
        hasDvt: true,
        colDvt: 6,
        colTt: 7,
        colTa: 8,
        colDongSp: 9,
        colDhGiuTon: 10
      };
    }

    return {
      startIdx: hasHeaderRow ? 1 : 0,
      hasDvt: false,
      colDvt: -1,
      colTt: 6,
      colTa: 7,
      colDongSp: -1,
      colDhGiuTon: -1
    };
  }

  function isSummaryFooterRow(msp, ten, cl) {
    const fMsp = foldVi(msp);
    const fTen = foldVi(ten);
    const fCl = foldVi(cl);
    const summaryWords = ["tong ton", "tong cong", "total", "tong"];
    return summaryWords.includes(fMsp) || summaryWords.includes(fTen) || summaryWords.includes(fCl);
  }

  /**
   * Tự nhận diện ngày tồn kho từ tên file (VD: "1012.xlsx" -> YYYY-12-10, "09-12-2026.xlsx" -> 2026-12-09)
   */
  function extractDateFromFilename(fileName, fallbackTimeMs) {
    const refDate = fallbackTimeMs ? new Date(fallbackTimeMs) : new Date();
    const refYear = refDate.getFullYear();
    const base = String(fileName || "").replace(/\.[^.]+$/, "").trim();

    function buildIso(y, m, d) {
      const year = Number(y);
      const month = Number(m);
      const day = Number(d);
      if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
      const check = new Date(year, month - 1, day);
      if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) return null;
      return (
        String(year) +
        "-" +
        String(month).padStart(2, "0") +
        "-" +
        String(day).padStart(2, "0")
      );
    }

    // 1. YYYY-MM-DD hoặc YYYYMMDD
    let m = /(?:^|\D)(20\d{2})[-_.\s]?(0[1-9]|1[0-2])[-_.\s]?(0[1-9]|[12]\d|3[01])(?:\D|$)/.exec(base);
    if (m) {
      const iso = buildIso(m[1], m[2], m[3]);
      if (iso) return { isoDate: iso, fromFilename: true };
    }

    // 2. DD-MM-YYYY hoặc DDMMYYYY
    m = /(?:^|\D)(0[1-9]|[12]\d|3[01])[-_.\s]?(0[1-9]|1[0-2])[-_.\s]?(20\d{2})(?:\D|$)/.exec(base);
    if (m) {
      const iso = buildIso(m[3], m[2], m[1]);
      if (iso) return { isoDate: iso, fromFilename: true };
    }

    // 3. DD-MM-YY hoặc DDMMYY (6 chữ số như 101226)
    m = /(?:^|\D)(0[1-9]|[12]\d|3[01])[-_.]?(0[1-9]|1[0-2])[-_.]?(\d{2})(?:\D|$)/.exec(base);
    if (m) {
      const iso = buildIso(2000 + Number(m[3]), m[2], m[1]);
      if (iso) return { isoDate: iso, fromFilename: true };
    }

    // 4. DDMM (4 chữ số như "1012.xlsx", "ton kho 1012.xlsx") hoặc DD-MM / DD.MM
    m = /(?:^|\D)(0?[1-9]|[12]\d|3[01])[-_.](0?[1-9]|1[0-2])(?:\D|$)/.exec(base);
    if (m) {
      const iso = buildIso(refYear, m[2], m[1]);
      if (iso) return { isoDate: iso, fromFilename: true };
    }

    m = /(?:^|\D)(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])(?:\D|$)/.exec(base);
    if (m) {
      const iso = buildIso(refYear, m[2], m[1]);
      if (iso) return { isoDate: iso, fromFilename: true };
    }

    const fallbackIso =
      String(refYear) +
      "-" +
      String(refDate.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(refDate.getDate()).padStart(2, "0");
    return { isoDate: fallbackIso, fromFilename: false };
  }

  async function parseInventoryWorkbook(arrayBuffer, options) {
    const opts = options || {};
    const fileName = String(opts.fileName || "ton-kho.xlsx");
    const dateDetection = extractDateFromFilename(fileName, opts.lastModified);

    const zip = await unzipXlsxEntries(arrayBuffer);
    const workbookXml = await zip.readTextEntry("xl/workbook.xml");
    const relsXml = await zip.readTextEntry("xl/_rels/workbook.xml.rels");
    const sharedStringsXml = await zip.readTextEntry("xl/sharedStrings.xml");

    if (!workbookXml || !relsXml) {
      throw new Error("Cấu trúc file .xlsx không hợp lệ (thiếu xl/workbook.xml).");
    }

    const sharedStrings = parseSharedStringsXml(sharedStringsXml);
    const sheetDefs = parseWorkbookSheets(workbookXml, relsXml);

    const hnRows = [];
    const nmRows = [];
    const sheetReports = [];
    const factoryWarehousesSet = new Set();

    let tongTTHN = 0;
    let tongTAHN = 0;
    let tongTTNM = 0;
    let tongTANM = 0;

    for (let s = 0; s < sheetDefs.length; s++) {
      const def = sheetDefs[s];
      const sheetXml = await zip.readTextEntry(def.entryPath);
      const rows = parseWorksheetRows(sheetXml, sharedStrings, 13);

      if (rows.length === 0) {
        sheetReports.push({
          sheetName: def.name,
          status: "skipped_empty",
          targetLabel: "Bỏ qua (Sheet trống)",
          rowCount: 0,
          sumTT: 0,
          sumTA: 0,
          warehouses: []
        });
        continue;
      }

      // Quy tắc 3: Kiểm tra sheet DDLT... trước tiên để loại bỏ
      if (isDdltOrderSheet(def.name, rows)) {
        sheetReports.push({
          sheetName: def.name,
          status: "skipped_ddlt",
          targetLabel: "Bỏ qua (Đơn hàng DDLT)",
          rowCount: Math.max(0, rows.length - 1),
          sumTT: 0,
          sumTA: 0,
          warehouses: []
        });
        continue;
      }

      const layout = detectSheetLayout(rows);
      let sheetHnCount = 0;
      let sheetNmCount = 0;
      let sheetTT = 0;
      let sheetTA = 0;
      const sheetWarehouses = new Set();

      for (let rIdx = layout.startIdx; rIdx < rows.length; rIdx++) {
        const r = rows[rIdx] || [];
        const msp = String(r[0] != null ? r[0] : "").trim();
        const khoRaw = String(r[4] != null ? r[4] : "").trim();
        if (!msp || !khoRaw) continue;

        const ten = String(r[1] != null ? r[1] : "").trim();
        const bo = String(r[2] != null ? r[2] : "").trim();
        const hoaVan = String(r[3] != null ? r[3] : "").trim();
        const kho = khoRaw.toUpperCase();
        const cl = String(r[5] != null ? r[5] : "").trim();

        if (isSummaryFooterRow(msp, ten, cl)) continue;
        // Bảo vệ thêm nếu dòng có cột A bắt đầu bằng DDLT lọt vào sheet khác
        if (msp.toUpperCase().startsWith("DDLT")) continue;

        const tt = parseNumeric(r[layout.colTt]);
        const ta = parseNumeric(r[layout.colTa]);
        const dvt = layout.colDvt >= 0 ? String(r[layout.colDvt] != null ? r[layout.colDvt] : "").trim() : "";
        const dongSp = layout.colDongSp >= 0 ? String(r[layout.colDongSp] != null ? r[layout.colDongSp] : "").trim() : "";
        const dhGiuTon = layout.colDhGiuTon >= 0 ? String(r[layout.colDhGiuTon] != null ? r[layout.colDhGiuTon] : "").trim() : "";

        sheetWarehouses.add(kho);
        sheetTT += tt;
        sheetTA += ta;

        // Quy tắc 1: Cột E ghi KHN -> Kho Hà Nội
        if (kho === "KHN") {
          hnRows.push([msp, ten, bo, hoaVan, "KHN", cl, dvt, tt, ta, dongSp, dhGiuTon]);
          tongTTHN += tt;
          tongTAHN += ta;
          sheetHnCount++;
        } else {
          // Quy tắc 2: Cột E có tên khác -> Kho Nhà Máy (ghi kèm tên kho)
          nmRows.push([msp, ten, bo, hoaVan, kho, cl, tt, ta]);
          factoryWarehousesSet.add(kho);
          tongTTNM += tt;
          tongTANM += ta;
          sheetNmCount++;
        }
      }

      if (sheetHnCount === 0 && sheetNmCount === 0) {
        sheetReports.push({
          sheetName: def.name,
          status: "skipped_no_valid",
          targetLabel: "Bỏ qua (Không có dòng tồn hợp lệ)",
          rowCount: 0,
          sumTT: 0,
          sumTA: 0,
          warehouses: []
        });
      } else if (sheetHnCount > 0 && sheetNmCount === 0) {
        sheetReports.push({
          sheetName: def.name,
          status: "imported_hn",
          targetLabel: "Nhập Kho Hà Nội (KHN)",
          rowCount: sheetHnCount,
          sumTT: sheetTT,
          sumTA: sheetTA,
          warehouses: Array.from(sheetWarehouses)
        });
      } else if (sheetNmCount > 0 && sheetHnCount === 0) {
        sheetReports.push({
          sheetName: def.name,
          status: "imported_nm",
          targetLabel: "Nhập Kho Nhà Máy",
          rowCount: sheetNmCount,
          sumTT: sheetTT,
          sumTA: sheetTA,
          warehouses: Array.from(sheetWarehouses)
        });
      } else {
        sheetReports.push({
          sheetName: def.name,
          status: "imported_mixed",
          targetLabel: "Nhập Kho Hà Nội & Kho Nhà Máy",
          rowCount: sheetHnCount + sheetNmCount,
          sumTT: sheetTT,
          sumTA: sheetTA,
          warehouses: Array.from(sheetWarehouses)
        });
      }
    }

    if (hnRows.length === 0 && nmRows.length === 0) {
      throw new Error("Không tìm thấy dữ liệu tồn kho hợp lệ nào trong file (cần có cột Mã SP ở cột A và Mã Kho ở cột E).");
    }

    const factoryWarehouses = Array.from(factoryWarehousesSet).sort();
    const skippedNames = sheetReports
      .filter((sr) => sr.status.startsWith("skipped"))
      .map((sr) => sr.sheetName);

    return {
      fileName,
      detectedDate: dateDetection.isoDate,
      dateFromFilename: dateDetection.fromFilename,
      hnRows,
      nmRows,
      sheetReports,
      summary: {
        tongDongHN: hnRows.length,
        tongTTHN,
        tongTAHN,
        tongDongNM: nmRows.length,
        tongTTNM,
        tongTANM,
        cacKhoNM: factoryWarehouses,
        sheetBoQua: skippedNames
      }
    };
  }

  return {
    parseInventoryWorkbook,
    extractDateFromFilename,
    foldVi
  };
});
