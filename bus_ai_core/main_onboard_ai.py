# On_board AI Script:
import cv2
from ultralytics import YOLO
import time
import json
import numpy as np
from smartbus_client import send_telemetry

# Cố định Bus ID của chuyến xe đang chạy 
CURRENT_BUS_ID = "BUS_01" 

# Load model YOLOv8 đã train
model = YOLO("best (1).pt")

# Khởi động camera trên xe 
cap = cv2.VideoCapture(0)

def get_bus_capacity(bus_id):
    # Database giả lập trên xe
    bus_db = {
        "BUS_01": {"seats": 30, "standing": 20},
        "BUS_02": {"seats": 25, "standing": 15}
    }
    return bus_db.get(bus_id, {"seats": 30, "standing": 20})

def calculate_bus_density(passenger_count, bus_id):
    config = get_bus_capacity(bus_id)
    seats = config["seats"]
    standing = config["standing"]
    max_capacity = seats + standing
    
    if passenger_count <= seats:
        return "Available seats"
    elif seats < passenger_count <= max_capacity:
        return "Standing capacity only"
    else:
        return "Overload"

print(f"Operating Camera AI Onboard: {CURRENT_BUS_ID}...")

last_json_time = 0

while cap.isOpened():
    ret, frame = cap.read()
    if not ret:
        break

    # Resize để tăng tốc độ xử lý trên thiết bị gắn trên xe (Jetson Nano / Raspberry Pi / PC)
    frame = cv2.resize(frame, (640, 480))

    # Chạy YOLOv8 detect class 0 (person)
    results = model(frame, conf=0.4, classes=[0], verbose=False)
    
    passenger_count = 0
    for r in results:
        boxes = r.boxes
        passenger_count = len(boxes)
        for box in boxes:
            x1, y1, x2, y2 = map(int, box.xyxy[0])
            # Vẽ khung nhận diện hành khách trên xe
            cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
            cv2.putText(frame, "Passenger", (x1, y1 - 10), 
                        cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 2)

    # Tính toán trạng thái mật độ dựa trên database cấu hình xe
    density_status = calculate_bus_density(passenger_count, CURRENT_BUS_ID)

    # Hiển thị thông tin trực tiếp lên màn hình giám sát của tài xế/hệ thống
    cv2.putText(frame, f"Bus ID: {CURRENT_BUS_ID}", (30, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 0), 2)
    cv2.putText(frame, f"Passengers: {passenger_count}", (30, 80), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
    cv2.putText(frame, f"Status: {density_status}", (30, 120), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)

    # Kiểm tra camera bị che:
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    is_camera_blocked = bool(np.mean(gray) < 15)
    if is_camera_blocked:
            cv2.putText(frame, "CAMERA IS BLOCKED!", (30, 150), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 255), 2)

    # Xuất chuỗi JSON Telemetry mỗi 2 giây để gửi về server quản lý trung tâm
    current_time = time.time()
    if current_time - last_json_time >= 2.0:
        telemetry_data = {
            "bus_id": CURRENT_BUS_ID,
            "passenger_count": int(passenger_count),
            "density_status": density_status,
            "is_camera_blocked": is_camera_blocked,
            "timestamp": int(current_time)
        }
        print(json.dumps(telemetry_data, ensure_ascii=False))
        send_telemetry(telemetry_data, CURRENT_BUS_ID)
        last_json_time = current_time

    cv2.imshow("HCMC Smart Bus - Onboard AI Monitor", frame)

    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

cap.release()
cv2.destroyAllWindows()