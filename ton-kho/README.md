# Web Quản Lý Tồn Kho Minh Long I (Độc lập)

Ứng dụng web độc lập giúp tự đọc file Excel tồn kho hàng ngày (`.xlsx`), tự động phân loại kho theo quy tắc nghiệp vụ và đồng bộ bản tồn kho mới nhất lên Google Sheets.

## Quy tắc tự động đọc và phân loại Sheet
1. **Sheet có cột E ghi `KHN`**: Tự động nhập vào **Kho Hà Nội** (hỗ trợ đầy đủ cột `ĐVT`, `TT`, `TA`, `Dòng Sản Phẩm`, `ĐH Đang Giữ Tồn`).
2. **Sheet có cột E ghi mã khác** (`KHT2`, `KHMT`, `KKD2`, `KHV`, `KDGLY`, `KVG`...): Tự động nhập vào **Kho Nhà máy** và ghi nhận chính xác mã kho của từng dòng (tự động nhận diện cấu trúc cột `TT`/`TA` kể cả khi không có cột `ĐVT`).
3. **Sheet đơn hàng có `DDLT...`**: Tự động nhận diện và **bỏ qua không nhập**.
4. **Tự động đọc ngày từ tên file**: Ví dụ kéo thả file `1012.xlsx` sẽ tự gán ngày tồn kho `10/12/YYYY` (có thể chỉnh lại trước khi lưu).

## Chạy thử trên máy tính
Chạy trực tiếp file `start.bat` (mở tại `http://localhost:8090`) hoặc đưa nguyên thư mục `ton-kho` lên GitHub Pages / Netlify.

## Kết nối đồng bộ Google Sheets (chỉ cài 1 lần)
1. Mở một file Google Sheet mới dành riêng cho Tồn kho.
2. Vào **Tiện ích mở rộng (Extensions)** -> **Apps Script**.
3. Mở Web Tồn Kho, bấm nút **Google Sheets** ở góc trên bên phải -> bấm **Sao chép mã Code.gs** rồi dán vào `Code.gs` trên Apps Script và nhấn Lưu (`Ctrl+S`).
4. Chọn **Triển khai (Deploy)** -> **Tùy chọn triển khai mới** -> **Ứng dụng web (Web app)**:
   - Thực thi dưới dạng: **Tôi (Me)**
   - Người có quyền truy cập: **Bất kỳ ai (Anyone)**
5. Dán URL Web App vào ô kết nối trên Web Tồn Kho và bấm **Lưu & Kiểm tra**.
