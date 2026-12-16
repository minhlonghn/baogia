(function () {
  const cfg = window.LOAN_CONFIG;
  const matcher = window.LoanCatalogMatcher;

  let tesseractPromise = null;

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => loadImageFromDataUrl(reader.result).then(resolve, reject);
      reader.onerror = () => reject(new Error("Lỗi mở file ảnh"));
      reader.readAsDataURL(file);
    });
  }

  function loadImageFromDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Không đọc được file ảnh"));
      img.src = dataUrl;
    });
  }

  function renderRotatedCanvas(img, maxDim, rotateDeg, enhanceContrast) {
    const rad = ((rotateDeg % 360) * Math.PI) / 180;
    const swap = Math.abs(rotateDeg % 180) === 90;
    const srcW = swap ? img.height : img.width;
    const srcH = swap ? img.width : img.height;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, dstW, dstH);

    ctx.save();
    ctx.translate(dstW / 2, dstH / 2);
    ctx.rotate(rad);
    const drawW = swap ? dstH : dstW;
    const drawH = swap ? dstW : dstH;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    if (enhanceContrast) {
      const imgData = ctx.getImageData(0, 0, dstW, dstH);
      const d = imgData.data;
      // Nâng tương phản nhẹ để đọc tốt ảnh chụp tờ giấy thiếu sáng
      const factor = 1.45;
      for (let i = 0; i < d.length; i += 4) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const boosted = Math.max(0, Math.min(255, (gray - 115) * factor + 135));
        d[i] = boosted;
        d[i + 1] = boosted;
        d[i + 2] = boosted;
      }
      ctx.putImageData(imgData, 0, 0);
    }

    return canvas;
  }

  async function preparePhotoAssets(file, rotateDeg = 0) {
    const img = await loadImageFromFile(file);
    const aiCanvas = renderRotatedCanvas(img, 1600, rotateDeg, false);
    const ocrCanvas = renderRotatedCanvas(img, 1800, rotateDeg, true);
    const thumbCanvas = renderRotatedCanvas(img, 540, rotateDeg, false);

    const previewDataUrl = aiCanvas.toDataURL("image/jpeg", 0.86);
    const ocrDataUrl = ocrCanvas.toDataURL("image/png");
    let thumbDataUrl = thumbCanvas.toDataURL("image/jpeg", 0.58);
    if (thumbDataUrl.length > 32000) {
      thumbDataUrl = thumbCanvas.toDataURL("image/jpeg", 0.42);
    }

    return {
      previewDataUrl,
      aiBase64: previewDataUrl.split(",")[1] || "",
      ocrDataUrl,
      thumbDataUrl: thumbDataUrl.length <= 36000 ? thumbDataUrl : ""
    };
  }

  function compressImageToBudget(img, maxChars = 22000) {
    const presets = [
      [800, 0.72],
      [720, 0.62],
      [600, 0.52],
      [480, 0.44],
      [380, 0.36],
      [320, 0.30],
      [260, 0.26],
      [220, 0.22]
    ];
    let smallest = "";
    for (let i = 0; i < presets.length; i++) {
      const [maxDim, quality] = presets[i];
      const canvas = renderRotatedCanvas(img, maxDim, 0, false);
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (!smallest || dataUrl.length < smallest.length) {
        smallest = dataUrl;
      }
      if (dataUrl.length <= maxChars) {
        return dataUrl;
      }
    }
    return smallest;
  }

  async function compressProofPhoto(file, maxChars = 22000) {
    const img = await loadImageFromFile(file);
    return compressImageToBudget(img, maxChars);
  }

  async function recompressDataUrl(dataUrl, maxChars = 18000) {
    const str = String(dataUrl || "");
    if (!str || str.length <= maxChars) return str;
    try {
      const img = await loadImageFromDataUrl(str);
      const compressed = compressImageToBudget(img, maxChars);
      return compressed && compressed.length < str.length ? compressed : str;
    } catch {
      return str;
    }
  }

  function toIsoDate(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/.exec(s);
    if (!m) return "";
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    let yyyy = m[3];
    if (yyyy.length === 2) yyyy = "20" + yyyy;
    return `${yyyy}-${mm}-${dd}`;
  }

  function addDaysIso(isoDate, days) {
    const clean = toIsoDate(isoDate) || new Date().toISOString().slice(0, 10);
    const [y, m, d] = clean.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + (Number(days) || 0)));
    return dt.toISOString().slice(0, 10);
  }

  function normalizeParsedResult(rawParsed) {
    const p = rawParsed && typeof rawParsed === "object" ? rawParsed : {};
    const dateFromSoPhieu = toIsoDate(p.soPhieu);
    const ngayMuon = toIsoDate(p.ngayMuon) || dateFromSoPhieu || new Date().toISOString().slice(0, 10);
    const ngayDuKienTra = toIsoDate(p.ngayDuKienTra) || addDaysIso(ngayMuon, cfg.DEFAULT_LOAN_DAYS || 15);
    const ngayTraThucTe = toIsoDate(p.ngayTraThucTe);

    let soPhieu = String(p.soPhieu || "").trim();
    if (!soPhieu && ngayMuon) {
      const parts = ngayMuon.split("-");
      soPhieu = `${parts[2]}/${parts[1]}/${parts[0]}`;
    }

    const rawItems = Array.isArray(p.items) ? p.items : [];
    const items = rawItems.map((it) => {
      const matched = matcher.matchExtractedItem(it);
      const prod = matched.product;
      const sl = Math.max(1, Number(it.sl) || 1);
      return {
        msp: prod ? prod.msp : String(it.msp || "").trim(),
        ten: prod ? prod.ten : String(it.ten || "").trim(),
        bo: prod ? prod.bo : String(it.bo || "").trim(),
        hoaVan: prod ? prod.hoaVan : String(it.hoaVan || "").trim(),
        dvt: prod ? prod.dvt : String(it.dvt || "Cái"),
        cl: prod ? prod.cl : String(it.cl || "L1"),
        sl,
        slDaTra: ngayTraThucTe ? sl : 0,
        ngayTraDong: ngayTraThucTe || "",
        ghiChu: String(it.ghiChu || "").trim(),
        ocrRawMsp: String(it.msp || "").trim(),
        ocrRawTen: String(it.ten || "").trim(),
        matchConfidence: matched.confidence,
        matchReason: matched.matchReason
      };
    });

    return {
      soPhieu,
      pbYeuCau: String(p.pbYeuCau || cfg.DEFAULT_DEPARTMENT || "KINH DOANH HÀ NỘI").trim(),
      ngayMuon,
      ngayDuKienTra,
      ngayTraThucTe,
      mucDichMuon: String(p.mucDichMuon || "Mượn mẫu").trim(),
      nguoiYeuCau: String(p.nguoiYeuCau || "").trim(),
      nguoiNhan: String(p.nguoiNhan || "").trim(),
      ghiChu: String(p.ghiChu || "").trim(),
      items
    };
  }

  async function callGeminiDirect(apiKey, base64, mimeType) {
    const promptText =
      "Bạn đang đọc ảnh chụp tờ 'PHIẾU YÊU CẦU MƯỢN & GIA HẠN SẢN PHẨM (BM-01/QĐ/KD/005)' của Công ty TNHH Minh Long I.\n" +
      "Chú ý: cột MÃ SP bên trái có thể bị kẹp giấy che mất phần đầu (chỉ thấy các ký tự cuối như '...03', '...CH', '...V03', '...22068'). Hãy giữ nguyên phần mã nhìn thấy.\n" +
      "Mục 'MỤC ĐÍCH MƯỢN' nếu các dòng dưới đánh dấu nháy giống dòng trên thì ghi rõ mục đích đó (ví dụ 'Mượn mẫu').\n" +
      "Trả về DUY NHẤT JSON hợp lệ (không markdown) theo cấu trúc:\n" +
      "{ \"soPhieu\": \"\", \"pbYeuCau\": \"KINH DOANH HÀ NỘI\", \"ngayMuon\": \"DD/MM/YYYY\", \"ngayDuKienTra\": \"DD/MM/YYYY\", \"ngayTraThucTe\": \"\", \"mucDichMuon\": \"Mượn mẫu\", \"nguoiYeuCau\": \"\", \"nguoiNhan\": \"\", \"ghiChu\": \"\", \"items\": [ { \"msp\": \"\", \"ten\": \"\", \"bo\": \"\", \"hoaVan\": \"\", \"cl\": \"L1\", \"sl\": 1, \"ghiChu\": \"\" } ] }";

    const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
    let lastErr = "Không kết nối được Gemini Vision";

    for (let i = 0; i < models.length; i++) {
      const endpoint =
        `https://generativelanguage.googleapis.com/v1beta/models/${models[i]}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: promptText },
                { inline_data: { mime_type: mimeType || "image/jpeg", data: base64 } }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json"
          }
        })
      });
      if (res.ok) {
        const data = await res.json();
        const rawOut =
          data &&
          data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          data.candidates[0].content.parts &&
          data.candidates[0].content.parts[0] &&
          data.candidates[0].content.parts[0].text;
        if (rawOut) {
          const cleaned = String(rawOut).replace(/```json|```/gi, "").trim();
          return JSON.parse(cleaned);
        }
      } else {
        const errTxt = await res.text();
        lastErr = `Gemini HTTP ${res.status}: ${errTxt.slice(0, 180)}`;
      }
    }
    throw new Error(lastErr);
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error("Không nạp được thư viện OCR Tesseract.js"));
      };
      script.onerror = () => reject(new Error("Không tải được Tesseract OCR từ CDN"));
      document.head.appendChild(script);
    });
    return tesseractPromise;
  }

  function parseRawOcrText(rawText) {
    const text = String(rawText || "");
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

    const allDates = text.match(/\b\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\b/g) || [];
    let soPhieu = "";
    const soPhieuLine = lines.find((l) => /so\s*phieu/i.test(matcher.foldVi(l)));
    if (soPhieuLine) {
      const dm = /\b(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|ML[-\w\/]+)\b/i.exec(soPhieuLine);
      if (dm) soPhieu = dm[1];
    }
    if (!soPhieu && allDates.length) soPhieu = allDates[0];

    let ngayMuon = toIsoDate(soPhieu) || (allDates[0] ? toIsoDate(allDates[0]) : "");
    let ngayDuKienTra = "";
    for (let i = 0; i < allDates.length; i++) {
      const iso = toIsoDate(allDates[i]);
      if (iso && iso !== ngayMuon) {
        ngayDuKienTra = iso;
        break;
      }
    }

    let pbYeuCau = cfg.DEFAULT_DEPARTMENT || "KINH DOANH HÀ NỘI";
    const pbLine = lines.find((l) => /yeu\s*cau|kinh\s*doanh/i.test(matcher.foldVi(l)));
    if (pbLine && /kinh\s*doanh\s*ha\s*noi/i.test(matcher.foldVi(pbLine))) {
      pbYeuCau = "KINH DOANH HÀ NỘI";
    }

    const boRegex = /\b(DUONGSINH|HEALTHY\s*COOK|MAUDON\s*IFP|MAU\s*DON|HCUNG|BINH\s*HOA|BINHHOA|JAS|CAME|SEN|SAGO|COR|TIEP|TZA|ANNA|DAISY)\b/i;
    const prodLineRegex = /(bo\s*tra|bo\s*do\s*an|bo\s*ban\s*an|ly\s*su|binh\s*hoa|ca\s*tra|chen|tach|dia|tho|to\s+\d)/i;
    const items = [];

    lines.forEach((line) => {
      const folded = matcher.foldVi(line);
      if (/phieu\s*yeu\s*cau|muc\s*dich|ngay\s*du\s*kien|ky\s*va\s*ghi|pb\/bp/i.test(folded)) return;
      if (!boRegex.test(folded) && !prodLineRegex.test(folded)) return;

      const boMatch = boRegex.exec(folded);
      const bo = boMatch ? boMatch[1].toUpperCase() : "";
      const l1Match = /\b(L[12])\s+(\d{1,4})\b/i.exec(line);
      const sl = l1Match ? Number(l1Match[2]) : 1;
      const cl = l1Match ? l1Match[1].toUpperCase() : "L1";
      const mspMatch = /^(\d{1,3}[A-Z0-9.]{0,8}|[A-Z0-9]{4,12})\b/.exec(line);
      const msp = mspMatch ? mspMatch[1] : "";

      items.push({
        msp,
        ten: line,
        bo,
        hoaVan: "",
        cl,
        sl,
        ghiChu: ""
      });
    });

    return {
      soPhieu,
      pbYeuCau,
      ngayMuon,
      ngayDuKienTra,
      mucDichMuon: /muon\s*mau/i.test(matcher.foldVi(text)) ? "Mượn mẫu" : "Mượn mẫu",
      nguoiYeuCau: "",
      nguoiNhan: "",
      ghiChu: "",
      items
    };
  }

  async function extractLoanFromAssets(assets, options = {}) {
    const sync = window.SheetsSync;
    const localKey = (localStorage.getItem(cfg.STORAGE_KEYS.GEMINI_KEY_LOCAL) || "").trim();
    const forceOcr = options.mode === "ocr";

    if (!forceOcr) {
      if (localKey) {
        try {
          const raw = await callGeminiDirect(localKey, assets.aiBase64, "image/jpeg");
          return {
            engine: "gemini-local",
            engineLabel: "Gemini Vision AI",
            rawText: "",
            parsed: normalizeParsedResult(raw)
          };
        } catch (err) {
          if (options.mode === "ai") throw err;
        }
      }

      if (sync && typeof sync.parseLoanImageRemote === "function" && sync.hasServerGeminiKey()) {
        try {
          const raw = await sync.parseLoanImageRemote(assets.aiBase64, "image/jpeg");
          return {
            engine: "gemini-server",
            engineLabel: "Gemini Vision AI (Sheet)",
            rawText: "",
            parsed: normalizeParsedResult(raw)
          };
        } catch (err) {
          if (options.mode === "ai") throw err;
        }
      }
    }

    // Fallback tự động không cần API Key: OCR ngay trên trình duyệt bằng Tesseract.js
    const Tesseract = await loadTesseract();
    const result = await Tesseract.recognize(assets.ocrDataUrl || assets.previewDataUrl, "vie+eng", {
      logger: (m) => {
        if (options.onProgress && m && m.status) {
          options.onProgress(m.status, m.progress || 0);
        }
      }
    });
    const rawText = (result && result.data && result.data.text) || "";
    const parsedOcr = parseRawOcrText(rawText);
    return {
      engine: "tesseract-ocr",
      engineLabel: "OCR trình duyệt (Tesseract)",
      rawText,
      parsed: normalizeParsedResult(parsedOcr)
    };
  }

  window.LoanPhotoImporter = {
    preparePhotoAssets,
    compressProofPhoto,
    recompressDataUrl,
    extractLoanFromAssets,
    normalizeParsedResult,
    toIsoDate,
    addDaysIso
  };
})();
