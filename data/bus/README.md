# Dữ liệu xe buýt

App đọc thư mục này mỗi lần server khởi động (`pnpm dev`, `pnpm start`) và ghi vào database.
Muốn thêm hoặc sửa tuyến thì sửa file ở đây, **không sửa trực tiếp trong database**.

```
data/bus/
├── stops.csv            danh sách trạm
├── routes/<số>.json     mỗi tuyến một file
└── shapes/<số>-<0|1>.json   đường đi trên bản đồ (không bắt buộc)
```

## Cách nhanh nhất: lấy từ OpenStreetMap

```bash
pnpm bus:osm --around 10.7929,106.6535,600   # mọi tuyến có trạm trong 600 m quanh một điểm
pnpm bus:osm 17376396 17376397               # tuyến cụ thể (mỗi chiều là một relation)
pnpm bus:check                               # kiểm tra
```

Tìm relation id: mở https://www.openstreetmap.org, tìm tuyến (ví dụ "Bus 08"), số trong địa chỉ
`/relation/<id>` là id. Chạy lại lệnh sẽ cập nhật tuyến mà **không đổi id trạm** (khớp qua cột
`osm_node`). Giá vé và màu không có trên OSM nên được giữ từ file cũ.

## Thêm tay

1. **Trạm** — thêm dòng vào `stops.csv`:

   | cột | bắt buộc | ví dụ |
   |---|---|---|
   | `id` | ✓ | `dai-hoc-bach-khoa` — chữ thường không dấu, số, dấu `-`; không đổi sau khi đã dùng |
   | `code` | | mã trạm của Sở GTVT, nếu có |
   | `name` | ✓ | `Đại học Bách Khoa` |
   | `street` | | `268 Lý Thường Kiệt` |
   | `lat`, `lng` | ✓ | `10.77254`, `106.65765` (chuột phải trên Google Maps để copy) |
   | `osm_node` | | id node trên OpenStreetMap, để lệnh `bus:osm` nhận ra trạm |

   Hai bên đường là hai trạm khác nhau (mỗi chiều xe dừng một bên).

2. **Tuyến** — copy `routes/_mau.json` thành `routes/<số tuyến>.json` rồi sửa.
   `directions[0]` là lượt đi, `directions[1]` là lượt về (không bắt buộc), mỗi chiều liệt kê
   `id` trạm theo đúng thứ tự xe chạy. Giờ chạy, tần suất, giá vé không biết thì bỏ trống — app ghi "Chưa có dữ liệu".

3. **Đường đi** (không bắt buộc) — `shapes/<số tuyến>-<0|1>.json` là mảng `[[lat, lng], …]`.
   Không có thì bản đồ nối thẳng giữa các trạm.

4. Chạy `pnpm bus:check`, rồi khởi động lại `pnpm dev` (hoặc `pnpm bus:sync` khi dev đang tắt).

Xoá một tuyến hay trạm khỏi file thì trong database nó chỉ bị đánh dấu ngừng hoạt động
(`active = false`), vì xe, camera và lịch sử vẫn tham chiếu tới nó.

## Nguồn

Tuyến 08 và các tuyến qua Ngã tư Bảy Hiền được lấy từ OpenStreetMap
(© OpenStreetMap contributors, giấy phép [ODbL](https://www.openstreetmap.org/copyright)).
Khi công bố app cần ghi nguồn này; dữ liệu OSM có thể thiếu hoặc khác thực tế, nên đối chiếu với
thông tin của Trung tâm Quản lý Giao thông công cộng TP.HCM trước khi dùng thật.
