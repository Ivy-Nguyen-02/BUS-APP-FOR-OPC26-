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
- `src/accessible/`: chế độ khiếm thị; `journey-guide.tsx` dẫn suốt chuyến đi.
- `src/components/account-screen.tsx`: đăng nhập, đăng ký, liên kết CCCD bằng chính trang web, mở trong app và dùng chung phiên đăng nhập. `boarding-pass-dialog.tsx` là mã QR đi xe.
- `src/lib/`: gọi server, vị trí, giọng nói, lưu trên máy. `theme.ts` là bản hex của các màu trong `app/globals.css`; sửa màu thì sửa cả hai nơi.
- `modules/trip-clock/`: module Android nhỏ của riêng app, giữ các bộ đếm giờ chạy khi tắt màn hình (React Native dừng chúng khi app không còn trên màn hình). `src/lib/trip-service.ts` bật nó cùng thông báo thường trực của expo-location, chỉ trong lúc theo một chuyến.
- `@/lib/*` trỏ tới `../lib` của web: dữ liệu tuyến mẫu, mô phỏng giờ xe đến, định dạng lộ trình, hiểu lệnh nói. Chỉ nhập file không dùng API của trình duyệt hay server.

## Chế độ khiếm thị

- Lần đầu mở, app nói trước là điện thoại sắp hỏi quyền vị trí rồi micro, vì hai câu hỏi đó của Android không có tiếng nếu không bật TalkBack. Điện thoại đang tắt định vị thì app cũng nói trước khi hiện câu hỏi bật.
- Ngắt lời được: app đang đọc mà bạn nói thì giọng đọc dừng để nghe; không phải lệnh thì đọc tiếp từ chỗ dừng. Tiếng của chính app lọt vào micro được lọc bỏ (`lib/barge-in.ts`). Tắt màn hình, bật TalkBack, hoặc đang đọc bằng giọng có sẵn của máy thì không ngắt bằng lời được.
- Micro mở liên tục, kể cả sau khi app đọc xong, để không mất đầu câu trả lời. Giọng nhỏ hay ở xa được khuếch đại trước khi đưa cho bộ nhận giọng nói (`patches/expo-speech-recognition@58.2.0.patch`, lớp `VoiceGain`); nâng cấp thư viện đó thì phải làm lại bản vá.
- Quanh đó có nhiều trạm thì app đọc từng trạm kèm khoảng cách để chọn bằng số hoặc bằng cách chạm.
- Chọn xe xong, app chỉ đường đi bộ tới trạm, tự báo tài xế là bạn sẽ lên xe và cần giúp, rồi báo xe còn mấy phút. Chạm nút xanh để huỷ.
- Tắt màn hình, cất máy vào túi: app vẫn chỉ đường và báo xe.
- Bật TalkBack thì con trỏ nhảy tới tiêu đề màn hình mới, và giọng của app chờ TalkBack đọc xong tiêu đề.

## Giới hạn

- Xe thật khi máy chủ lấy được dữ liệu của thành phố, không thì mô phỏng, giống bản web; vị trí người dùng là GPS thật. Không có GPS thì app dùng điểm mẫu gần ĐH Bách Khoa và ghi rõ.
- Micro luôn bật từ Android 13 trở lên. Máy cũ hơn, máy chưa cho phép micro, hoặc đang bật TalkBack (đọc to tên nút nên app sẽ nghe nhầm) thì bấm nút dài màu đen rồi nói. Máy không nhận được tiếng Việt liên tục thì app tự chuyển sang cách này và hôm sau thử lại.
- Mã QR tự mở khi xe đã báo "Lên xe" tới trạm, cần đăng nhập và liên kết CCCD trước. Phiên đăng nhập chỉ lưu qua `https`, nên server chạy bằng địa chỉ `http` trong Wi-Fi không đăng nhập được.
- App chỉ báo trong lúc theo một chuyến; vuốt tắt app là dừng. Có hãng điện thoại tự tắt app chạy nền để tiết kiệm pin: khi đó cho SmartBus chạy không giới hạn trong phần Pin của máy.
- App không xin quyền gửi thông báo để khỏi thêm một câu hỏi, nên từ Android 13 thông báo thường trực không hiện ra; dẫn đường vẫn chạy.
- Ảnh bản đồ dùng server miễn phí của OpenStreetMap France, đủ để thử; phát hành rộng cần nhà cung cấp bản đồ riêng.
