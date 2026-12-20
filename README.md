# HSK 5000 · Học Từ Vựng Tiếng Trung Thông Minh (SM-2)

Ứng dụng web học **5.078 từ vựng tiếng Trung HSK 1–6** trích xuất từ tài liệu `5000 từ vựng HSK-6.pdf`, tối ưu **Mobile-first & PWA** để học trực tiếp trên điện thoại và triển khai miễn phí trên **Vercel**.

## Tính năng chính
- **Kho 5.078 từ vựng HSK 1–6 đầy đủ:** Chữ Hán, Pinyin chuẩn thanh điệu, nghĩa tiếng Việt, loại từ, bộ thủ, lượng từ đi kèm.
- **Cách đọc & Phát âm:** Phát âm chuẩn tiếng Trung (`zh-CN`) qua Web Speech API cho cả từ vựng lẫn câu ví dụ, hỗ trợ chọn tốc độ chậm (`0.65x`), vừa (`0.85x`), chuẩn (`1.0x`).
- **Ví dụ thực tế + Trợ lý AI:**
  - Tích hợp sẵn câu ví dụ thực tế (Chữ Hán + Pinyin + Nghĩa tiếng Việt + Ngữ cảnh dùng) cho toàn bộ 5.078 từ.
  - Hỗ trợ tùy chọn nhập Gemini hoặc OpenAI API Key (lưu cục bộ trên trình duyệt) để tạo thêm tình huống hội thoại thực tế và cụm từ đi kèm (`搭配`).
- **Thuật toán lặp lại ngắt quãng SM-2 (chuẩn Anki):**
  - 4 mức đánh giá (`Quên`, `Khó`, `Tốt`, `Dễ`) tự động tính ngày hẹn ôn lại tối ưu.
  - Tự động đưa lại vào hàng đợi trong phiên nếu bấm `Quên`.
- **Chỉ tiêu ngày & Thống kê tiến độ:**
  - Tùy chỉnh chỉ tiêu từ mới/ngày (mặc định 20 từ) & giới hạn ôn tập/ngày.
  - Lộ trình linh hoạt: mặc định `HSK 1 → HSK 6` (dễ đến khó) hoặc theo thứ tự `STT 1 → 5078 (A–Z)`.
  - Biểu đồ 7 ngày, chuỗi ngày học liên tiếp (Streak), Heatmap 70 ngày, tiến độ từng cấp HSK 1–6 và dự báo lịch ôn 7 ngày tới.
- **Lưu trữ & Sao lưu an toàn:** Lưu tự động vào IndexedDB/localStorage trên điện thoại (không cần đăng nhập), hỗ trợ Xuất/Nhập file JSON sao lưu.
- **Chế độ Trắc nghiệm nhanh** & **PWA Offline** (Thêm vào màn hình chính trên iOS/Android).

## Phát triển & Triển khai Vercel

```bash
npm install
npm run dev
npm run build
```

Push repo lên GitHub (`https://github.com/datvo-max/d-learn-chinese.git`), sau đó kết nối repo trên [Vercel](https://vercel.com) — Vercel sẽ tự nhận diện Vite (`npm run build`, output `dist`) và deploy tự động.
