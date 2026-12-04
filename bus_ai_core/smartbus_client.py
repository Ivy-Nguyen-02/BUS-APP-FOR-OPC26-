# Gửi telemetry từ camera AI lên server SmartBus (POST /api/telemetry).
#
# Cấu hình bằng biến môi trường:
#   SMARTBUS_API_URL     mặc định http://localhost:3000/api/telemetry
#   SMARTBUS_CAMERA_KEY  API key của camera này; mặc định dev-key-<camera id> (chỉ dùng khi chạy local)
#
# Việc gửi chạy ở luồng nền nên không làm chậm vòng lặp camera; nếu server tắt thì chỉ in cảnh báo.

import os
import threading

import requests

API_URL = os.environ.get("SMARTBUS_API_URL", "http://localhost:3000/api/telemetry")
TIMEOUT_SECONDS = 3

_busy = threading.Lock()


def _post(payload, camera_id):
    key = os.environ.get("SMARTBUS_CAMERA_KEY", f"dev-key-{camera_id}")
    try:
        res = requests.post(
            API_URL,
            json=payload,
            headers={"Authorization": f"Bearer {key}"},
            timeout=TIMEOUT_SECONDS,
        )
        if res.status_code >= 400:
            print(f"[smartbus] Server trả lỗi {res.status_code}: {res.text}")
    except requests.RequestException as error:
        print(f"[smartbus] Không gửi được lên {API_URL}: {error}")
    finally:
        _busy.release()


def send_telemetry(payload, camera_id):
    """Gửi một bản ghi; bỏ qua nếu lần gửi trước chưa xong (server chậm hoặc mất mạng)."""
    if not _busy.acquire(blocking=False):
        return
    threading.Thread(target=_post, args=(payload, camera_id), daemon=True).start()
