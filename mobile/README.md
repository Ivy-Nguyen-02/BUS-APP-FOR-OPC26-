# SmartBus cho Android

App hành khách (React Native + Expo SDK 58), gồm chế độ thường và chế độ hỗ trợ người khiếm thị. Dữ liệu lấy từ server Next.js ở thư mục gốc; tài xế, quản trị và bảng điện tử vẫn dùng bản web.

## Chạy thử

App có thư viện native (bản đồ, nhận giọng nói) nên **không chạy trong Expo Go**, phải cài bản build riêng.

1. Ở thư mục gốc, chạy server cho điện thoại gọi vào: `pnpm install && pnpm dev:lan`
2. Ở `mobile/`: `pnpm install`
3. Tạo bản cài, chọn một cách:
   - **Trên máy tính:** cài Android Studio (kèm Android SDK và JDK), cắm điện thoại đã bật gỡ lỗi USB hoặc mở máy ảo, rồi `pnpm android`.
   - **File APK để gửi đi cài** (cần JDK 17 và Android SDK, không cần Android Studio):
     ```bash
     export JAVA_HOME=/đường/dẫn/jdk-17 ANDROID_HOME=~/Library/Android/sdk
     export EXPO_PUBLIC_API_URL=https://smartbus.id.vn
     npx expo prebuild --platform android && cd android && ./gradlew assembleRelease
     ```
     File nằm ở `android/app/build/outputs/apk/release/app-release.apk`, ký bằng khoá thử của mẫu dự án: đủ để cài và demo, đưa lên Google Play thì phải ký bằng khoá riêng.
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
- `src/components/account-screen.tsx`: đăng nhập, đăng ký, liên kết CCCD bằng chính trang web, mở trong app và dùng chung phiên đăng nhập. `boarding-pass-dialog.tsx` là mã QR đi xe.
- `src/lib/`: gọi server, vị trí, giọng nói, lưu trên máy. `theme.ts` là bản hex của các màu trong `app/globals.css`; sửa màu thì sửa cả hai nơi.
- `@/lib/*` trỏ tới `../lib` của web: dữ liệu tuyến mẫu, mô phỏng giờ xe đến, hội thoại xác nhận lên xe, định dạng lộ trình, hiểu lệnh nói. Chỉ nhập file không dùng API của trình duyệt hay server.

## Giới hạn

- Xe thật khi máy chủ lấy được dữ liệu của thành phố, không thì mô phỏng, giống bản web; vị trí người dùng là GPS thật. Không có GPS thì app dùng điểm mẫu gần ĐH Bách Khoa và ghi rõ.
- Micro luôn bật từ Android 13 trở lên. Máy cũ hơn, máy chưa cho phép micro, hoặc đang bật TalkBack (đọc to tên nút nên app sẽ nghe nhầm) thì bấm nút rồi nói.
- Mã QR tự mở khi xe đã báo "Lên xe" tới trạm, cần đăng nhập và liên kết CCCD trước. Phiên đăng nhập chỉ lưu qua `https`, nên server chạy bằng địa chỉ `http` trong Wi-Fi không đăng nhập được.
- App chỉ báo khi đang mở; màn hình được giữ sáng lúc theo dõi xe. Chưa có thông báo nền.
- "Về nhà" vẫn là lộ trình mẫu về Bến xe Quận 8.
- Ảnh bản đồ dùng server miễn phí của OpenStreetMap France, đủ để thử; phát hành rộng cần nhà cung cấp bản đồ riêng.
