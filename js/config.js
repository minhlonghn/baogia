window.APP_CONFIG = {
  SPREADSHEET_ID: "1zFyuoilawTcTmjXGaNyMf06ANJdiF8U8iOuSkPq3INM",
  SPREADSHEET_URL: "https://docs.google.com/spreadsheets/d/1zFyuoilawTcTmjXGaNyMf06ANJdiF8U8iOuSkPq3INM/edit",
  IMAGE_URL_TEMPLATE: "https://product.minhlong.com/product/{MSP}/avatar.png",
  DEFAULT_ADMIN_HASH: "ccf43a0f99e500a8374dcaf7ddd3de0b4c883c93af3b83b1a822258ec2dc905d",
  DEFAULT_APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbzi0-oIzhf2NnCDMQHcusxUyaCp49RbyE4JLwZk4VU06yUSNEwk3j7KDLFZxOSH1-xPBQ/exec",
  BACKUP_APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbz2uWff0IYrFcrPGK3TtOT5H-H6bFTMHw2Pvh0sG0EcTv1esdQNgUjl7SeG1oY3s5CTSw/exec",
  LEGACY_APPS_SCRIPT_URLS: [
    "https://script.google.com/macros/s/AKfycbz2uWff0IYrFcrPGK3TtOT5H-H6bFTMHw2Pvh0sG0EcTv1esdQNgUjl7SeG1oY3s5CTSw/exec"
  ],
  STORAGE_KEYS: {
    APPS_SCRIPT_URL: "ml_apps_script_url",
    QUOTES_CACHE: "ml_quotes_cache_v1",
    SETTINGS_CACHE: "ml_settings_cache_v1",
    PRODUCTS_CACHE: "ml_products_cache_v1",
    DRAFT_QUOTE: "ml_draft_quote_v1",
    ADMIN_HASH_LOCAL: "ml_admin_hash_v1",
    ADMIN_SESSION_KEY: "ml_admin_session_v1",
    SAVED_REPS_LOCAL: "ml_saved_reps_v1",
    ACTIVE_REP_LOCAL: "ml_active_rep_v1"
  },
  DEFAULT_SETTINGS: {
    ten_nvkd: "",
    tel_nvkd: "",
    email_nvkd: "",
    chiet_khau_mac_dinh: "10",
    vat_percent: "8",
    hieu_luc_ngay: "30",
    ghi_chu: "Giá trên đã bao gồm VAT (8%).",
    pttt_title: "Bằng tiền mặt hoặc chuyển khoản.",
    pttt_line1: "Thanh toán 100% giá trị đơn hàng trước khi nhận hàng.",
    pttt_line2: "",
    tk_ten: "CÔNG TY TNHH MINH LONG I",
    tk_so: "0281000000426 tại ngân hàng TMCP Ngoại thương Việt Nam",
    dia_diem_giao_hang: "Tại Kho của Khách hàng tại nội thành Hà nội.",
    dia_danh_ky: "Tp.Hà Nội",
    image_url_template: "https://product.minhlong.com/product/{MSP}/avatar.png"
  },
  PAYMENT_PRESETS: [
    {
      key: "100",
      label: "100%",
      title: "Bằng tiền mặt hoặc chuyển khoản.",
      line1: "Thanh toán 100% giá trị đơn hàng trước khi nhận hàng.",
      line2: ""
    },
    {
      key: "50-50",
      label: "50-50",
      title: "Bằng tiền mặt hoặc chuyển khoản.",
      line1: "Thanh toán tạm ứng 50% khi xác nhận đơn hàng.",
      line2: "Thanh toán 50% còn lại sau khi nhận hàng."
    },
    {
      key: "30-70",
      label: "30-70",
      title: "Bằng tiền mặt hoặc chuyển khoản.",
      line1: "Thanh toán tạm ứng 30% khi xác nhận đơn hàng.",
      line2: "Thanh toán 70% còn lại sau khi nhận hàng."
    },
    {
      key: "70-30",
      label: "70-30",
      title: "Bằng tiền mặt hoặc chuyển khoản.",
      line1: "Thanh toán tạm ứng 70% khi xác nhận đơn hàng.",
      line2: "Thanh toán 30% còn lại sau khi nhận hàng."
    },
    {
      key: "b2b-50-50",
      label: "HĐ 50-50",
      title: "",
      line1: "- Lần 1: 50% ngay sau khi kí hợp đồng.",
      line2: "- Lần 2: 50% số tiền còn lại sau khi nhận đủ hàng."
    }
  ],
  B2B_DEFAULTS: {
    ghi_chu: "- Báo giá trên đã bao gồm chi phí in ấn & VAT (8%).\n- Hỗ trợ vận chuyển đến 01 điểm tại Hà Nội (có thể phát sinh chi phí bốc xếp nếu điểm nhận hàng trên lầu).",
    pttt_title: "",
    pttt_line1: "- Lần 1: 50% ngay sau khi kí hợp đồng.",
    pttt_line2: "- Lần 2: 50% số tiền còn lại sau khi nhận đủ hàng.",
    dia_danh_ky: "Hà Nội"
  },
  BANK_PRESETS: [
    {
      key: "minhlong",
      label: "Minh Long I (Mặc định)",
      tkTen: "CÔNG TY TNHH MINH LONG I",
      tkSo: "0281000000426 tại ngân hàng TMCP Ngoại thương Việt Nam"
    },
    {
      key: "maingocanh",
      label: "Mai Ngọc Anh",
      tkTen: "Công ty TNHH thương mại và dịch vụ Mai Ngọc Anh",
      tkSo: "2120555382 tại Ngân hàng TMCP đầu tư và phát triển Việt Nam – Chi nhánh Tây Hồ"
    },
    {
      key: "qrc",
      label: "QRC",
      tkTen: "CÔNG TY CỔ PHẦN QRC VIỆT NAM",
      tkSo: "27105227 tại Ngân hàng TMCP Việt Nam Thịnh Vượng - Chi nhánh Ngô Quyền."
    },
    {
      key: "none",
      label: "Ẩn STK",
      tkTen: "",
      tkSo: ""
    }
  ]
};
