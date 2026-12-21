# Hướng dẫn kết nối Google Sheet Góp ý sửa từ vựng

Mình đã tạo sẵn file Google Sheet trên Google Drive của **williamdat10@gmail.com**:
- **Tên file:** `HSK 5000 - Góp ý sửa từ vựng`
- **Link:** https://docs.google.com/spreadsheets/d/1aEiO2-NUk_hYwn3xHvdphDEh6hQc1TqKvFABxgC6w8U/edit
- **Tên tab:** `GopY` (11 cột: `Thời gian`, `STT`, `Chữ Hán`, `Pinyin`, `Cấp HSK`, `Nghĩa hiện tại`, `Ví dụ hiện tại`, `Loại góp ý`, `Nội dung sửa chữa`, `Người gửi`, `Trạng thái`).

Để trang web trên Vercel/điện thoại gửi góp ý thẳng vào Google Sheet này (mà không cần đăng nhập Google Drive trên mỗi máy), bạn làm 1 lần theo 4 bước (khoảng 1 phút):

## Bước 1: Mở Apps Script từ chính Google Sheet trên
1. Mở link Google Sheet ở trên bằng tài khoản `williamdat10@gmail.com`.
2. Trên thanh menu chọn **Tiện ích mở rộng (Extensions) → Apps Script**.

## Bước 2: Dán đoạn code sau vào `Code.gs`
Xóa code mặc định trong file `Code.gs` và dán đoạn sau vào, rồi bấm **Lưu (Ctrl+S)**:

```javascript
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('GopY') || ss.getSheets()[0];
    sheet.appendRow([
      data.timeDisplay || new Date().toLocaleString('vi-VN'),
      data.wordId || '',
      data.hanzi || '',
      data.pinyin || '',
      data.hsk || '',
      data.currentMeaning || '',
      data.currentExample || '',
      data.category || '',
      data.suggestion || '',
      data.sender || 'Khách',
      data.status || 'Chờ xử lý'
    ]);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
```

## Bước 3: Triển khai Web App
1. Bấm nút **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)** ở góc trên bên phải.
2. Bấm biểu tượng bánh răng chọn loại: **Ứng dụng web (Web app)**.
3. Cấu hình:
   - **Thực thi dưới tên (Execute as):** `Tôi (williamdat10@gmail.com)`
   - **Ai có quyền truy cập (Who has access):** `Bất kỳ ai (Anyone)`
4. Bấm **Triển khai (Deploy)** → Cấp quyền cho script (nếu Google hỏi cảnh báo *"Ứng dụng chưa được xác minh"* → bấm **Nâng cao (Advanced) → Đi tới dự án... (Go to ... unsafe) → Cho phép (Allow)**).
5. Copy **URL ứng dụng web** (có dạng `https://script.google.com/macros/s/.../exec`).

## Bước 4: Gắn URL vào App hoặc Vercel
- **Cách 1 (khuyên dùng cho mọi máy):** Vào **Vercel → Settings → Environment Variables** → thêm biến `feedbackSheetUrl` (giá trị là URL `/exec` vừa copy) → **Redeploy**.
- **Cách 2 (dùng ngay không cần deploy lại):** Mở app → vào **Cài đặt → Góp ý sửa từ & Google Sheet** → dán URL `/exec` vào ô **Google Apps Script Web App URL** (tự động đồng bộ sang các máy khác qua Google Sync!).

*(Lưu ý: Trong thời gian chưa gắn URL `/exec`, mọi góp ý bạn gửi vẫn được lưu an toàn trên máy và đồng bộ Cloud ở trạng thái **Chờ gửi** — khi gắn URL xong chỉ cần bấm **Gửi lại mục chờ** hoặc **Xuất CSV**).*
