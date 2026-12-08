/**
 * Google Apps Script Web App Backend cho Ứng dụng Báo giá Minh Long I
 * Hướng dẫn triển khai:
 * 1. Mở Google Sheet -> Tiện ích mở rộng (Extensions) -> Apps Script
 * 2. Dán toàn bộ mã này vào Code.gs và Lưu (Ctrl+S)
 * 3. Nhấn Triển khai (Deploy) -> Tùy chọn triển khai mới (New deployment) -> Loại: Ứng dụng web (Web app)
 *    - Thực thi dưới dạng (Execute as): Tôi (Me)
 *    - Người có quyền truy cập (Who has access): Bất kỳ ai (Anyone)
 * 4. Sao chép URL Web App và dán vào mục "Cấu hình Google Sheets" trên web báo giá.
 */

var FALLBACK_SPREADSHEET_ID = "1zFyuoilawTcTmjXGaNyMf06ANJdiF8U8iOuSkPq3INM";
var DEFAULT_ADMIN_HASH = "ccf43a0f99e500a8374dcaf7ddd3de0b4c883c93af3b83b1a822258ec2dc905d";

function sha256Hex_(str) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str || ""), Utilities.Charset.UTF_8);
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i];
    if (b < 0) b += 256;
    var h = b.toString(16);
    out.push(h.length === 1 ? "0" + h : h);
  }
  return out.join("");
}

function getConfiguredAdminPassword_(ss) {
  var sheet = ss.getSheetByName("CauHinh");
  if (!sheet || sheet.getLastRow() < 2) return "";
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || "").trim() === "admin_password") {
      return String(rows[i][1] || "").trim();
    }
  }
  return "";
}

function verifyAdmin_(ss, inputPassword) {
  var pwd = String(inputPassword == null ? "" : inputPassword);
  if (!pwd) return false;
  var configured = getConfiguredAdminPassword_(ss);
  if (configured) {
    return pwd === configured || sha256Hex_(pwd) === configured;
  }
  return sha256Hex_(pwd) === DEFAULT_ADMIN_HASH;
}

function updateAdminPassword_(ss, newPassword) {
  var sheet = ss.getSheetByName("CauHinh");
  if (!sheet) throw new Error("Không tìm thấy sheet CauHinh");
  var clean = String(newPassword || "").trim();
  if (clean.length < 4) throw new Error("Mật khẩu mới phải có ít nhất 4 ký tự");
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var keys = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < keys.length; i++) {
      if (String(keys[i][0] || "").trim() === "admin_password") {
        sheet.getRange(i + 2, 2).setValue(clean);
        return true;
      }
    }
  }
  sheet.appendRow(["admin_password", clean, "Mật khẩu Admin xem lịch sử báo giá (chỉ kiểm tra ở máy chủ, không gửi ra web)"]);
  return true;
}

function getSpreadsheet_() {
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  return SpreadsheetApp.openById(FALLBACK_SPREADSHEET_ID);
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function foldVi_(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function isHiddenFromPublic_(q) {
  if (!q) return false;
  var p = q.payload || {};
  var fields = [q.tenNvkd, p.tenNvkd, q.tenKhachHang, p.tenKhachHang, q.nguoiLienHe, p.nguoiLienHe];
  for (var i = 0; i < fields.length; i++) {
    if (foldVi_(fields[i]).indexOf("nguyen duc anh") !== -1) {
      return true;
    }
  }
  return false;
}

function readPublicQuotes_(ss) {
  var all = readQuotes_(ss);
  var out = [];
  for (var i = 0; i < all.length; i++) {
    if (!isHiddenFromPublic_(all[i])) {
      out.push(all[i]);
    }
  }
  return out;
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : "bootstrap";
    var ss = getSpreadsheet_();

    if (action === "ping") {
      var prodSheet = ss.getSheetByName("SanPham");
      return jsonResponse_({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId(),
        productCount: prodSheet ? Math.max(0, prodSheet.getLastRow() - 1) : 0
      });
    }

    if (action === "products") {
      return jsonResponse_({ ok: true, products: readProducts_(ss) });
    }

    if (action === "quotes") {
      return jsonResponse_({ ok: true, quotes: readPublicQuotes_(ss) });
    }

    if (action === "settings") {
      return jsonResponse_({ ok: true, settings: readSettings_(ss) });
    }

    if (action === "image") {
      var msp = (e && e.parameter && e.parameter.msp) ? String(e.parameter.msp).trim() : "";
      if (!msp) return jsonResponse_({ ok: false, error: "Thiếu mã MSP" });
      var imgUrl = "https://product.minhlong.com/product/" + encodeURIComponent(msp) + "/avatar.png";
      var resp = UrlFetchApp.fetch(imgUrl, {
        muteHttpExceptions: true,
        headers: { "User-Agent": "Mozilla/5.0" }
      });
      var code = resp.getResponseCode();
      if (code === 200) {
        var blob = resp.getBlob();
        return jsonResponse_({
          ok: true,
          contentType: blob.getContentType() || "image/png",
          base64: Utilities.base64Encode(resp.getContent())
        });
      }
      return jsonResponse_({ ok: false, error: "HTTP " + code });
    }

    // Default: bootstrap (trả về products, settings và lịch sử công khai đã ẩn báo giá riêng của Admin)
    return jsonResponse_({
      ok: true,
      spreadsheetName: ss.getName(),
      products: readProducts_(ss),
      settings: readSettings_(ss),
      quotes: readPublicQuotes_(ss)
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    var body = JSON.parse(raw);
    var action = body.action || "";
    var ss = getSpreadsheet_();

    if (action === "adminLogin" || action === "getQuotes") {
      if (!verifyAdmin_(ss, body.password)) {
        return jsonResponse_({ ok: false, unauthorized: true, error: "Mật khẩu Admin không đúng" });
      }
      return jsonResponse_({ ok: true, quotes: readQuotes_(ss) });
    }

    if (action === "changeAdminPassword") {
      if (!verifyAdmin_(ss, body.password)) {
        return jsonResponse_({ ok: false, unauthorized: true, error: "Mật khẩu Admin hiện tại không đúng" });
      }
      updateAdminPassword_(ss, body.newPassword);
      return jsonResponse_({ ok: true });
    }

    if (action === "saveQuote") {
      var saveRes = saveQuote_(ss, body.quote || {});
      return jsonResponse_({ ok: true, id: saveRes.id, createdNew: saveRes.createdNew });
    }

    if (action === "deleteQuote") {
      if (!verifyAdmin_(ss, body.password)) {
        return jsonResponse_({ ok: false, unauthorized: true, error: "Chỉ Admin mới có quyền xóa báo giá" });
      }
      var deleted = deleteQuote_(ss, String(body.id || ""));
      return jsonResponse_({ ok: true, deleted: deleted });
    }

    if (action === "saveSettings") {
      saveSettings_(ss, body.settings || {});
      return jsonResponse_({ ok: true });
    }

    if (action === "upsertProduct") {
      var msp = upsertProduct_(ss, body.product || {});
      return jsonResponse_({ ok: true, msp: msp });
    }

    return jsonResponse_({ ok: false, error: "Hành động không hợp lệ: " + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function readProducts_(ss) {
  var sheet = ss.getSheetByName("SanPham");
  if (!sheet || sheet.getLastRow() < 2) return [];
  var lastRow = sheet.getLastRow();
  // Dùng getDisplayValues cho cột A để luôn giữ số 0 ở đầu mã MSP
  var displayValues = sheet.getRange(2, 1, lastRow - 1, 7).getDisplayValues();
  var rawValues = sheet.getRange(2, 7, lastRow - 1, 1).getValues();
  var list = [];
  for (var i = 0; i < displayValues.length; i++) {
    var r = displayValues[i];
    var msp = String(r[0] || "").trim();
    if (!msp) continue;
    var gia = Number(rawValues[i][0]) || 0;
    list.push({
      msp: msp,
      ten: String(r[1] || "").trim(),
      bo: String(r[2] || "").trim(),
      hoaVan: String(r[3] || "").trim(),
      dvt: String(r[4] || "").trim(),
      cl: String(r[5] || "").trim(),
      gia: gia
    });
  }
  return list;
}

function readSettings_(ss) {
  var sheet = ss.getSheetByName("CauHinh");
  var settings = {};
  if (!sheet || sheet.getLastRow() < 2) return settings;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
  for (var i = 0; i < rows.length; i++) {
    var key = String(rows[i][0] || "").trim();
    if (!key || key === "admin_password") continue;
    settings[key] = rows[i][1];
  }
  return settings;
}

function saveSettings_(ss, settings) {
  var sheet = ss.getSheetByName("CauHinh");
  if (!sheet) return;
  var lastRow = sheet.getLastRow();
  var existing = {};
  if (lastRow >= 2) {
    var keys = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < keys.length; i++) {
      var k = String(keys[i][0] || "").trim();
      if (k) existing[k] = i + 2;
    }
  }
  Object.keys(settings).forEach(function (key) {
    if (key === "admin_password") return;
    var val = settings[key] == null ? "" : String(settings[key]);
    if (existing[key]) {
      sheet.getRange(existing[key], 2).setValue(val);
    } else {
      sheet.appendRow([key, val, ""]);
    }
  });
}

function readQuotes_(ss) {
  var sheet = ss.getSheetByName("LichSuBaoGia");
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 18).getDisplayValues();
  var quotes = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || "").trim();
    if (!id) continue;
    var payload = null;
    try {
      payload = r[16] ? JSON.parse(r[16]) : null;
    } catch (err) {
      payload = null;
    }
    quotes.push({
      id: id,
      soBg: r[1],
      ngayBg: r[2],
      tenKhachHang: r[3],
      nguoiLienHe: r[4],
      diaChi: r[5],
      telKh: r[6],
      tenNvkd: r[7],
      telNvkd: r[8],
      emailNvkd: r[9],
      chietKhauMacDinh: Number(r[10]) || 0,
      vatPercent: Number(r[11]) || 8,
      tongSl: Number(r[12]) || 0,
      tongTruocVat: Number(r[13]) || 0,
      tienVat: Number(r[14]) || 0,
      tongThanhToan: Number(r[15]) || 0,
      payload: payload,
      updatedAt: r[17]
    });
  }
  quotes.sort(function (a, b) {
    return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
  });
  return quotes;
}

function normalizeQuoteForCompare_(q) {
  if (!q || typeof q !== "object") return "";
  var copy = JSON.parse(JSON.stringify(q));
  delete copy.id;
  delete copy.updatedAt;
  return JSON.stringify(copy);
}

function saveQuote_(ss, q) {
  var sheet = ss.getSheetByName("LichSuBaoGia");
  if (!sheet) throw new Error("Không tìm thấy sheet LichSuBaoGia");
  var requestedId = String(q.id || "").trim();
  var id = requestedId || Utilities.getUuid();
  var createdNew = !requestedId;

  var lastRow = sheet.getLastRow();
  if (requestedId && lastRow >= 2) {
    var existingRows = sheet.getRange(2, 1, lastRow - 1, 17).getDisplayValues();
    for (var i = 0; i < existingRows.length; i++) {
      if (String(existingRows[i][0] || "").trim() === requestedId) {
        var oldPayload = null;
        try {
          oldPayload = existingRows[i][16] ? JSON.parse(existingRows[i][16]) : null;
        } catch (err) {
          oldPayload = null;
        }
        if (oldPayload && normalizeQuoteForCompare_(oldPayload) === normalizeQuoteForCompare_(q)) {
          // Nội dung không thay đổi: giữ nguyên bản cũ, không ghi đè và không nhân đôi
          return { id: requestedId, createdNew: false };
        }
        // Đã chỉnh sửa trên báo giá cũ: cấp ID mới để lưu thành 1 bản mới, tuyệt đối không sửa bản cũ
        id = Utilities.getUuid();
        createdNew = true;
        break;
      }
    }
  }

  q.id = id;
  var nowIso = new Date().toISOString();
  var payloadStr = JSON.stringify(q);

  var rowValues = [
    "'" + id,
    "'" + String(q.soBg || ""),
    "'" + String(q.ngayBg || ""),
    String(q.tenKhachHang || ""),
    String(q.nguoiLienHe || ""),
    String(q.diaChi || ""),
    "'" + String(q.telKh || ""),
    String(q.tenNvkd || ""),
    "'" + String(q.telNvkd || ""),
    String(q.emailNvkd || ""),
    Number(q.chietKhauMacDinh || 0),
    Number(q.vatPercent != null ? q.vatPercent : 8),
    Number(q.tongSl || 0),
    Number(q.tongTruocVat || 0),
    Number(q.tienVat || 0),
    Number(q.tongThanhToan || 0),
    payloadStr,
    nowIso
  ];

  sheet.appendRow(rowValues);
  return { id: id, createdNew: createdNew };
}

function deleteQuote_(ss, id) {
  var sheet = ss.getSheetByName("LichSuBaoGia");
  if (!sheet || sheet.getLastRow() < 2) return false;
  var ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0] || "").trim() === id) {
      sheet.deleteRow(i + 2);
      return true;
    }
  }
  return false;
}

function upsertProduct_(ss, p) {
  var sheet = ss.getSheetByName("SanPham");
  if (!sheet) throw new Error("Không tìm thấy sheet SanPham");
  var msp = String(p.msp || "").trim();
  if (!msp) throw new Error("Thiếu mã sản phẩm (MSP)");

  var rowValues = [
    "'" + msp,
    String(p.ten || ""),
    String(p.bo || ""),
    String(p.hoaVan || ""),
    String(p.dvt || "Cái"),
    String(p.cl || "L1"),
    Number(p.gia || 0)
  ];

  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var codes = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < codes.length; i++) {
      if (String(codes[i][0] || "").trim().toUpperCase() === msp.toUpperCase()) {
        sheet.getRange(i + 2, 1, 1, 7).setValues([rowValues]);
        return msp;
      }
    }
  }
  sheet.appendRow(rowValues);
  return msp;
}
