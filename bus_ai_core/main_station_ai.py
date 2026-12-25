import cv2
from ultralytics import YOLO
import time
import json
import numpy as np
from smartbus_client import send_telemetry

# Mã camera trạm, phải trùng với camera đã đăng ký trên server SmartBus
STATION_ID = "STATION_BKHCMC_01"

# 1. Load mô hình YOLOv8
model = YOLO("best (1).pt")

# 2. Khởi động camera tại trạm
cap = cv2.VideoCapture(0)

# Định nghĩa hàm phân loại density theo ngưỡng mới của nhóm
def get_station_density(passenger_count):
    if passenger_count <= 10:
        return "LOW", f"({passenger_count} passengers)", (0, 255, 0)       # Xanh lá
    elif 10 < passenger_count <= 20:
        return "MEDIUM", f"({passenger_count} passengers)", (0, 255, 255) # Vàng
    else:
        return "HIGH", f"({passenger_count} passengers)", (0, 0, 255) # Đỏ

# Vùng chờ (WAITING ZONE ROI) phủ rộng khu vực trạm (bao gồm cả ghế ngồi và khu vực đứng)
roi_pts = np.array([[30, 30], [610, 30], [630, 450], [10, 450]], np.int32)

print("Operating AI Camera at the Bus Stop... Enter 'q' to exit.")
last_json_time = 0

while cap.isOpened():
    ret, frame = cap.read()
    if not ret:
        break

    frame = cv2.resize(frame, (640, 480))

    # Hạ conf xuống 0.35 để bắt tốt người ngồi (thường bị khuất góc hoặc nhỏ hơn người đứng)
    results = model(frame, conf=0.35, iou=0.45, classes=[0], verbose=False)
    
    passenger_count = 0
    
    for r in results:
        boxes = r.boxes
        for box in boxes:
            x1, y1, x2, y2 = map(int, box.xyxy[0])
            
            # ĐỐI VỚI CẢ NGƯỜI ĐỨNG VÀ NGỒI:
            # Ta dùng điểm tâm (center point) hoặc kiểm tra phần thân (ví dụ: trọng tâm khung bounding box)
            # Thay vì chỉ lấy điểm chân, ta lấy điểm giữa của người: (x_center, y_center)
            center_point = (int((x1 + x2) / 2), int((y1 + y2) / 2))
            
            # Hoặc dùng cách kiểm tra phần đáy trên cao hơn một chút (để bao quát cả lúc ngồi ghế)
            # Ở đây dùng điểm tâm `center_point` hoặc `(x_center, y2 - 10)` là tối ưu nhất cho cả đứng và ngồi.
            check_point = (int((x1 + x2) / 2), int(y1 + (y2 - y1) * 0.7)) # Điểm nằm ở 70% chiều cao từ trên xuống (vùng ngực/bụng)
            
            # Kiểm tra xem điểm này có nằm trong vùng WAITING ZONE không
            in_zone = cv2.pointPolygonTest(roi_pts, check_point, False) >= 0
            
            if in_zone:
                passenger_count += 1
                # Vẽ khung màu xanh lá cho hành khách ở trong trạm (cả đứng lẫn ngồi)
                cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
                cv2.circle(frame, check_point, 4, (0, 255, 255), -1)
                cv2.putText(frame, "Passenger", (x1, y1 - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 0), 1)
            else:
                # Người ở ngoài vùng trạm
                cv2.rectangle(frame, (x1, y1), (x2, y2), (120, 120, 120), 1)

    # Tính toán trạng thái mật độ
    density_status, display_text, text_color = get_station_density(passenger_count)
    
    # Kiểm tra camera bị che
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    is_camera_blocked = bool(np.mean(gray) < 15)

    # --- HIỂN THỊ TRÊN GIAO DIỆN ---
    cv2.polylines(frame, [roi_pts], True, (255, 150, 0), 2)
    cv2.putText(frame, "WAITING ZONE (Seats & Standing)", (25, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 150, 0), 2)

    cv2.putText(frame, f"PASSENGERS: {passenger_count}", (30, 70), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
    cv2.putText(frame, f"DENSITY: {display_text}", (30, 110), cv2.FONT_HERSHEY_SIMPLEX, 0.7, text_color, 2)
    
    if is_camera_blocked:
        cv2.putText(frame, "CAMERA IS BLOCKED!", (30, 150), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 255), 2)

    # --- XUẤT JSON TELEMETRY (Mỗi 2 giây) ---
    current_time = time.time()
    if current_time - last_json_time >= 2.0:
        telemetry_data = {
            "station_id": STATION_ID,
            "passenger_count": int(passenger_count),
            "density_status": density_status,
            "is_camera_blocked": is_camera_blocked,
            "timestamp": int(current_time)
        }
        print(json.dumps(telemetry_data, ensure_ascii=False))
        send_telemetry(telemetry_data, STATION_ID)
        last_json_time = current_time

    cv2.imshow("HCMC Smart Bus Station - Station AI Monitor", frame)

    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

cap.release()
cv2.destroyAllWindows()