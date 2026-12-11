/**
 * Google Apps Script Web App Backend - Quản Lý Tồn Kho Minh Long I
 *
 * Hướng dẫn cài đặt (1 lần):
 * 1. Tạo một file Google Sheet mới (ví dụ: "Tồn Kho Minh Long I - Hàng Ngày").
 * 2. Vào menu Tiện ích mở rộng (Extensions) -> Apps Script.
 * 3. Xóa mã mặc định, dán toàn bộ nội dung file này vào Code.gs và nhấn Lưu (Ctrl+S).
 * 4. Nhấn Triển khai (Deploy) -> Tùy chọn triển khai mới (New deployment):
 *    - Loại: Ứng dụng web (Web app)
 *    - Thực thi dưới dạng (Execute as): Tôi (Me)
 *    - Người có quyền truy cập (Who has access): Bất kỳ ai (Anyone)
 * 5. Sao chép URL Web App và dán vào mục "Kết nối Google Sheets" trên Web Tồn Kho.
 *
 * Cơ chế lưu trữ nhẹ Google Sheet:
 * - Tự động tạo 4 sheet: KhoHaNoi, KhoNhaMay, ThongTinTonKho, NhatKyCapNhat.
 * - Mỗi lần đẩy file mới sẽ ghi đè bản tồn kho mới nhất (giữ nguyên số 0 đầu mã SP)
 *   và chỉ ghi 1 dòng tóm tắt vào NhatKyCapNhat để tra cứu lịch sử cập nhật.
 */

var SHEET_HN = "KhoHaNoi";
var SHEET_NM = "KhoNhaMay";
var SHEET_META = "ThongTinTonKho";
var SHEET_LOG = "NhatKyCapNhat";

var HEADERS_HN = [
  "Mã Sản Phẩm",
  "Tên Sản Phẩm",
  "Bộ",
  "Hoa Văn",
  "Kho",
  "CL",
  "ĐVT",
  "Tồn Thực (TT)",
  "Tồn Ảo (TA)",
  "Dòng Sản Phẩm",
  "ĐH Đang Giữ Tồn"
];

var HEADERS_NM = [
  "Mã Sản Phẩm",
  "Tên Sản Phẩm",
  "Bộ",
  "Hoa Văn",
  "Kho",
  "CL",
  "Tồn Thực (TT)",
  "Tồn Ảo (TA)"
];

var HEADERS_META = ["Khoa", "GiaTri"];

var HEADERS_LOG = [
  "Thời Điểm Cập Nhật",
  "Ngày Tồn Kho",
  "Tên File",
  "Dòng Kho HN",
  "TT Kho HN",
  "TA Kho HN",
  "Dòng Kho NM",
  "TT Kho NM",
  "TA Kho NM",
  "Danh Sách Kho NM",
  "Sheet Bỏ Qua"
];

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSpreadsheet_() {
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error("Script này cần được gắn trực tiếp trong Google Sheet (Extensions -> Apps Script).");
  }
  return active;
}

function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureAllSheets_(ss) {
  ensureSheet_(ss, SHEET_HN, HEADERS_HN);
  ensureSheet_(ss, SHEET_NM, HEADERS_NM);
  ensureSheet_(ss, SHEET_META, HEADERS_META);
  ensureSheet_(ss, SHEET_LOG, HEADERS_LOG);
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : "bootstrap";
    var ss = getSpreadsheet_();
    ensureAllSheets_(ss);

    if (action === "ping") {
      return jsonResponse_({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId(),
        spreadsheetUrl: ss.getUrl(),
        meta: readMeta_(ss)
      });
    }

    if (action === "meta") {
      return jsonResponse_({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        meta: readMeta_(ss),
        logs: readLogs_(ss)
      });
    }

    return jsonResponse_({
      ok: true,
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      meta: readMeta_(ss),
      logs: readLogs_(ss),
      hnRows: readInventorySheet_(ss, SHEET_HN, 11, [7, 8]),
      nmRows: readInventorySheet_(ss, SHEET_NM, 8, [6, 7])
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var body = JSON.parse(raw);
    var action = String(body.action || "");
    var ss = getSpreadsheet_();
    ensureAllSheets_(ss);

    if (action === "writeSheetBatch") {
      var target = String(body.target || "");
      if (target !== SHEET_HN && target !== SHEET_NM) {
        return jsonResponse_({ ok: false, error: "Sheet đích không hợp lệ: " + target });
      }
      var headers = target === SHEET_HN ? HEADERS_HN : HEADERS_NM;
      var sheet = ensureSheet_(ss, target, headers);
      var rows = Array.isArray(body.rows) ? body.rows : [];
      var reset = Boolean(body.reset);
      var startRow = Number(body.startRow) || 2;
      var totalExpected = Number(body.totalRows) || rows.length;

      if (reset) {
        var existingLast = sheet.getLastRow();
        if (existingLast > 1) {
          sheet.getRange(2, 1, existingLast - 1, headers.length).clearContent();
        }
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        if (totalExpected > 0) {
          // Định dạng cột A (MSP) và cột E (Kho) dạng văn bản thuần để giữ nguyên số 0 đầu mã SP
          sheet.getRange(2, 1, totalExpected, 1).setNumberFormat("@");
          sheet.getRange(2, 5, totalExpected, 1).setNumberFormat("@");
        }
      }

      if (rows.length > 0) {
        var colCount = headers.length;
        var normalized = new Array(rows.length);
        for (var i = 0; i < rows.length; i++) {
          var src = rows[i] || [];
          var line = new Array(colCount);
          for (var c = 0; c < colCount; c++) {
            line[c] = src[c] != null ? src[c] : "";
          }
          normalized[i] = line;
        }
        sheet.getRange(startRow, 1, normalized.length, colCount).setValues(normalized);
      }

      // Cắt bớt các dòng thừa phía dưới nếu lần cập nhật mới ít dòng hơn lần cũ
      if (body.isLastChunk) {
        var desiredLastRow = Math.max(1, 1 + totalExpected);
        var currentMax = sheet.getLastRow();
        if (currentMax > desiredLastRow) {
          sheet.getRange(desiredLastRow + 1, 1, currentMax - desiredLastRow, headers.length).clearContent();
        }
      }

      SpreadsheetApp.flush();
      return jsonResponse_({
        ok: true,
        target: target,
        written: rows.length,
        startRow: startRow
      });
    }

    if (action === "finalizeUpdate") {
      var meta = body.meta || {};
      writeMeta_(ss, meta);
      appendLog_(ss, meta);
      SpreadsheetApp.flush();
      return jsonResponse_({
        ok: true,
        meta: readMeta_(ss),
        logs: readLogs_(ss)
      });
    }

    return jsonResponse_({ ok: false, error: "Hành động không hợp lệ: " + action });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}

function readInventorySheet_(ss, name, colCount, numericCols) {
  var sheet = ss.getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rowCount = sheet.getLastRow() - 1;
  var display = sheet.getRange(2, 1, rowCount, colCount).getDisplayValues();
  var raw = sheet.getRange(2, 1, rowCount, colCount).getValues();
  var numMap = {};
  for (var n = 0; n < numericCols.length; n++) {
    numMap[numericCols[n]] = true;
  }

  var out = [];
  for (var i = 0; i < display.length; i++) {
    var dRow = display[i];
    var msp = String(dRow[0] || "").trim();
    if (!msp) continue;
    var item = new Array(colCount);
    for (var c = 0; c < colCount; c++) {
      if (numMap[c]) {
        var v = Number(raw[i][c]);
        item[c] = isNaN(v) ? 0 : v;
      } else {
        item[c] = String(dRow[c] || "").trim();
      }
    }
    out.push(item);
  }
  return out;
}

function readMeta_(ss) {
  var sheet = ss.getSheetByName(SHEET_META);
  var out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
  for (var i = 0; i < rows.length; i++) {
    var k = String(rows[i][0] || "").trim();
    if (!k) continue;
    out[k] = rows[i][1];
  }
  return out;
}

function writeMeta_(ss, meta) {
  var sheet = ensureSheet_(ss, SHEET_META, HEADERS_META);
  var keys = [
    "ngayTonKho",
    "tenFile",
    "capNhatLuc",
    "tongDongHN",
    "tongTTHN",
    "tongTAHN",
    "tongDongNM",
    "tongTTNM",
    "tongTANM",
    "cacKhoNM",
    "sheetBoQua"
  ];
  var rows = [];
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    rows.push([k, meta[k] != null ? String(meta[k]) : ""]);
  }
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).clearContent();
  }
  sheet.getRange(2, 1, rows.length, 2).setValues(rows);
}

function appendLog_(ss, meta) {
  var sheet = ensureSheet_(ss, SHEET_LOG, HEADERS_LOG);
  sheet.appendRow([
    String(meta.capNhatLuc || new Date().toISOString()),
    "'" + String(meta.ngayTonKho || ""),
    String(meta.tenFile || ""),
    Number(meta.tongDongHN || 0),
    Number(meta.tongTTHN || 0),
    Number(meta.tongTAHN || 0),
    Number(meta.tongDongNM || 0),
    Number(meta.tongTTNM || 0),
    Number(meta.tongTANM || 0),
    String(meta.cacKhoNM || ""),
    String(meta.sheetBoQua || "")
  ]);
  // Giữ tối đa 200 dòng lịch sử gần nhất để file Google Sheet luôn nhẹ
  var last = sheet.getLastRow();
  if (last > 201) {
    sheet.deleteRows(2, last - 201);
  }
}

function readLogs_(ss) {
  var sheet = ss.getSheetByName(SHEET_LOG);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var count = sheet.getLastRow() - 1;
  var start = Math.max(2, sheet.getLastRow() - 29);
  var numRows = sheet.getLastRow() - start + 1;
  var rows = sheet.getRange(start, 1, numRows, 11).getDisplayValues();
  var out = [];
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i];
    if (!r[0] && !r[1]) continue;
    out.push({
      capNhatLuc: r[0],
      ngayTonKho: r[1],
      tenFile: r[2],
      tongDongHN: Number(r[3]) || 0,
      tongTTHN: Number(r[4]) || 0,
      tongTAHN: Number(r[5]) || 0,
      tongDongNM: Number(r[6]) || 0,
      tongTTNM: Number(r[7]) || 0,
      tongTANM: Number(r[8]) || 0,
      cacKhoNM: r[9] || "",
      sheetBoQua: r[10] || ""
    });
  }
  return out;
}
