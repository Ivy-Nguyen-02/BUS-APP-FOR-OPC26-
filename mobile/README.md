# SmartBus cho Android

App hành khách (React Native + Expo SDK 58), gồm chế độ thường và chế độ hỗ trợ người khiếm thị. Dữ liệu lấy từ server Next.js ở thư mục gốc; tài xế, quản trị và bảng điện tử vẫn dùng bản web.

## Chạy thử

App có thư viện native (bản đồ, nhận giọng nói) nên **không chạy trong Expo Go**, phải cài bản build riêng.

1. Ở thư mục gốc, chạy server cho điện thoại gọi vào: `pnpm install && pnpm dev:lan`
2. Ở `mobile/`: `pnpm install`
3. Tạo bản cài, chọn một cách:
   - **Trên máy tính:** cài Android Studio (kèm Android SDK và JDK), cắm điện thoại đã bật gỡ lỗi USB hoặc mở máy ảo, rồi `pnpm android`.
   - **Trên cloud của Expo** (không cần Android SDK, cần tài khoản Expo):
     ```bash
     npx eas-cli login
     npx eas-cli init     # in ra projectId; chép vào app.config.ts: extra: { eas: { projectId: '…' } }
     npx eas-cli build --platform android --profile preview
     ```
     Lệnh build cho một link tải file APK.

### Địa chỉ server

App dùng theo thứ tự: địa chỉ nhập trong app (**Đổi địa chỉ máy chủ** ở cuối tab Khám phá) → biến `EXPO_PUBLIC_API_URL` lúc build → máy tính đang chạy `pnpm start`, cổng 3000. Điện thoại và máy tính phải chung Wi-Fi. Bản `production` chỉ cho phép `https`.

## Lệnh

| Lệnh | Việc |
| --- | --- |
| `pnpm start` | Chạy Metro cho bản development đã cài |
| `pnpm android` | Build và cài lên điện thoại hoặc máy ảo |
| `pnpm check` | Kiểm tra kiểu và đóng gói thử JavaScript cho Android |

## Cấu trúc

- `src/normal/`: bản đồ và bốn tab Khám phá, Tìm đường, Tuyến xe, Yêu thích.
- `src/accessible/`: chế độ khiếm thị; `journey-guide.tsx` dẫn suốt chuyến đi, `boarding-question.tsx` là hai nút nửa màn hình khi app hỏi có lên xe không.
- `src/lib/`: gọi server, vị trí, giọng nói, lưu trên máy. `theme.ts` là bản hex của các màu trong `app/globals.css`; sửa màu thì sửa cả hai nơi.
- `@/lib/*` trỏ tới `../lib` của web: dữ liệu tuyến mẫu, mô phỏng giờ xe đến, hội thoại xác nhận lên xe, định dạng lộ trình, hiểu lệnh nói. Chỉ nhập file không dùng API của trình duyệt hay server.

## Giới hạn

- Vị trí xe là mô phỏng, giống bản web; vị trí người dùng là GPS thật. Không có GPS thì app dùng điểm mẫu gần ĐH Bách Khoa và ghi rõ.
- App chỉ báo khi đang mở; màn hình được giữ sáng lúc theo dõi xe. Chưa có thông báo nền.
- "Về nhà" vẫn là lộ trình mẫu về Bến xe Quận 8.
- Ảnh bản đồ dùng server miễn phí của OpenStreetMap France, đủ để thử; phát hành rộng cần nhà cung cấp bản đồ riêng.
- Chưa có đăng nhập và mã QR đi xe.
