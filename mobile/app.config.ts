import type { ExpoConfig } from 'expo/config'

// Bản phát hành lên cửa hàng chỉ nói chuyện với server qua https. Các bản thử (dev, preview) cho phép
// http để điện thoại gọi được server chạy trên máy tính cùng Wi-Fi.
const isProduction = process.env.EAS_BUILD_PROFILE === 'production'

const config: ExpoConfig = {
  name: 'SmartBus',
  slug: 'smartbus',
  version: '0.3.7',
  platforms: ['android'],
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  scheme: 'smartbus',
  icon: './assets/icon.png',
  android: {
    // Không đổi được nữa sau khi đã đưa lên Google Play.
    package: 'com.smartbus.passenger',
    // Tăng mỗi lần phát hành, để Android nhận ra bản mới.
    versionCode: 10,
    adaptiveIcon: {
      backgroundColor: '#ffffff',
      foregroundImage: './assets/adaptive-logo.png',
      // Một màu: hình xe đơn giản, vì logo nhiều màu sẽ thành một mảng đặc.
      monochromeImage: './assets/adaptive-foreground.png',
    },
    permissions: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'RECORD_AUDIO', 'VIBRATE', 'CAMERA'],
    // Thư viện và mẫu dự án xin sẵn, app không dùng: đổi cài đặt máy, đọc ghi tệp, vẽ đè lên app khác.
    blockedPermissions: ['WRITE_SETTINGS', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'SYSTEM_ALERT_WINDOW'].map((name) => `android.permission.${name}`),
    // Tránh khóa bàn phím che ô nhập.
    softwareKeyboardLayoutMode: 'resize',
  },
  plugins: [
    'expo-font',
    'expo-status-bar',
    'expo-asset',
    ['expo-splash-screen', { backgroundColor: '#ffffff', image: './assets/splash.png', imageWidth: 160 }],
    ['expo-build-properties', { android: { usesCleartextTraffic: !isProduction, buildArchs: ['arm64-v8a', 'armeabi-v7a'] } }],
    // Thông báo thường trực giữ app chạy khi tắt màn hình, chỉ trong lúc theo một chuyến (src/lib/trip-service.ts).
    ['expo-location', { locationWhenInUsePermission: 'SmartBus dùng vị trí để tìm trạm xe buýt gần bạn.', isAndroidForegroundServiceEnabled: true, androidForegroundServiceIcon: './assets/adaptive-foreground.png' }],
    ['expo-speech-recognition', { microphonePermission: 'SmartBus dùng micro để nghe lệnh của bạn.', speechRecognitionPermission: 'SmartBus nhận giọng nói để tìm đường.' }],
    '@maplibre/maplibre-react-native',
  ],
}

export default config
