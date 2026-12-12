window.LOAN_CONFIG = {
  APP_TITLE: "Quản Lý Hàng Mượn Minh Long I",
  SPREADSHEET_ID: "1zFyuoilawTcTmjXGaNyMf06ANJdiF8U8iOuSkPq3INM",
  SPREADSHEET_URL: "https://docs.google.com/spreadsheets/d/1zFyuoilawTcTmjXGaNyMf06ANJdiF8U8iOuSkPq3INM/edit",
  IMAGE_URL_TEMPLATE: "https://product.minhlong.com/product/{MSP}/avatar.png",
  DEFAULT_ADMIN_HASH: "ccf43a0f99e500a8374dcaf7ddd3de0b4c883c93af3b83b1a822258ec2dc905d",
  DEFAULT_APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbxcSiQEapBkGYALPaPpKjZHAk6loDyOJ0jMy_sRIZpHvj146EUnAqBO3aUBZoM0ogbQyQ/exec",
  LEGACY_APPS_SCRIPT_URLS: [
    "https://script.google.com/macros/s/AKfycbz2uWff0IYrFcrPGK3TtOT5H-H6bFTMHw2Pvh0sG0EcTv1esdQNgUjl7SeG1oY3s5CTSw/exec",
    "https://script.google.com/macros/s/AKfycbzi0-oIzhf2NnCDMQHcusxUyaCp49RbyE4JLwZk4VU06yUSNEwk3j7KDLFZxOSH1-xPBQ/exec"
  ],
  STORAGE_KEYS: {
    APPS_SCRIPT_URL: "ml_loan_apps_script_url_v1",
    SPREADSHEET_URL: "ml_loan_spreadsheet_url_v1",
    LOANS_LOCAL_CACHE: "ml_loan_local_cache_v1",
    GEMINI_KEY_LOCAL: "ml_loan_gemini_key_v1",
    BORROWER_PREF: "ml_loan_default_borrower_v1",
    SHARED_REPS_LOCAL: "ml_saved_reps_v1",
    SHARED_ACTIVE_REP: "ml_active_rep_v1",
    ADMIN_HASH_LOCAL: "ml_admin_hash_v1",
    ADMIN_SESSION_KEY: "ml_admin_session_v1"
  },
  IDB: {
    NAME: "ml_loans_cache_v1",
    VERSION: 1,
    STORE: "data",
    KEY: "loans_state"
  },
  DEFAULT_DEPARTMENT: "KINH DOANH HÀ NỘI",
  DEFAULT_BORROWER: "Nguyễn Đức Anh",
  DEFAULT_LOAN_DAYS: 15,
  SOON_DAYS: 3,
  DEFAULT_PURPOSES: [
    "Mượn mẫu",
    "Khách hàng xem mẫu",
    "Trưng bày / Sự kiện",
    "Chụp ảnh / Làm maket",
    "Gia hạn mượn mẫu"
  ]
};
