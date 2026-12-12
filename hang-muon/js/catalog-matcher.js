(function () {
  let catalog = [];
  let byMsp = new Map();
  let prepared = [];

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

  function alnum(str) {
    return foldVi(str).replace(/[^a-z0-9]/g, "");
  }

  const HV_ALIASES = {
    trang: "trg",
    trangnga: "trg",
    chivang: "vcv",
    vcv: "vcv",
    chibachkim: "cbk",
    cbk: "cbk",
    vcbk: "cbk",
    quocsac: "qsac",
    qsac: "qsac",
    thachvan: "thachvan",
    tinhtamvang: "tinhtamvang",
    menngocsuongmo: "menngocsuongmo",
    nqnambo: "nqnambo",
    ngoquyennambo: "nqnambo",
    senngocbich: "senngocbich",
    phucloctho: "ttv2",
    ttv2: "ttv2"
  };

  const BO_ALIASES = {
    maudon: "maudon",
    maudonifp: "maudonifp",
    duongsinh: "healthy",
    healthycook: "healthycook",
    hoangcung: "hcung",
    hcung: "hcung",
    binhhoa: "binhhoa",
    jasmine: "jas",
    jas: "jas",
    camellia: "came",
    came: "came",
    sen: "sen",
    lotus: "sen"
  };

  function normHv(raw) {
    const k = alnum(raw);
    return HV_ALIASES[k] || k;
  }

  function normBo(raw) {
    const k = alnum(raw);
    return BO_ALIASES[k] || k;
  }

  function extractNumericTokens(str) {
    const matches = foldVi(str).match(/\d+(?:[.,]\d+)?/g) || [];
    return matches.map((s) => s.replace(",", "."));
  }

  function setProducts(list) {
    catalog = Array.isArray(list) ? list.filter((p) => p && p.msp) : [];
    byMsp = new Map();
    prepared = catalog.map((p) => {
      const mspUpper = String(p.msp || "").trim().toUpperCase();
      byMsp.set(mspUpper, p);
      const tenFold = foldVi(p.ten);
      const boKey = normBo(p.bo);
      const hvKey = normHv(p.hoaVan);
      return {
        product: p,
        mspUpper,
        tenFold,
        tenAlnum: alnum(p.ten),
        tenTokens: tenFold.split(/\s+/).filter((t) => t.length >= 2),
        tenNums: extractNumericTokens(p.ten),
        boKey,
        boAlnum: alnum(p.bo),
        hvKey,
        hvAlnum: alnum(p.hoaVan),
        searchKey: foldVi(`${p.msp} ${p.ten} ${p.bo} ${p.hoaVan} ${p.dvt}`)
      };
    });
  }

  // Khởi tạo từ FALLBACK_PRODUCTS của sheet báo giá ngay khi load trang
  if (typeof window !== "undefined" && Array.isArray(window.FALLBACK_PRODUCTS)) {
    setProducts(window.FALLBACK_PRODUCTS);
  }

  function getProducts() {
    return catalog;
  }

  function getByMsp(msp) {
    if (!msp) return null;
    return byMsp.get(String(msp).trim().toUpperCase()) || null;
  }

  function searchProducts(query, limit = 15) {
    const q = foldVi(query);
    if (!q) return [];
    const tokens = q.split(" ").filter(Boolean);
    const exactPrefix = [];
    const others = [];

    for (let i = 0; i < prepared.length; i++) {
      const entry = prepared[i];
      if (!tokens.every((t) => entry.searchKey.includes(t))) continue;
      if (entry.product.msp.toLowerCase().startsWith(q)) {
        exactPrefix.push(entry.product);
      } else {
        others.push(entry.product);
      }
      if (exactPrefix.length + others.length >= limit * 3) break;
    }
    return exactPrefix.concat(others).slice(0, limit);
  }

  function splitPartialMsp(rawMsp) {
    const clean = String(rawMsp || "").trim().toUpperCase();
    if (!clean) return { prefix: "", suffix: "" };
    if (/^[A-Z0-9]{5,}$/.test(clean) && !clean.includes("...")) {
      return { prefix: clean, suffix: clean };
    }
    const parts = clean.split(/\.{2,}|…|\*+|_+|\s+/).map((x) => x.replace(/[^A-Z0-9]/g, "")).filter(Boolean);
    if (!parts.length) return { prefix: "", suffix: "" };
    if (parts.length === 1) {
      return { prefix: "", suffix: parts[0] };
    }
    return { prefix: parts[0], suffix: parts[parts.length - 1] };
  }

  function matchExtractedItem(raw) {
    if (!raw || !prepared.length) {
      return { product: null, confidence: 0, matchReason: "" };
    }

    const rawMsp = String(raw.msp || "").trim().toUpperCase();
    if (rawMsp && byMsp.has(rawMsp)) {
      return {
        product: byMsp.get(rawMsp),
        confidence: 1,
        matchReason: "Khớp chính xác mã SP"
      };
    }

    const { prefix, suffix } = splitPartialMsp(rawMsp);
    const rawTenFold = foldVi(raw.ten || "");
    const rawTenTokens = rawTenFold.split(/\s+/).filter((t) => t.length >= 2);
    const rawTenNums = extractNumericTokens(raw.ten || "");
    const rawBoKey = normBo(raw.bo || "");
    const rawBoAlnum = alnum(raw.bo || "");
    const rawHvKey = normHv(raw.hoaVan || "");
    const rawHvAlnum = alnum(raw.hoaVan || "");

    if (!suffix && !rawTenFold && !rawBoKey) {
      return { product: null, confidence: 0, matchReason: "" };
    }

    let best = null;
    let bestScore = -1;

    for (let i = 0; i < prepared.length; i++) {
      const e = prepared[i];
      let score = 0;

      // 1. Khớp mã bị che phần đầu (VD: ...03, 48...DD068, 0...22068)
      if (suffix) {
        if (e.mspUpper.endsWith(suffix)) {
          score += suffix.length >= 4 ? 42 : suffix.length >= 2 ? 22 : 10;
        } else if (suffix.length >= 4 && e.mspUpper.includes(suffix)) {
          score += 22;
        }
      }
      if (prefix && prefix !== suffix && e.mspUpper.startsWith(prefix)) {
        score += 14;
      }

      // 2. Khớp Bộ
      if (rawBoKey) {
        if (e.boKey === rawBoKey || e.boAlnum === rawBoAlnum) {
          score += 28;
        } else if (
          (e.boAlnum && rawBoAlnum && (e.boAlnum.includes(rawBoAlnum) || rawBoAlnum.includes(e.boAlnum))) ||
          (e.boKey && rawBoKey && (e.boKey.includes(rawBoKey) || rawBoKey.includes(e.boKey)))
        ) {
          score += 20;
        } else if (rawBoAlnum === "duongsinh" && e.tenAlnum.includes("duongsinh")) {
          score += 24;
        }
      }

      // 3. Khớp Hoa văn
      if (rawHvKey) {
        if (e.hvKey === rawHvKey || e.hvAlnum === rawHvAlnum) {
          score += 28;
        } else if (
          e.hvAlnum &&
          rawHvAlnum &&
          (e.hvAlnum.includes(rawHvAlnum) || rawHvAlnum.includes(e.hvAlnum))
        ) {
          score += 18;
        } else if (
          (rawHvAlnum.includes("phucloctho") && e.tenAlnum.includes("phucloctho")) ||
          (rawHvAlnum.includes("senngocbich") && e.tenAlnum.includes("senngocbich")) ||
          (rawHvAlnum.includes("tinhtam") && (e.tenAlnum.includes("tinhtam") || e.hvAlnum.includes("tinhtam")))
        ) {
          score += 20;
        }
      }

      // 4. Khớp Tên SP + thông số kích thước (0.7, 0.8, 18, 27, 48...)
      if (rawTenTokens.length) {
        let hit = 0;
        for (let t = 0; t < rawTenTokens.length; t++) {
          if (e.tenFold.includes(rawTenTokens[t])) hit++;
        }
        score += (hit / rawTenTokens.length) * 36;
      }
      if (rawTenNums.length) {
        let numHit = 0;
        for (let n = 0; n < rawTenNums.length; n++) {
          if (e.tenNums.includes(rawTenNums[n])) {
            numHit++;
          } else {
            const numVal = parseFloat(rawTenNums[n]);
            if (!Number.isNaN(numVal) && e.tenNums.some((x) => parseFloat(x) === numVal)) {
              numHit += 0.9;
            }
          }
        }
        score += (numHit / rawTenNums.length) * 20;
        if (numHit === 0) score -= 10;
      }

      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }

    if (!best || bestScore < 42) {
      return { product: null, confidence: 0, matchReason: "" };
    }

    const confidence = Math.min(0.98, Math.max(0.45, Number((bestScore / 100).toFixed(2))));
    const reasons = [];
    if (suffix && best.mspUpper.endsWith(suffix)) reasons.push(`đuôi mã ${suffix}`);
    if (rawBoKey && (best.boKey === rawBoKey || best.boAlnum.includes(rawBoAlnum))) reasons.push(`bộ ${best.product.bo}`);
    if (rawHvKey && (best.hvKey === rawHvKey || best.hvAlnum.includes(rawHvAlnum))) reasons.push(`hoa văn ${best.product.hoaVan}`);

    return {
      product: best.product,
      confidence,
      matchReason: reasons.length ? "Gợi ý theo " + reasons.join(", ") : "Gợi ý gần nhất trong danh mục"
    };
  }

  window.LoanCatalogMatcher = {
    setProducts,
    getProducts,
    getByMsp,
    searchProducts,
    matchExtractedItem,
    foldVi
  };
})();
