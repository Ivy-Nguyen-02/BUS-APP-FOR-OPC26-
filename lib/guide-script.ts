import type { Trip } from './bus-data'

// Everything the voice guide says, for the web and the Android app.
//
// It talks like someone travelling along, not like a reader of the screen:
// - it calls itself "mình" and the rider "bạn";
// - what matters comes first (which bus, how long, what to do), then at most one next step;
// - a button is named only when it is needed right now, by what it does and where it is;
// - short sentences, everyday words, no "vui lòng", "xin mời", "ứng dụng sẽ".

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** "Trạm Trung chuyển" → "trạm Trung chuyển"; "Chợ Bến Thành" → "trạm Chợ Bến Thành". */
export const atStop = (name: string) => `trạm ${name.replace(/^trạm\s+/i, '')}`

function greeting(hour: number) {
  return hour < 11 ? 'Chào buổi sáng' : hour < 13 ? 'Chào buổi trưa' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối'
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/** Opens every sentence about a bus that is not real: the rider must never act on a made-up one unknowingly. */
const told = (real: boolean, text: string) => (real ? cap(text) : `Theo mô phỏng, ${text}`)
/** After the bus has left, in case the rider is not on it. */
const notOn = (byVoice: boolean) => (byVoice ? 'Chưa lên được thì bạn nói: tôi chưa lên xe.' : 'Chưa lên được thì bấm nút Tôi chưa lên xe.')

export const SAY = {
  // ---------------------------------------------------------------- the web, where the microphone is always on
  /** `hears` is false in a browser that cannot recognise speech. */
  welcomeOpen: (hears: boolean, now = new Date()) =>
    `${greeting(now.getHours())}! Mình là SmartBus, mình sẽ đi cùng bạn. ${hears ? 'Mình đang nghe bạn đây, bạn cứ nói, không cần bấm nút nào. Muốn biết nói được những gì, bạn nói: trợ giúp. Bạn muốn đi đâu?' : 'Trình duyệt này không cho mình nghe bạn nói, nên bạn dùng sáu nút lớn trên màn hình nhé.'}`,
  helpOpen:
    'Mình luôn nghe bạn, bạn cứ nói lúc nào cũng được. Ví dụ: về nhà. Bao lâu nữa có xe. Mình muốn đi chợ Bến Thành. Gọi người thân. Nói lại. Quay lại. Nếu muốn bấm nút, màn hình có sáu nút lớn, xếp ba hàng. Hàng trên: bên trái là lộ trình yêu thích, bên phải là về nhà. Hàng giữa: bên trái là dẫn đường, bên phải là xe sắp đến. Hàng dưới: bên trái là trợ giúp, bên phải là gọi người thân. Mình đang nói mà bạn muốn ngắt lời, thì chạm nút dài ở dưới cùng.',
  whereToOpen: 'Bạn muốn đi đâu? Bạn cứ nói tên nơi đó.',
  sayToBoard: 'Nếu bạn lên xe này, bạn nói: lên xe.',
  stillGuiding: 'Mình đang theo chuyến này cùng bạn. Muốn đi nơi khác, bạn nói: quay lại.',

  // ---------------------------------------------------------------- microphone (Android)
  micUnsupported: 'Điện thoại này chưa nghe được tiếng Việt. Bạn dùng các nút lớn trên màn hình nhé.',
  micDenied: 'Mình chưa được phép dùng micro. Nhờ ai đó bật quyền micro cho SmartBus trong phần Cài đặt giúp bạn nhé.',
  micOffline: 'Đang mất mạng nên mình chưa nghe được. Lát nữa bạn thử lại nhé.',

  // ---------------------------------------------------------------- main screen
  welcome: (now = new Date()) =>
    `${greeting(now.getHours())}! Mình là SmartBus, mình sẽ đi cùng bạn. Muốn đi đâu, bạn bấm nút dài màu đen bên dưới sáu nút lớn, rồi nói tên nơi đó. Cần nghe vị trí từng nút thì bấm nút tím bên trái, hàng thứ ba.`,
  home: 'Về màn hình chính rồi. Bạn muốn đi đâu tiếp?',
  help:
    'Màn hình có sáu nút lớn, xếp ba hàng. Hàng trên: bên trái là lộ trình yêu thích, bên phải là về nhà. Hàng giữa: bên trái là dẫn đường, bên phải là xe sắp đến. Hàng dưới: bên trái là trợ giúp, bên phải là gọi người thân. Dưới sáu nút đó là nút nói, dài hết màn hình. Bấm vào rồi nói như bình thường, ví dụ: về nhà, bao lâu nữa có xe, hoặc cho mình đi chợ Bến Thành.',
  notHeard: 'Mình chưa nghe rõ. Bạn nói lại giúp mình nhé.',
  noMicHere: 'Trình duyệt này không cho mình nghe bạn nói. Bạn dùng các nút lớn trên màn hình nhé.',
  rate: { slow: 'Mình sẽ nói chậm lại như thế này.', normal: 'Mình sẽ nói vừa phải như thế này.', fast: 'Mình sẽ nói nhanh hơn như thế này.' },
  time: (now = new Date()) => `Bây giờ là ${now.getHours()} giờ${now.getMinutes() ? ` ${now.getMinutes()} phút` : ''}.`,
  thanks: 'Không có gì. Cần gì bạn cứ gọi mình nhé.',

  // ---------------------------------------------------------------- finding the way
  whereTo: 'Bạn muốn đi đâu? Nói tên nơi đó sau tiếng kêu nhé.',
  whereToByHand: 'Bạn muốn đi đâu? Ở đây mình không nghe được, nhờ ai đó nhập giúp tên nơi đến nhé.',
  searching: (place: string) => `Để mình tìm đường đến ${place.trim()}.`,
  searchingTrip: 'Để mình tìm chuyến cho bạn.',
  notFound: (place: string, examples: string[]) =>
    `Mình chưa tìm được xe buýt đến ${place.trim()}. Bạn thử nói tên một chỗ gần đó, như trường, chợ, bệnh viện hay bến xe. Ví dụ: ${examples.slice(0, 2).join(', hoặc ')}.`,
  offline: 'Mình chưa kết nối được. Bạn kiểm tra mạng rồi thử lại nhé.',
  trip(trip: Trip) {
    // Only waiting for one bus: the guide says itself when that bus comes.
    if (trip.legs?.[0] && !trip.legs[0].toStopId) return `Mình chờ xe số ${trip.route} cùng bạn. ${trip.steps.filter((step) => step.kind === 'walk').map((step) => step.text).join(' ')}`.trim()
    const last = trip.steps.length - 1
    const steps = trip.steps.map((step, i) => (i === 0 ? cap(step.text) : `${i === last ? 'Cuối cùng' : 'Sau đó'}, ${lowerFirst(step.text)}`))
    return `${trip.name}, mất khoảng ${trip.duration.replace(/^khoảng /, '')}. ${steps.join(' ')}`
  },

  // ---------------------------------------------------------------- favourites
  favorites: (names: string[]) => `Bạn muốn đi đâu? ${names.map((name, i) => `Số ${i + 1}, ${lowerFirst(name)}`).join('. ')}. Bạn chọn số mấy?`,
  favoriteUnknown: (count: number) => `Mình chưa nghe được số nào. Bạn chọn từ 1 đến ${count} nhé.`,
  favoritesByHand: 'Ở đây mình không nghe được. Bạn chạm vào lộ trình trên màn hình nhé.',
  favoriteSaved: (name: string) => `Mình đã lưu ${lowerFirst(name)}. Lần sau bạn tìm trong lộ trình yêu thích nhé.`,
  favoriteRemoved: 'Mình đã bỏ lộ trình này khỏi danh sách yêu thích.',
  favoritesFull: (max: number) => `Bạn đã lưu đủ ${max} lộ trình rồi. Bỏ bớt một cái thì mình lưu thêm được.`,

  // ---------------------------------------------------------------- a relative
  contactMissing: 'Bạn chưa lưu số của người thân. Nhờ ai đó bên cạnh nhập tên và số điện thoại giúp bạn, rồi bấm nút Lưu màu xanh lá nhé.',
  contactIntro: 'Nhập tên và số điện thoại của người thân, rồi bấm nút Lưu màu xanh lá ở cuối màn hình.',
  contactChange: 'Đổi số người thân. Nhờ ai đó bên cạnh nhập số mới giúp bạn nhé.',
  contactWrong: 'Số điện thoại này chưa đúng. Bạn kiểm tra lại giúp mình nhé.',
  contactSaved: (name: string) => `Mình đã lưu số của ${name}. Khi cần, bạn bấm nút đỏ là gọi được ngay.`,
  calling: (name: string) => `Mình đang gọi ${name}.`,
  openingCall: (name: string) => `Mình đang mở cuộc gọi cho ${name}. Bạn bấm nút gọi để gọi nhé.`,
  callingHotline: 'Mình đang gọi tổng đài xe buýt.',
  cannotCall: 'Điện thoại này không gọi được.',

  // ---------------------------------------------------------------- help from the driver
  helpSent: (route: string, stop: string) => `Mình đã nhắn tài xế xe số ${route} hỗ trợ bạn ở ${atStop(stop)}. Khi tài xế trả lời, mình báo ngay.`,
  helpAccepted: (route: string, stop: string) => `Tài xế xe số ${route} đã nhận lời, sẽ giúp bạn lên xe ở ${atStop(stop)}.`,
  helpFailed: (reason: string) => `${reason} Bạn thử lại giúp mình nhé.`,
  helpCancelled: 'Mình đã huỷ yêu cầu hỗ trợ.',
  helpCancelFailed: 'Mình chưa huỷ được. Bạn kiểm tra mạng rồi thử lại nhé.',

  // ---------------------------------------------------------------- buses at the nearest stop
  nearestStop: (stop: string, distance: string) => `Gần bạn nhất là ${atStop(stop)}, cách ${distance}.`,
  arrivalsLoading: 'Bạn chờ mình xem xe nào sắp tới nhé.',
  arrivalsNone: 'Hiện chưa có xe nào sắp tới.',
  locating: 'Mình đang tìm vị trí của bạn.',
  noStopNear: 'Quanh bạn không có trạm xe buýt nào.',
  sampleLocation: 'Mình chưa biết bạn đang ở đâu, nên lấy tạm vị trí mẫu gần Đại học Bách Khoa.',
  arrivals: (real: boolean, buses: { route: string; headsign: string; minutes: number; here: boolean }[], byVoice = false) =>
    `${real ? '' : 'Đây là giờ mô phỏng, chưa phải xe thật. '}${buses
      .map((b) => `Xe số ${b.route} đi ${b.headsign}, ${b.here ? 'đang ở trạm' : `còn ${b.minutes} phút`}`)
      .join('. ')}. ${byVoice ? 'Muốn đi xe nào, bạn nói số xe đó' : 'Muốn đi xe nào, bạn chạm vào xe đó'}, gần tới mình báo.`,

  // ---------------------------------------------------------------- waiting for the bus
  busFirst: (route: string, real: boolean, headsign: string, stop: string, minutes: number) =>
    `${told(real, `xe số ${route} đi ${headsign} còn khoảng ${minutes} phút nữa tới ${atStop(stop)}`)}. Bạn cứ chờ, gần tới mình báo.`,
  busMinutes: (route: string, real: boolean, minutes: number) => `${told(real, `còn ${minutes} phút nữa xe số ${route} tới`)}.`,
  busNear: (route: string, real: boolean) => `${told(real, `xe số ${route} sắp vào trạm`)}, bạn chuẩn bị nhé.`,
  busHere: (route: string, real: boolean, stop: string) =>
    real ? `Xe số ${route} chắc đã tới ${atStop(stop)}. Bạn hỏi tài xế cho chắc rồi hãy lên nhé.` : `Theo mô phỏng, xe số ${route} tới ${atStop(stop)} rồi.`,
  busNone: (route: string, stop: string) => `Hiện chưa có xe số ${route} nào đang tới ${atStop(stop)}. Có xe là mình báo ngay.`,
  busLost: (route: string) => `Mình vừa mất tín hiệu của xe số ${route}.`,
  busGone: (route: string, real: boolean) => (real ? `Xe số ${route} có lẽ đã qua trạm rồi.` : `Theo mô phỏng, xe số ${route} đi rồi.`),
  busStatus: (route: string, real: boolean, headsign: string, minutes: number) => `${told(real, `xe số ${route} đi ${headsign}, còn khoảng ${minutes} phút nữa tới`)}.`,
  busNoOther: (route: string) => `Hiện chưa có xe số ${route} nào khác đang tới.`,
  nowReal: 'Mình có giờ của xe thật rồi.',
  nowSimulated: (route: string, minutes: number) => `Mình tạm chuyển sang giờ mô phỏng. Xe số ${route} còn khoảng ${minutes} phút nữa.`,
  willAskAgain: 'Gần tới mình hỏi lại bạn.',
  busNext: (minutes: number) => `Chuyến sau còn khoảng ${minutes} phút nữa.`,

  // ---------------------------------------------------------------- boarding
  pressToBoard: 'Nếu bạn lên xe này, bấm nút vàng để mình đi cùng nhé.',
  askBoard: (route: string, real: boolean, here: boolean) => `${told(real, `xe số ${route} ${here ? 'tới rồi' : 'sắp tới'}`)}. Bạn có lên xe này không?`,
  answerByVoice: 'Bạn trả lời có hoặc không sau tiếng kêu nhé.',
  answerAgain: 'Mình chưa nghe rõ. Bạn nói lại, có hay không?',
  answerByHand: 'Lên thì chạm nửa trên màn hình, không lên thì chạm nửa dưới.',
  boardYes: (route: string) => `Được rồi, bạn sẽ lên xe số ${route}.`,
  boardNo: 'Vậy mình chờ chuyến sau nhé.',
  passOpen: 'Mã QR mở sẵn rồi. Bạn đưa màn hình điện thoại vào máy quét trên xe nhé.',
  passClosed: 'Mình đã đóng mã QR.',
  driverTold: (route: string, stop: string) => `Mình đã báo tài xế xe số ${route} là bạn chờ ở ${atStop(stop)}.`,
  driverNotTold: 'Mình chưa báo được cho tài xế, nhưng vẫn theo chuyến này cùng bạn.',
  driverUntold: 'Mình đã huỷ, tài xế không chờ bạn nữa.',
  driverUntoldFailed: 'Mình đã huỷ trên điện thoại, nhưng chưa báo được cho tài xế.',
  micFailed: 'Mình chưa dùng được micro.',
  notHeardTwice: 'Mình vẫn chưa nghe rõ.',
  backToWaiting: (route: string, stop: string) => `Không sao, mình chờ xe số ${route} ở ${atStop(stop)} tiếp nhé.`,

  // ---------------------------------------------------------------- on the bus
  /** Counting stops is only possible on a simulated bus. */
  rideStart: (route: string, stop: string, byVoice = false) => `Theo mô phỏng, xe số ${route} chạy rồi. Mình đếm trạm giúp bạn, gần tới ${atStop(stop)} mình nhắc. ${notOn(byVoice)}`,
  rideStops: (stops: number, minutes: number) => `Theo mô phỏng, còn ${stops} trạm nữa, khoảng ${minutes} phút.`,
  rideCloser: (next: string, stops: number) => `Theo mô phỏng, trạm tới là ${next}. Còn ${stops} trạm nữa là bạn xuống.`,
  rideNextIsYours: (stop: string) => `Theo mô phỏng, trạm tới là ${stop}, bạn xuống ở đó. Bạn chuẩn bị nhé, cần giúp thì nói tài xế.`,
  rideArrived: (stop: string) => `Theo mô phỏng, tới ${atStop(stop)} rồi, bạn xuống ở đây.`,
  rideRealStart: (route: string, stop: string, byVoice = false) => `Xe số ${route} có lẽ đã rời trạm. Lên xe rồi thì bạn nhờ tài xế báo khi tới ${atStop(stop)} nhé. ${notOn(byVoice)}`,
  leftReal: (route: string, byVoice = false) => `Xe số ${route} có lẽ đã rời trạm. ${notOn(byVoice)}`,
  gotOff: 'Vậy là bạn xuống xe rồi.',
  rideRealMinutes: (stop: string, minutes: number) => `Còn khoảng ${minutes} phút nữa tới ${atStop(stop)}.`,
  rideRealNear: (stop: string) => `Sắp tới ${atStop(stop)}, bạn xuống ở đó. Bạn chuẩn bị và nói tài xế nhé.`,
  rideRealHere: (stop: string) => `Xe chắc đã tới ${atStop(stop)}, bạn xuống ở đây. Bạn hỏi tài xế trước khi xuống nhé.`,
  rideRealPassed: (stop: string) => `Có lẽ xe đã tới ${atStop(stop)}, chỗ bạn xuống. Bạn hỏi tài xế ngay nhé.`,
  rideRealUnknown: (stop: string) => `Mình chưa có vị trí thật của xe này nên không đếm trạm được. Bạn nhờ tài xế báo khi tới ${atStop(stop)} nhé.`,
  changeBus: (stop: string, route: string) => `Tiếp theo, bạn qua ${atStop(stop)} để đón xe số ${route}.`,
  goodbye: 'Bạn đi đường cẩn thận nhé.',
}
