# Hướng dẫn cấu hình Firebase (Đăng nhập Google & Giới hạn tối đa 3 máy)

Ứng dụng hoạt động hoàn toàn bình thường với **IndexedDB** ngay cả khi chưa cấu hình Firebase. Khi bạn muốn bật **Đăng nhập Google để đồng bộ tiến trình tối đa 3 máy**, làm theo 5 bước sau (miễn phí 100%):

## Bước 1: Tạo Firebase Project
1. Truy cập [Firebase Console](https://console.firebase.google.com/) → bấm **Add project** (tạo dự án mới, ví dụ `d-learn-chinese`).
2. Vào menu bên trái → **Build → Authentication → Get started** → tab **Sign-in method** → chọn **Google** → bật **Enable**, chọn email hỗ trợ rồi bấm **Save**.

## Bước 2: Tạo Cloud Firestore & Dán Security Rules
1. Vào **Build → Firestore Database → Create database** → chọn khu vực (ví dụ `asia-southeast1` Singapore cho tốc độ nhanh ở Việt Nam) → chọn **Start in production mode**.
2. Chuyển sang tab **Rules**, dán toàn bộ nội dung từ file [firestore.rules](./firestore.rules) vào và bấm **Publish**:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
         match /devices/{deviceId} {
           allow read, write: if request.auth != null && request.auth.uid == userId;
         }
         match /sync/{docId} {
           allow read, write: if request.auth != null && request.auth.uid == userId;
         }
       }
     }
   }
   ```

## Bước 3: Lấy 6 thông số Web App Config
1. Vào **Project Settings** (biểu tượng bánh răng góc trên bên trái) → mục **Your apps** → bấm biểu tượng **Web (`</>`)** → đặt tên app rồi bấm **Register app**.
2. Copy 6 giá trị trong `firebaseConfig`:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`

## Bước 4: Thêm domain Vercel vào Firebase Authorized Domains
1. Vào **Authentication → Settings → Authorized domains** → bấm **Add domain**.
2. Thêm domain Vercel của bạn (ví dụ `d-learn-chinese.vercel.app`) để Google Login hoạt động khi mở trên điện thoại.

## Bước 5: Thêm biến môi trường lên Vercel & Redeploy
1. Mở project trên [Vercel Dashboard](https://vercel.com) → **Settings → Environment Variables**.
2. Thêm đủ 6 biến `VITE_FIREBASE_*` ở Bước 3 (áp dụng cho Production & Preview).
3. Vào tab **Deployments** → bấm **Redeploy** bản mới nhất.

Sau khi deploy xong, mở app trên điện thoại → vào **Cài đặt** → bấm **Đăng nhập bằng tài khoản Google**. Dữ liệu bạn đã học trước đó trong **IndexedDB** sẽ tự động được giữ nguyên và gộp đồng bộ an toàn!
