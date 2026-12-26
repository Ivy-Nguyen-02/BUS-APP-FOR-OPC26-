# Giọng đọc tiếng Việt của SmartBus

Server tự tạo giọng đọc (`/api/tts`), nên không phụ thuộc giọng cài trên máy của người dùng.

- `model.onnx`, `tokens.txt`: giọng Piper `vi_VN-vais1000-medium`, bản nén int8 của dự án
  [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models).
  Dữ liệu thu âm: [VAIS-1000](https://ieee-dataport.org/documents/vais-1000-vietnamese-speech-synthesis-corpus),
  giấy phép CC BY 4.0. Giọng được huấn luyện tiếp từ giọng tiếng Anh `lessac` của Piper; dữ liệu của giọng gốc đó
  chỉ cho phép nghiên cứu, nên cần xem lại trước khi dùng cho mục đích thương mại.
- `espeak-ng-data/`: phần tiếng Việt và tiếng Anh của [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0),
  dùng để đổi chữ thành âm.

`made/` không nằm trong git: `pnpm voice:make` (chạy sẵn trong `pnpm build`) chép thư viện giọng đọc vào đó,
tải bản đầy đủ của cùng giọng này (nhanh hơn gấp đôi, nhưng 63 MB nên không để trong git) và đọc trước những câu lúc nào cũng giống nhau, để người dùng không phải chờ.

`sherpa-onnx-node` phải ở bản 1.x: từ bản 2.0 không còn kèm phần đổi chữ thành âm.
