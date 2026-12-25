# Dữ liệu xe buýt

App đọc thư mục này mỗi lần server khởi động (`pnpm dev`, `pnpm start`) và ghi vào database.
Muốn thêm hoặc sửa tuyến thì sửa file ở đây, **không sửa trực tiếp trong database**.

```
data/bus/
├── stops.csv            danh sách trạm
├── routes/<số>.json     mỗi tuyến một file
└── shapes/<số>-<0|1>.json   đường đi trên bản đồ (không bắt buộc)
```

## Cách nhanh nhất: lấy từ hệ thống xe buýt thành phố

```bash
pnpm bus:city --cache .city-cache            # mọi tuyến buýt
pnpm bus:city --cache .city-cache 08 19 150  # chỉ các tuyến này
pnpm bus:check                               # kiểm tra
```

Lệnh đọc dữ liệu công khai của Trung tâm Quản lý Giao thông công cộng TP.HCM (nguồn của buyttphcm.com.vn):
trạm theo đúng thứ tự, đường đi, đơn vị vận hành, giờ chạy, giãn cách, giá vé và **giờ xuất bến của từng chuyến**
(`timetables` trong file tuyến, theo nhóm ngày T2…CN). `id` trạm đã có được giữ nguyên: trạm của thành phố
được ghép với dòng cũ theo `city_id`, nếu chưa có thì theo vị trí và tên. Tuyến mà thành phố không còn liệt kê
thì để nguyên. Thư mục cache không commit; xoá nó để tải dữ liệu mới.

## Nguồn phụ: OpenStreetMap

```bash
pnpm bus:osm --network --cache .osm-cache    # toàn bộ mạng "Xe buýt Thành phố Hồ Chí Minh"
pnpm bus:osm --around 10.7929,106.6535,600   # mọi tuyến có trạm trong 600 m quanh một điểm
pnpm bus:osm 17376396 17376397               # tuyến cụ thể (mỗi chiều là một relation)
pnpm bus:check                               # kiểm tra
```

Lệnh tải theo lô 15 relation. Server Overpass công cộng chậm và hay báo lỗi 502 (lệnh tự thử lại);
toàn mạng mất khoảng 20–40 phút. Với `--cache <thư mục>` mỗi lô đã tải được lưu lại, chạy lại lệnh
sẽ tiếp tục từ chỗ dừng (thư mục cache đừng commit). Chỉ lấy mạng xe buýt TP.HCM: tuyến Bình Dương,
Đồng Nai trùng số tuyến nên bị bỏ qua, trừ khi thêm `--any-network`.

Khi nhập, đường đi được lược bớt điểm (bỏ điểm lệch dưới ~4 m), các đoạn đường lạc trong relation
(nhánh vào bãi xe, đoạn thêm sai thứ tự) bị bỏ, và đường được quay cho cùng chiều với thứ tự trạm.
Tuyến `156D` + `156V` (đi/về) được gộp thành tuyến `156`.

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
   | `city_id` | | id trạm trong hệ thống của thành phố, để lệnh `bus:city` nhận ra trạm |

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

171 tuyến (tháng 12/2026) lấy từ hệ thống thông tin xe buýt của Trung tâm Quản lý Giao thông công cộng
TP.HCM; trường `source` trong mỗi file tuyến ghi rõ. Điều kiện sử dụng dữ liệu này chưa được xác nhận với
Trung tâm: cần hỏi trước khi công bố app.

6 tuyến thành phố không còn liệt kê (62-6, 70-5, D2, D3, TGC01, TIA) vẫn là bản từ OpenStreetMap
(© OpenStreetMap contributors, giấy phép [ODbL](https://www.openstreetmap.org/copyright)); bản này có thể
thiếu đoạn đường hoặc sai thứ tự trạm.

`pnpm bus:check` báo "đoạn hở" ở các tuyến liên tỉnh chạy cao tốc, nơi hai trạm liền nhau cách xa nhau.
