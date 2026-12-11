# Web Quản Lý Tồn Kho Minh Long I (Độc lập)

Ứng dụng web độc lập giúp tự đọc file Excel tồn kho hàng ngày (`.xlsx`), tự động phân loại kho theo quy tắc nghiệp vụ và đồng bộ bản tồn kho mới nhất lên Google Sheets.

## Quy tắc tự động đọc và phân loại Sheet
1. **Sheet có cột E ghi `KHN`**: Tự động nhập vào **Kho Hà Nội** (hỗ trợ đầy đủ cột `ĐVT`, `TT`, `TA`, `Dòng Sản Phẩm`, `ĐH Đang Giữ Tồn`).
2. **Sheet có cột E ghi mã khác** (`KHT2`, `KHMT`, `KKD2`, `KHV`, `KDGLY`, `KVG`...): Tự động nhập vào **Kho Nhà máy** và ghi nhận chính xác mã kho của từng dòng (tự động nhận diện cấu trúc cột `TT`/`TA` kể cả khi không có cột `ĐVT`).
3. **Sheet đơn hàng có `DDLT...`**: Tự động nhận diện và **bỏ qua không nhập**.
4. **Tự động đọc ngày từ tên file**: Ví dụ kéo thả file `1012.xlsx` sẽ tự gán ngày tồn kho `10/12/YYYY` (có thể chỉnh lại trước khi lưu).

## Chạy thử trên máy tính
Chạy trực tiếp file `start.bat` (mở tại `http://localhost:8090`) hoặc đưa nguyên thư mục `ton-kho` lên GitHub Pages / Netlify.

## Kết nối đồng bộ Google Sheets (chung file Sheet Báo giá)
Dữ liệu tồn kho được lưu thành 4 trang tính riêng (`KhoHaNoi`, `KhoNhaMay`, `ThongTinTonKho`, `NhatKyCapNhat`) ngay trong cùng Google Sheet Minh Long I (`1zFyuoilawTcTmjXGaNyMf06ANJdiF8U8iOuSkPq3INM`) và kết nối sẵn mặc định qua `DEFAULT_APPS_SCRIPT_URL` trong `ton-kho/js/config.js`.

Nếu cần cập nhật lại mã Apps Script:
1. Mở Google Sheet dữ liệu ở nút **Mở file Google Sheet** trên Web Tồn Kho.
2. Vào **Tiện ích mở rộng (Extensions)** -> **Apps Script**.
3. Bấm **Sao chép mã Code.gs** rồi dán vào `Code.gs` trên Apps Script và nhấn Lưu (`Ctrl+S`).
4. Chọn **Triển khai (Deploy)** -> **Quản lý các tùy chọn triển khai** (hoặc Tùy chọn triển khai mới) -> **Ứng dụng web (Web app)** với quyền **Bất kỳ ai (Anyone)**.
