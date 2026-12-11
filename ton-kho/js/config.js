window.INVENTORY_CONFIG = {
  APP_TITLE: "Tồn Kho Minh Long I",
  IMAGE_URL_TEMPLATE: "https://product.minhlong.com/product/{MSP}/avatar.png",
  DEFAULT_APPS_SCRIPT_URL: "",
  BATCH_UPLOAD_SIZE: 4000,
  PAGE_SIZE: 100,
  STORAGE_KEYS: {
    APPS_SCRIPT_URL: "ml_inv_apps_script_url_v1",
    SPREADSHEET_URL: "ml_inv_spreadsheet_url_v1",
    AUTO_SYNC_ON_DROP: "ml_inv_auto_sync_v1"
  },
  IDB: {
    NAME: "ml_inventory_cache_v1",
    VERSION: 1,
    STORE: "snapshots",
    CURRENT_KEY: "latest"
  },
  WAREHOUSE_LABELS: {
    KHN: "Kho Hà Nội",
    KHT2: "Kho Hoàn Thiện 2 (KHT2)",
    KHMT: "Kho Hàng Mỹ Thuật (KHMT)",
    KKD2: "Kho Kinh Doanh 2 (KKD2)",
    KHV: "Kho Hoa Văn (KHV)",
    KDGLY: "Kho Đóng Gói Ly's (KDGLY)",
    KVG: "Kho Vàng / Gia Công (KVG)"
  }
};
