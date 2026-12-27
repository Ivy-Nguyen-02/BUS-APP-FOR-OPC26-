# SmartBus – BUS-APP-FOR-OPC26

Ứng dụng xe buýt thông minh cho TP.HCM, gồm:

- **Web app** (Next.js): giao diện hành khách (có chế độ hỗ trợ người khiếm thị) và bảng điều khiển tài xế.
- **Backend** (Next.js Route Handlers + Postgres): lưu tuyến, trạm, tài xế, báo cáo SOS và nhận số liệu từ camera AI.
- **Camera AI** (`bus_ai_core/`, Python + YOLOv8): đếm người trên xe và ở trạm, gửi số liệu lên backend.

## Chạy web app

Cần Node.js 20 trở lên và pnpm. Không cần cài database.

```bash
pnpm install
pnpm dev
```

Mở http://localhost:3000 (trang giới thiệu); bấm **Vào ứng dụng** để tới `/hanh-khach`: bản đồ quanh bạn, ô tìm đường và các trạm gần nhất. Đăng nhập ở `/dang-nhap`: chọn **Hành khách** (số điện thoại) hoặc **Tài xế** (tên đăng nhập) để vào đúng app. Các trang của hành khách không có đường dẫn sang app tài xế. Lần chạy đầu, server tự tạo database (PGlite, lưu ở `.data/pglite`) và dữ liệu mẫu.

Tài khoản tài xế mẫu (chỉ để chạy thử): `busapp` / `oisp2026` (xe 51B-12345), `taixe2` / `oisp2026` (xe 51B-67890) và `demo` / `oisp2026` (xe demo 4 chỗ).

Tài khoản mẫu khác: hành khách `0900000001` / `oisp2026`, quản trị `admin` / `oisp2026`.

- **Hành khách** tự đăng ký ở `/hanh-khach/dang-ky`; trong `/hanh-khach/tai-khoan` có liên kết CCCD, xác thực sinh viên, sửa họ tên, đổi mật khẩu, xoá tài khoản. Quên mật khẩu: `/hanh-khach/quen-mat-khau` (mã 6 số qua SMS; khi chạy local mã hiện ngay trên màn hình vì chưa nối dịch vụ SMS).
- **Quản trị** (`/admin`): duyệt xác thực sinh viên; tạo/khoá tài xế, đặt lại mật khẩu, đổi xe; thêm xe buýt và tạo khoá API cho camera AI trên xe; tạo/khoá quản trị viên. Mật khẩu tạm và khoá camera chỉ hiện một lần.
- Đổi/đặt lại mật khẩu hoặc khoá tài khoản sẽ đăng xuất tài khoản đó trên mọi thiết bị.

### Giao thông

Nút hình cọc giao thông trên bản đồ của hành khách tô tình trạng giao thông thật của TomTom lên các đường. Cần biến môi trường `TOMTOM_API_KEY` trên server (gói miễn phí, xem developer.tomtom.com); không có thì nút không hiện.

- Nhìn gần thì hiện mọi đường TomTom có dữ liệu; nhìn rộng dần thì còn đường lớn, rồi chỉ đường chính; rộng hơn nữa thì ẩn. Các mức nằm trong `lib/traffic.ts`.
- Dữ liệu đi qua `/api/traffic/{z}/{x}/{y}` để key không lộ ra trình duyệt, chỉ trong vùng xe buýt chạy, và được lưu đệm đúng thời gian TomTom cho phép.
- Giao thông trên màn hình tài xế vẫn là mô phỏng.

### Tìm đường

Mục **Tìm đường** của hành khách (và "Dẫn đường" bằng giọng nói ở chế độ khiếm thị) tính lộ trình trên tuyến và trạm trong database: đi bộ tới trạm, đi một hoặc hai tuyến, rồi đi bộ tới nơi. Điểm đi và điểm đến có thể là **địa chỉ** (`268 Lý Thường Kiệt`, `268/12 …`, `hẻm 216 …`), **tên đường**, **tên một nơi** (chùa, nhà thờ, trung tâm thương mại, rạp phim, công viên, bệnh viện, trường…), **loại nơi** (`chùa gần đây`, `siêu thị quận 5`) hoặc tên trạm; gõ không dấu hoặc viết tắt `đh`, `bv`, `bx`, `tttm`, `cmt8` đều được. Kết quả cho biết trạm gần nhất. Chọn một phương án để xem từng bước và vẽ lên bản đồ.

- API: `/api/places?q=<tên hoặc địa chỉ>&near=<lat>,<lng>` gợi ý địa điểm kèm trạm gần nhất, `/api/plan?from=<lat>,<lng>&toq=<tên hoặc địa chỉ>` trả các phương án. Mã nguồn: `lib/server/planner.ts` (lộ trình), `lib/server/places.ts` (tìm địa điểm).
- Địa điểm, đường và số nhà nằm trong `data/places/`, lấy từ OpenStreetMap (© OpenStreetMap contributors, ODbL) trong vòng 1,5 km quanh các trạm; cập nhật bằng `pnpm places:osm`. Việc tìm chạy trên server của app, không gửi nội dung tìm cho bên thứ ba. Không phải số nhà nào cũng có trên OpenStreetMap: khi thiếu, app dẫn tới số gần nhất hoặc đầu hẻm và nói rõ là gần đúng.
- **Thời gian là ước tính**: xe chạy trung bình 20 km/h theo chuỗi trạm, chờ bằng nửa giãn cách chuyến, đi bộ 75 m/phút; chưa dùng lịch từng chuyến và chưa tính kẹt xe. Giá vé là vé lượt cả tuyến.
- Vị trí hành khách là GPS của điện thoại; chưa có thì dùng điểm mẫu gần ĐH Bách Khoa (`USER_LOCATION`) và ghi rõ.

### Mã QR tự mở khi xe đến

Hành khách đã đăng nhập và liên kết CCCD, bấm (hoặc nói) **Lên xe** cho một chuyến, thì lúc xe đó tới trạm màn hình tự mở mã QR đi xe để đưa vào máy quét. Mã được tải sẵn từ lúc bấm nên mở được ngay, chỉ giữ trong bộ nhớ, mỗi chuyến tự mở một lần. Khoảng 5 phút trước khi xe đến, màn hình được giữ sáng. Chưa đăng nhập hoặc chưa liên kết CCCD thì thẻ theo dõi xe nhắc trước. Có cả trên web và app Android.

### Chế độ hỗ trợ người khiếm thị

Bật công tắc **Hỗ trợ khiếm thị** ở góc màn hình. Màn hình chính có sáu nút lớn và ba mức tốc độ đọc. Micro **luôn bật** trong chế độ này: cứ nói "về nhà", "xe sắp đến", "tôi muốn đi chợ Bến Thành", "quay lại"…, không cần bấm nút. App đang đọc thì cứ nói chen vào: app tự dừng để nghe, và đọc tiếp từ chỗ dở nếu đó không phải lệnh cho app (`lib/barge-in.ts` lọc tiếng của chính app mà micro thu lại). Chen lời bằng giọng nói cần Chrome, Edge hoặc Cốc Cốc trên máy tính hay Android; trên iPhone và Safari thì chạm nút dài ở dưới cùng (đang thử nói chen: mở `/hanh-khach?chen=1`). Safari có cách phát tiếng và nghe riêng vì lỗi WebKit 321436, xem `isSafari` trong `lib/speech.ts`. App chỉ làm theo câu ngắn, đúng lệnh, nên không trả lời chuyện người bên cạnh. Trình duyệt gửi tiếng nói cho dịch vụ nhận giọng nói của nó (Chrome dùng Google).

- **Dẫn suốt chuyến đi** (`journey-guide.tsx`): sau khi chọn một lộ trình, ứng dụng đọc xe còn mấy phút, báo và rung khi xe sắp vào trạm và khi xe đến; khi hành khách xác nhận lên xe thì tài xế được báo và khi xe rời trạm ứng dụng đếm trạm, nhắc trước một trạm và báo khi đến trạm xuống. Lộ trình hai tuyến được dẫn tiếp sang xe thứ hai.
- **Xác nhận lên xe bằng giọng nói** (`lib/boarding-dialogue.ts`, dùng chung với app Android): trên web, tìm được đường là tài xế được báo sẵn rằng bạn sẽ lên chuyến gần nhất mà bạn đi bộ kịp; chạm nút xanh để huỷ, app không hỏi lại. Trên app Android, khi xe sắp tới ứng dụng hỏi "Bạn có muốn lên chuyến này không?", phát tiếng bíp 880 Hz rồi nghe tối đa 5 giây. Nói "Có", "Xác nhận", "Lên xe", "Đúng rồi" để lên; "Không", "Hủy", "Bỏ qua" để chờ chuyến sau. Nghe không rõ thì hỏi lại một lần, sau đó chuyển sang hai nút nửa màn hình (hai nút này bấm được bất cứ lúc nào).
  - Hỏi trước khi xe đến 2 phút. Vì giờ mô phỏng chạy nhanh gấp 10, bản demo hỏi trước 30 giây thật (màn hình ghi khoảng 5 phút) để đủ thời gian trả lời.
  - Trong lúc hỏi và nghe, mọi thông báo khác phải chờ để micro không thu nhầm tiếng loa.
- **Xe sắp đến**: liệt kê xe sắp tới trạm gần nhất, chạm một xe để được báo khi xe đến.
- **Dẫn đường** và lệnh nói dùng bộ tìm đường ở trên; lộ trình tìm được có thể **lưu vào yêu thích** (lưu trên thiết bị).
- Dòng chữ lớn cuối màn hình hiện câu đang đọc. Cần trình duyệt có giọng đọc tiếng Việt; nhận giọng nói chỉ chạy trên trình duyệt hỗ trợ (Chrome, Safari).

### Báo khách chờ theo thời gian thực (`/ws`)

Mỗi xác nhận từ chế độ khiếm thị được gửi tới `POST /api/boarding/confirm`:

```json
{ "station_id": "bach-khoa", "route_id": "08", "bus_id": "08.0.3.1234", "confirmed": true, "method": "voice", "timestamp": "2026-12-06T14:55:00Z" }
```

`station_id` là id trong `data/bus/stops.csv`; `bus_id` là `tripKey` của `lib/live-arrivals.ts` (một xe ghé một trạm một lần); `method` là `voice` hoặc `button`; `confirmed: false` rút lại xác nhận trước đó. Xe đã rời trạm thì trả 409.

Server báo ngay qua `ws://<server>:3001/ws` (đổi cổng bằng biến môi trường `SMARTBUS_WS_PORT`):

- **Trang quản trị** `/admin/khach-cho`: số khách khiếm thị đang chờ ở từng trạm. Không nối được `/ws` thì trang tự hỏi lại mỗi 3 giây.
- **Thiết bị tại trạm (ESP32)**: nối `ws://<server>:3001/ws?key=<API key camera của trạm>`, chỉ nhận tin của trạm đó. Khi chạy local, key mẫu của trạm ĐH Bách Khoa là `dev-key-STATION_BKHCMC_01`.

```json
{ "type": "station", "station": { "station_id": "bach-khoa", "name": "Đại học Bách Khoa", "waiting": 1, "buses": [{ "bus_id": "08.0.3.1234", "route_id": "08", "riders": 1, "departs_at": "2026-12-06T14:56:10.000Z" }] } }
```

Bật đèn và loa khi `waiting` lớn hơn 0, tắt khi về 0. Tin này được gửi khi vừa kết nối, khi có khách xác nhận hoặc huỷ, và khi xe rời trạm. Repo chưa có firmware cho ESP32.

Cổng `/ws` cần server chạy liên tục (`pnpm start`), không chạy trên Vercel. Trang mở bằng HTTPS cần proxy cấp `wss` cho cổng này; nếu không, trang quản trị dùng cách hỏi lại mỗi 3 giây. Khi chạy nhiều server cùng lúc, mỗi server chỉ báo cho các thiết bị nối vào chính nó.

### App Android

App hành khách bằng React Native (Expo) nằm trong [`mobile/`](mobile/README.md), dùng API của web này và chung logic trong `lib/`. `GET /api/stops?near=<lat>,<lng>` trả các trạm gần nhất cho app.

### Bảng điện tử tại trạm

Mở http://localhost:3000/tram (mặc định trạm ĐH Bách Khoa) hoặc `/tram?tram=<id trạm trong data/bus/stops.csv>`. Bảng hiện các xe sắp đến của mọi tuyến đón khách tại trạm, vị trí xe trên bản đồ, báo khi xe sắp vào trạm (bấm **Bật loa thông báo** để nghe đọc), và nút **Lên xe** cho từng xe: mỗi khách nhấn một lần, bảng đếm số khách và hiện nút **Huỷ** bên cạnh để bớt một khách.

- **Giọng nói**: bấm **Bật giọng nói** rồi nói “Lên xe 08”, “Huỷ xe 08”, “Bao lâu nữa có xe?”, “Xe 94 tới chưa?”, “Bật loa”, “Tắt loa” (`lib/station-voice.ts`). Khi bật, micro nghe liên tục; Chrome gửi âm thanh lên máy chủ của Google để nhận giọng nói, nên cần có mạng và nên báo cho khách biết.
- Hành khách cũng theo dõi và xác nhận được trên điện thoại: `/hanh-khach` → mục "Trạm gần bạn" → chạm vào một xe.
- Xác nhận lưu trong bảng `boarding_confirmations` (API `/api/boarding`), nên bảng trạm, điện thoại và màn hình tài xế thấy nhau dù ở thiết bị khác nhau.
- **Vị trí xe và giờ đến**: nơi nào hệ thống xe buýt thành phố báo có xe thật đang đến trạm thì dùng dữ liệu đó (`lib/server/city-arrivals.ts`, chỉ gọi được từ máy chủ ở Việt Nam); không thì dùng mô phỏng (`lib/live-arrivals.ts`), tính theo đồng hồ trên lộ trình thật, chạy nhanh gấp 10. Mỗi trạm chỉ dùng một nguồn và luôn ghi rõ nguồn nào.
- Chế độ khiếm thị chỉ đếm trạm trên xe mô phỏng. Khi đi xe thật, ứng dụng chỉ báo giờ đến trạm xuống nếu thành phố có dữ liệu của xe đó, và luôn nhắc hỏi tài xế.

### Giả lập camera (không cần camera thật)

Mở terminal thứ hai trong lúc `pnpm dev` đang chạy:

```bash
pnpm camera:simulate            # gửi số liệu giả cho mọi camera mẫu mỗi 2 giây
pnpm camera:simulate --assist   # thêm một yêu cầu hỗ trợ người khiếm thị tại ĐH Bách Khoa
```

### Camera AI trên trình duyệt (dùng điện thoại, laptop làm camera)

Trang `/camera` (cuối trang chủ: **Sử dụng thiết bị này làm camera AI**) biến laptop hoặc điện thoại thành camera. Người dùng không phải nhập khoá nào. AI (MediaPipe, chạy ngay trên thiết bị) nhận diện người, đếm, và gửi số lên máy chủ mỗi 2 giây, giống script Python. Video không rời khỏi thiết bị.

- **Camera trên xe**: tài xế đăng nhập, bấm **Dùng thiết bị này làm camera** (hoặc chạm **Camera AI** trên thanh trạng thái). Server tự cấp khoá cho đúng xe của tài xế đó. Nếu xe đã có camera khác, trang hỏi trước khi thay.
- **Camera ở trạm**: người phụ trách đăng ký camera rồi mở liên kết cài đặt (hoặc quét mã QR in ra) một lần trên thiết bị sẽ làm camera:

  ```bash
  pnpm camera:add STATION_BKHCMC_01 station bach-khoa https://<địa chỉ web>
  ```

  Mã trạm lấy trong `data/bus/stops.csv`. Khoá nằm sau dấu `#` nên không gửi lên server hay ghi vào log; mở xong, trang xoá nó khỏi thanh địa chỉ và lưu trên thiết bị. Mỗi liên kết chỉ dùng cho một thiết bị, đừng đăng công khai. Chạy lại lệnh với cùng mã camera để lấy liên kết mới; thiết bị cũ ngừng hoạt động.
- Khi chạy local (`pnpm dev`), trang `/camera` có thêm mục **Dev: dùng camera mẫu** để chọn nhanh một trạm hoặc xe. Nếu một xe đã được tài xế dùng thiết bị khác làm camera, khoá mẫu của xe đó hết tác dụng (kể cả với `camera:simulate`) cho đến khi `pnpm db:reset`.
- Nếu đang chạy `pnpm camera:simulate`, bỏ camera đó ra khỏi giả lập: `pnpm camera:simulate --skip STATION_BKHCMC_01`.
- **Điện thoại chỉ cho mở camera trên HTTPS.** Chạy `pnpm dev:https`, rồi trên điện thoại mở `https://<IP máy tính>:3000/camera` và chấp nhận cảnh báo chứng chỉ.
- Xe `51B-DEMO` chỉ có 4 chỗ (tài khoản tài xế `demo` / `oisp2026`): 3 người trước camera là "Đông", 5 người là "Quá tải".

**Kịch bản demo:** laptop A mở `/camera` (đã cài cho Trạm ĐH Bách Khoa); laptop B mở `/hanh-khach` (mục "Trạm gần bạn") và `/tai-xe`. Người đứng vào/ra khỏi khung hình làm số người chờ thay đổi trên app; che camera thì tài xế thấy cảnh báo.

### Chỉ đường đi bộ

Mọi hành khách: mở một trạm hoặc đang theo dõi xe thì bấm **Chỉ đường đi bộ tới trạm**; trong mục **Tìm đường**, mở **Chỉ đường đi bộ** ở từng đoạn. Bản đồ vẽ đường theo phố, bên dưới là từng chỗ rẽ; đi theo thì bước hiện tại sáng lên, đi lệch thì app tìm lại đường (`lib/walk-steps.ts`, `lib/use-walk-route.ts`). Không lấy được đường thì bản đồ nối thẳng như cũ.

Người khiếm thị: khi đang dẫn đường, app chỉ từng bước đi bộ đến trạm bằng giọng nói: hướng đi lúc bắt đầu, báo trước và báo ngay tại chỗ rẽ, nhắc khi đi ngược hay đi lệch, và báo khi tới trạm. Đường đi lấy từ TomTom qua `POST /api/walk`, dùng chung `TOMTOM_API_KEY` (gói miễn phí 20.000 lượt mỗi tháng). Không có key hoặc mất mạng thì app nói là chưa chỉ được và nhờ người chỉ giúp.

- Phần tính toán nằm ở `lib/walk.ts`, dùng chung cho web và app Android.
- Vị trí của người dùng chỉ được gửi tới TomTom để hỏi đường, không lưu và không ghi vào log.

## Database

| Tình huống | Dùng gì | Cần làm |
|---|---|---|
| Chạy trên máy (mặc định) | PGlite: Postgres chạy ngay trong Node | Không cần gì |
| Postgres riêng (Docker/OrbStack) hoặc cloud (Neon, Supabase) | Postgres | Đặt `DATABASE_URL` trong `.env.local` (xem `.env.example`) |

Lệnh:

```bash
pnpm db:setup      # tạo/cập nhật bảng và nạp dữ liệu mẫu (pnpm dev đã tự làm)
pnpm db:reset      # xoá sạch dữ liệu rồi tạo lại
pnpm db:generate   # sau khi sửa lib/db/schema.ts: sinh file migration mới trong drizzle/
pnpm db:studio     # xem/sửa dữ liệu trên trình duyệt (https://local.drizzle.studio)
pnpm bus:check     # kiểm tra dữ liệu tuyến/trạm trong data/bus/
pnpm bus:city --cache .city-cache            # cập nhật toàn bộ tuyến, trạm, lịch chạy từ hệ thống xe buýt TP.HCM
pnpm bus:osm --network --cache .osm-cache    # nguồn phụ: OpenStreetMap
pnpm camera:add <mã camera> <bus|station> <mã xe | mã trạm> [địa chỉ web]   # đăng ký camera, in ra liên kết cài đặt
pnpm places:osm                              # cập nhật địa điểm, đường, số nhà cho ô tìm kiếm
```

> Với PGlite, chỉ một tiến trình được mở `.data/pglite` cùng lúc: **tắt `pnpm dev` trước khi chạy `db:*` (kể cả `db:studio`) hay `camera:add`**.

Bảng chính (`lib/db/schema.ts`): `routes`, `stops`, `route_directions`, `route_stops`, `vehicles`, `drivers`, `driver_reports`, `cameras`, `telemetry`, `assistance_requests`.

**Tuyến và trạm** không nằm trong code mà ở `data/bus/` (CSV + JSON), được đồng bộ vào database mỗi lần server khởi động. Hiện có 177 tuyến (~5.950 trạm, cả lượt đi và lượt về, kèm giờ xuất bến từng chuyến): 171 tuyến lấy từ hệ thống thông tin xe buýt của Trung tâm Quản lý Giao thông công cộng TP.HCM (`pnpm bus:city`), 6 tuyến còn lại từ OpenStreetMap (© OpenStreetMap contributors, ODbL); demo tập trung vào tuyến 08 quanh Ngã tư Bảy Hiền. Server chỉ ghi lại dữ liệu vào database khi file trong `data/bus/` thay đổi. Cách thêm/sửa tuyến: xem [`data/bus/README.md`](data/bus/README.md).

## API

| Method | Đường dẫn | Ai gọi | Mô tả |
|---|---|---|---|
| POST | `/api/telemetry` | Camera AI (`Authorization: Bearer <key>`) | Gửi một bản ghi: JSON giống hệt script trong `bus_ai_core` in ra |
| GET | `/api/cameras/me` | Camera AI (`Authorization: Bearer <key>`) | Khoá này thuộc camera nào; dùng khi cài đặt thiết bị |
| GET | `/api/live` | Mọi người | Số người chờ ở từng trạm và số khách trên từng xe (camera trong 60 giây gần nhất) |
| GET | `/api/driver/live` | Tài xế đã đăng nhập | Như trên, kèm yêu cầu hỗ trợ trên tuyến của tài xế |
| GET | `/api/routes`, `/api/routes/:number` | Mọi người | Tuyến, lịch chạy; với `:number` thêm lượt đi/lượt về, trạm theo thứ tự và đường đi |
| POST | `/api/boarding/confirm` | Hành khách khiếm thị (web, app) | Xác nhận lên một chuyến xe, xem mục `/ws` ở trên |
| GET | `/api/admin/waiting` | Quản trị đã đăng nhập | Khách khiếm thị đang chờ ở từng trạm |
| POST | `/api/assistance` | Hành khách | `{ "stopId", "routeNumber" }` → trả `id` và `token` |
| GET / DELETE | `/api/assistance/:id` | Hành khách (`x-assistance-token`) | Xem trạng thái / huỷ yêu cầu |

Đăng nhập, báo kẹt xe/SOS và xác nhận yêu cầu hỗ trợ của tài xế là server action trong `app/tai-xe/actions.ts`.

## Camera AI (`bus_ai_core/`)

```bash
cd bus_ai_core
pip install -r requirements.txt
python main_station_ai.py   # camera ở trạm (STATION_BKHCMC_01 → trạm ĐH Bách Khoa)
python main_onboard_ai.py   # camera trên xe (BUS_01 → xe 51B-12345)
```

Cần file model `best (1).pt` trong cùng thư mục (không có trong repo). Script gửi số liệu lên `http://localhost:3000/api/telemetry` mỗi 2 giây, cấu hình bằng biến môi trường:

- `SMARTBUS_API_URL`: địa chỉ server, ví dụ `http://192.168.0.10:3000/api/telemetry` khi web chạy ở máy khác.
- `SMARTBUS_CAMERA_KEY`: API key của camera. Khi chạy local, bỏ trống sẽ dùng key mẫu `dev-key-<mã camera>`.
