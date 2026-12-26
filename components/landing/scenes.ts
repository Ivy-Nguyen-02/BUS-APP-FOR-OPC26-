import { SAY } from '@/lib/guide-script'

const STOP = 'Đại học Bách Khoa'
const ROUTE = '08'

/** One ride in accessibility mode. The pictures are screenshots of the app; `say` is what its voice says there. */
export const SCENES = [
  {
    id: 'man-hinh-chinh',
    title: 'Nói nơi muốn đến',
    text: 'Sáu nút lớn luôn nằm đúng chỗ cũ, và micro luôn bật: cứ nói, không cần bấm.',
    alt: 'Màn hình chính của chế độ khiếm thị: sáu nút lớn nhiều màu gồm Yêu thích, Về nhà, Dẫn đường, Xe sắp đến, Trợ giúp, Gọi người thân, và dòng báo micro đang nghe.',
    say: () => SAY.welcomeOpen(true),
  },
  {
    id: 'xe-sap-den',
    title: 'Nghe xe nào sắp tới',
    text: 'App đọc số xe, hướng đi và số phút còn lại ở trạm gần nhất.',
    alt: 'Danh sách xe sắp đến trạm Đại học Bách Khoa: xe 08 còn 3 phút, xe 59 còn 6 phút, xe 94 còn 9 phút, xe 63-1 còn 23 phút.',
    say: () =>
      `${SAY.nearestStop(STOP, '90 m')} ${SAY.arrivals(true, [
        { route: ROUTE, headsign: 'Đại học Quốc gia', minutes: 3, here: false },
        { route: '59', headsign: 'Bến xe Ngã tư Ga', minutes: 6, here: false },
      ], true)}`,
  },
  {
    id: 'xac-nhan-len-xe',
    title: 'Trả lời có hoặc không',
    text: 'Xe sắp vào trạm thì app hỏi. Trả lời bằng lời, hoặc chạm nửa trên hay nửa dưới màn hình.',
    alt: 'Màn hình chia đôi: nửa trên màu vàng là Xác nhận lên xe số 08, nửa dưới màu đen là Hủy, bỏ qua.',
    say: () => `${SAY.askBoard(ROUTE, true, false)} ${SAY.answerByHand}`,
  },
  {
    id: 'da-bao-tai-xe',
    title: 'Tài xế biết để đón',
    text: 'Tài xế nhận được tin ngay trên xe. Cần người giúp lên xe thì nhờ thêm bằng một nút.',
    alt: 'Màn hình chờ xe 08: xe còn 2 phút nữa, đã báo tài xế, và nút Nhờ tài xế hỗ trợ lên xe.',
    say: () => `${SAY.boardYes(ROUTE)} ${SAY.driverTold(ROUTE, STOP)}`,
  },
]
