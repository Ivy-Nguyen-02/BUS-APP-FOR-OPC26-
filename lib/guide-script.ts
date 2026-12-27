import type { Trip } from './bus-data'
import { minutesLabel } from './plan-format'
import type { Turn } from './walk'

// Everything the voice guide says, for the web and the Android app.
//
// It talks like someone travelling along, not like a reader of the screen:
// - it calls itself "mình" and the rider "bạn";
// - what matters comes first (which bus, how long, what to do), then at most one next step;
// - a button is named only when it is needed right now, by what it does and where it is;
// - short sentences, everyday words, no "vui lòng", "xin mời", "ứng dụng sẽ";
// - buttons go by their place or name, never by colour, except in what a sighted helper is asked to do;
// - that a bus is simulated is said when it is first named and whenever the rider has to act on it, not in every sentence.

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

const TURN: Record<Turn, string> = { left: 'rẽ trái', right: 'rẽ phải', 'slight-left': 'đi chếch sang trái', 'slight-right': 'đi chếch sang phải', back: 'quay đầu lại' }
/** Steps of 10 metres, the way people say them, and no finer than GPS can tell. */
const walkMeters = (meters: number) => (meters >= 950 ? `${(meters / 1000).toFixed(1).replace('.', ',').replace(',0', '')} ki-lô-mét` : `${Math.max(10, Math.round(meters / 10) * 10)} mét`)
/** "Đường Lý Thường Kiệt" → "đường Lý Thường Kiệt" */
export const streetName = (name: string) => name.replace(/^(Đường|Hẻm|Ngõ|Quốc lộ|Hương lộ|Tỉnh lộ|Đại lộ|Cầu)(?= )/, (word) => word.toLowerCase())

const HELP_OPEN =
  'Bạn cứ nói bất cứ lúc nào, mình luôn nghe. Ví dụ: về nhà. Bao lâu nữa có xe. Mình muốn đi chợ Bến Thành. Gọi người thân. Nói lại. Quay lại.'
/** Read from left to right, row by row. */
const BUTTONS =
  'Màn hình có sáu nút lớn, mỗi hàng hai nút, mình đọc từ trái sang phải. Hàng trên: yêu thích, về nhà. Hàng giữa: dẫn đường, xe sắp đến. Hàng dưới: trợ giúp, gọi người thân.'

export const SAY = {
  // ---------------------------------------------------------------- the web, where the microphone is always on
  /** `hears` is false in a browser that cannot recognise speech. */
  welcomeOpen: (hears: boolean, now = new Date()) =>
    `${greeting(now.getHours())}! Mình là SmartBus. ${hears ? 'Mình đang nghe, bạn cứ nói, không cần bấm nút. Cần hướng dẫn thì nói: trợ giúp. Bạn muốn đi đâu?' : 'Trình duyệt này không cho mình nghe bạn nói, nên bạn dùng sáu nút lớn trên màn hình nhé. Cần hướng dẫn thì bấm nút ở hàng thứ ba, bên trái.'}`,
  helpOpen: `${HELP_OPEN} Muốn mình ngừng đọc, bạn cứ nói chen vào, hoặc chạm nút dài ở dưới cùng. ${BUTTONS}`,
  /** Where the app is deaf while it speaks. */
  helpOpenTouch: `${HELP_OPEN} Muốn mình ngừng đọc, bạn chạm nút dài ở dưới cùng. ${BUTTONS}`,
  whereToOpen: 'Mình nghe đây. Bạn muốn đi đâu?',
  sayToBoard: 'Lên xe này thì bạn nói: lên xe.',
  stillGuiding: 'Mình đang dẫn bạn đi chuyến này. Muốn đi nơi khác, bạn nói: quay lại.',

  // ---------------------------------------------------------------- microphone (Android)
  micUnsupported: 'Điện thoại này chưa nghe được tiếng Việt. Bạn dùng các nút lớn trên màn hình nhé.',
  micDenied: 'Mình chưa được phép dùng micro. Nhờ ai đó bật quyền micro cho SmartBus trong phần Cài đặt giúp bạn nhé.',
  /** The recogniser only takes one sentence at a time. */
  micByButton: 'Điện thoại này không để mình nghe suốt được. Muốn nói, bạn bấm nút dài ở gần cuối màn hình, rồi nói nhé.',
  locationOff: 'Điện thoại đang tắt định vị nên mình chưa biết bạn ở đâu. Nhờ người bên cạnh bấm đồng ý trên màn hình để bật giúp bạn nhé.',
  permissions: 'Điện thoại sắp hỏi cho SmartBus dùng vị trí và micro. Nhờ người bên cạnh bấm cho phép giúp bạn nhé.',
  permissionMic: 'Điện thoại sắp hỏi cho SmartBus dùng micro. Nhờ người bên cạnh bấm cho phép giúp bạn nhé.',
  micAllowed: 'Mình nghe được bạn rồi, bạn cứ nói nhé.',
  micOffline: 'Đang mất mạng nên mình chưa nghe được. Lát nữa bạn thử lại nhé.',

  // ---------------------------------------------------------------- main screen
  welcome: (now = new Date()) =>
    `${greeting(now.getHours())}! Mình là SmartBus. Muốn đi đâu, bạn bấm nút dài ngay dưới sáu nút lớn, rồi nói tên nơi đó. Cần hướng dẫn thì bấm nút ở hàng thứ ba, bên trái.`,
  /** `why`: micDenied or micUnsupported. */
  welcomeNoMic: (why: string, now = new Date()) => `${greeting(now.getHours())}! Mình là SmartBus. ${why}`,
  modeOff: 'Mình tắt chế độ đọc rồi. Muốn bật lại, bạn bấm công tắc ở góc trên bên phải màn hình.',
  home: 'Về màn hình chính rồi. Bạn muốn đi đâu tiếp?',
  help: `${BUTTONS} Ngay dưới đó là nút nói, dài hết màn hình. Bạn bấm vào rồi nói, ví dụ: về nhà, bao lâu nữa có xe, hoặc mình muốn đi chợ Bến Thành.`,
  /** Where nothing the rider says can be heard, so the talk button is left out. */
  helpByHand: BUTTONS,
  notHeard: 'Mình chưa nghe rõ, bạn nói lại nhé.',
  noMicHere: 'Trình duyệt này không cho mình nghe bạn nói. Bạn dùng các nút lớn trên màn hình nhé.',
  rate: { slow: 'Mình sẽ nói chậm lại như thế này.', normal: 'Mình sẽ nói vừa phải như thế này.', fast: 'Mình sẽ nói nhanh hơn như thế này.' },
  time: (now = new Date()) => `Bây giờ là ${now.getHours()} giờ${now.getMinutes() ? ` ${now.getMinutes()} phút` : ''}.`,
  thanks: 'Không có gì. Cần gì bạn cứ gọi mình nhé.',

  // ---------------------------------------------------------------- finding the way
  whereTo: 'Bạn muốn đi đâu? Bạn nói sau tiếng bíp nhé.',
  whereToByHand: 'Bạn muốn đi đâu? Ở đây mình không nghe được, nhờ ai đó nhập giúp tên nơi đến hoặc địa chỉ nhé.',
  gotIt: 'Được rồi.',
  /** Begins with words that are always the same, so they are heard at once while the rest is being made. */
  searching: (place: string) => `Được rồi. Để mình tìm đường đến ${place.trim()}.`,
  homeAsk: 'Mình chưa biết nhà bạn ở đâu. Bạn nói số nhà với tên đường, hoặc một nơi gần nhà như chợ hay trường học.',
  afterTone: 'Bạn nói sau tiếng bíp nhé.',
  homeAskByHand: 'Mình chưa biết nhà bạn ở đâu. Nhờ ai đó nhập giúp địa chỉ nhà nhé.',
  homeSaved: (place: string) => `Mình nhớ rồi, nhà bạn gần ${place.trim()}. Muốn đổi, bạn nói: đổi nhà.`,
  searchingTrip: 'Để mình tìm chuyến cho bạn.',
  notFound: (place: string) => `Mình chưa tìm được xe buýt đến ${place.trim()}. Bạn thử nói số nhà với tên đường, hoặc một nơi gần đó như chợ, chùa hay bệnh viện nhé.`,
  offlineRetrying: 'Mình chưa lấy được giờ xe, có thể do mạng yếu. Mình đang thử lại.',
  offline: 'Mình chưa kết nối được, có thể do mạng yếu. Lát nữa bạn thử lại nhé.',
  /** Only how to get to the bus. The rest is said when it is needed, and is written on the screen. */
  trip(trip: Trip) {
    // Not how far: planned distances are as the crow flies, and the way on foot can be several times that.
    const stop = trip.legs?.[0]?.fromStopName
    const note = trip.note ? `${trip.note} ` : ''
    return note + (stop ? `Bạn đi đến ${atStop(stop)} để đón xe số ${trip.route}.` : `Bạn đón xe số ${trip.route}.`)
  },

  // ---------------------------------------------------------------- walking to the stop
  /** Which way to turn before setting off, from how far the way is to the right of where the rider faces. */
  walkFace: (right: number) => (Math.abs(right) < 45 ? '' : Math.abs(right) > 135 ? 'Bạn quay ra sau.' : right > 0 ? 'Bạn quay sang phải.' : 'Bạn quay sang trái.'),
  /** The rider is in a yard or a building, where the way to the street is not on the map. */
  walkOut: (meters: number, street: string | null, right: number | null) => {
    const side = right === null ? '' : Math.abs(right) < 45 ? ', phía trước bạn' : Math.abs(right) > 135 ? ', phía sau bạn' : right > 0 ? ', bên phải bạn' : ', bên trái bạn'
    return `${street ? cap(streetName(street)) : 'Đường gần nhất'} cách khoảng ${walkMeters(meters)}${side}. Bạn nhờ người chỉ lối ra đường nhé, ra tới nơi mình chỉ tiếp.`
  },
  walkTotal: (meters: number) => `Bạn đi bộ khoảng ${walkMeters(meters)}.`,
  walkAhead: (meters: number, street: string | null, turn: Turn, then: Turn | null) =>
    `Đi thẳng ${walkMeters(meters)}${street ? ` theo ${streetName(street)}` : ''}, rồi ${TURN[turn]}${then ? `, xong ${TURN[then]} ngay` : ''}.`,
  walkLast: (meters: number, street: string | null, stop: string) => `Đi thẳng ${walkMeters(meters)}${street ? ` theo ${streetName(street)}` : ''} là tới ${atStop(stop)}.`,
  walkSoon: (meters: number, turn: Turn) => `Còn ${walkMeters(meters)} nữa thì ${TURN[turn]}.`,
  walkTurn: (turn: Turn, street: string | null) => `${cap(TURN[turn])}${street ? ` vào ${streetName(street)}` : ''}`,
  walkBackwards: 'Bạn đang đi ngược hướng, quay đầu lại nhé.',
  walkOffRoute: 'Bạn đi lệch đường rồi, mình chỉ lại nhé.',
  /** When it is not known which way the rider faces. */
  walkUnsure: 'Nếu bạn đi ngược hướng, mình sẽ báo.',
  walkCare: 'Qua đường thì bạn nhờ người giúp nhé.',
  walkNoGps: 'Mình chưa biết bạn đang ở đâu nên chưa chỉ đường được. Bạn bật định vị và cho phép dùng vị trí nhé.',
  walkFar: (stop: string) => `${cap(atStop(stop))} còn xa quá, chưa đi bộ tới được. Khi nào bạn tới gần, mình chỉ đường tiếp.`,
  walkThere: (stop: string) => `Bạn tới ${atStop(stop)} rồi. Có thể lệch vài mét, bạn hỏi người bên cạnh cho chắc nhé.`,
  walkWeakGps: 'Định vị đang yếu nên mình chưa chỉ đường được. Khi nào rõ hơn mình chỉ tiếp.',
  walkNone: 'Mình chưa lấy được đường đi bộ. Bạn nhờ người chỉ giúp tới trạm nhé.',

  // ---------------------------------------------------------------- favourites
  favorites: (names: string[]) => `${names.map((name, i) => `Số ${i + 1}, ${lowerFirst(name)}`).join('. ')}. Bạn chọn số mấy?`,
  favoriteUnknown: (count: number) => `Bạn chọn từ số 1 đến số ${count} nhé.`,
  favoritesByHand: 'Ở đây mình không nghe được. Bạn chạm vào lộ trình trên màn hình nhé.',
  favoriteSaved: (name: string) => `Mình lưu rồi. Lần sau bạn mở lộ trình yêu thích, rồi chọn ${lowerFirst(name)}.`,
  favoriteRemoved: 'Mình đã bỏ lộ trình này khỏi danh sách yêu thích.',
  favoritesFull: (max: number) => `Bạn đã lưu đủ ${max} lộ trình rồi. Bỏ bớt một cái thì mình lưu thêm được.`,

  // ---------------------------------------------------------------- a relative
  contactMissing: 'Bạn chưa lưu số của người thân. Nhờ ai đó bên cạnh nhập tên và số điện thoại giúp bạn, rồi bấm nút Lưu màu xanh lá nhé.',
  contactMissingNow: 'Bạn chưa lưu số của người thân. Xong chuyến này, bạn nhờ ai đó lưu giúp nhé.',
  contactIntro: 'Nhờ ai đó bên cạnh nhập tên và số điện thoại người thân của bạn, rồi bấm nút Lưu màu xanh lá ở cuối màn hình nhé.',
  contactChange: 'Đổi số người thân. Nhờ ai đó bên cạnh nhập số mới giúp bạn nhé.',
  contactWrong: 'Số điện thoại này chưa đúng. Nhờ người nhập xem lại giúp bạn nhé.',
  contactSaved: (name: string) => `Mình đã lưu số của ${name}. Khi cần, bạn nói: gọi người thân, hoặc bấm nút ở hàng thứ ba, bên phải.`,
  calling: (name: string) => `Mình đang gọi ${name}.`,
  openingCall: (name: string) => `Mình đang mở cuộc gọi cho ${name}. Bạn bấm nút gọi để gọi nhé.`,
  callingHotline: 'Mình đang gọi tổng đài xe buýt.',
  cannotCall: 'Điện thoại này không gọi được.',

  // ---------------------------------------------------------------- help from the driver
  helpSent: (route: string) => `Mình đã nhắn tài xế xe số ${route} giúp bạn lên xe.`,
  helpNotSent: 'Mình chưa nhắn được tài xế, lát nữa mình thử lại. Bạn nhờ thêm người ở trạm giúp nhé.',
  helpAccepted: (route: string, stop: string) => `Tài xế xe số ${route} nhận lời rồi, sẽ giúp bạn lên xe ở ${atStop(stop)}.`,
  helpCancelled: 'Được rồi, mình không nhờ tài xế giúp nữa.',
  helpCancelFailed: 'Mình chưa huỷ được, có thể do mạng yếu. Lát nữa bạn thử lại nhé.',

  // ---------------------------------------------------------------- buses at the nearest stop
  // `byVoice` is 'button' on a phone where the rider presses the button at the bottom of the screen before speaking.
  nearestStop: (stop: string, distance: string) => `Gần bạn nhất là ${atStop(stop)}, cách ${distance}.`,
  chooseStop: (stops: { name: string; distance: string }[], byVoice: boolean | 'button') =>
    `Quanh bạn có ${stops.length} trạm. ${stops.map((s, i) => `Số ${i + 1}, ${s.name}, cách ${s.distance}`).join('. ')}. ${byVoice === 'button' ? 'Bạn chạm vào trạm muốn chọn, hoặc bấm nút dài cuối màn hình rồi nói số.' : byVoice ? 'Bạn chọn số mấy?' : 'Bạn chạm vào trạm muốn chọn nhé.'}`,
  stopUnknown: (count: number) => `Bạn chọn từ số 1 đến số ${count} nhé.`,
  /** One route number calls in both directions. */
  whichWay: (route: string, headsigns: string[]) => `Xe số ${route} có ${headsigns.length} hướng. ${headsigns.map((h, i) => `Số ${i + 1}, đi ${h}`).join('. ')}. Bạn chọn số mấy?`,
  stopChosen: (stop: string, distance: string) => `${cap(atStop(stop))}, cách ${distance}.`,
  arrivalsLoading: 'Bạn chờ mình xem xe nào sắp tới nhé.',
  busNotHere: (route: string) => `Mình chưa thấy xe số ${route} nào sắp tới trạm này.`,
  arrivalsNone: 'Hiện chưa có xe nào sắp tới. Lát nữa bạn hỏi lại mình nhé.',
  locating: 'Mình đang tìm vị trí của bạn.',
  noStopNear: 'Quanh bạn không có trạm xe buýt nào.',
  /** `known`: the position is known, but no stop is near it. */
  sampleLocation: (known: boolean) => `${known ? 'Quanh bạn không có trạm xe buýt nào' : 'Mình chưa biết bạn đang ở đâu'}, nên mình tạm lấy vị trí mẫu gần Đại học Bách Khoa.`,
  /** Before a trip, where it also means that nobody is shown the way on foot. */
  sampleTrip: (known: boolean) => `${known ? 'Quanh bạn không có trạm xe buýt nào' : 'Mình chưa biết bạn đang ở đâu nên chưa chỉ đường đi bộ được'}. Mình tính tạm từ Đại học Bách Khoa.`,
  arrivals: (real: boolean, buses: { route: string; headsign: string; minutes: number; here: boolean }[], byVoice: boolean | 'button' = false) =>
    `${real ? '' : 'Đây là giờ mô phỏng, chưa phải xe thật. '}${buses
      .map((b) => `Xe số ${b.route} đi ${b.headsign}, ${b.here ? 'đang ở trạm' : `còn ${minutesLabel(b.minutes)}`}`)
      .join('. ')}. ${byVoice === 'button' ? 'Muốn đi xe nào, bạn chạm vào xe đó, hoặc bấm nút dài cuối màn hình rồi nói số xe' : byVoice ? 'Muốn đi xe nào, bạn nói số xe đó' : 'Muốn đi xe nào, bạn chạm vào xe đó'}.`,

  // ---------------------------------------------------------------- waiting for the bus
  busFirst: (route: string, real: boolean, headsign: string, minutes: number) => `${told(real, `xe số ${route} đi ${headsign} còn khoảng ${minutesLabel(minutes)} nữa tới`)}.`,
  busMinutes: (route: string, minutes: number) => `Còn ${minutesLabel(minutes)} nữa xe số ${route} tới.`,
  busNear: (route: string) => `Xe số ${route} sắp vào trạm, bạn chuẩn bị nhé.`,
  busHere: (route: string, real: boolean, stop: string) =>
    real ? `Xe số ${route} chắc đã tới ${atStop(stop)}. Bạn hỏi tài xế cho chắc rồi hãy lên nhé.` : `Theo mô phỏng, xe số ${route} tới ${atStop(stop)} rồi.`,
  busNone: (route: string, stop: string) => `Hiện chưa có xe số ${route} nào đang tới ${atStop(stop)}. Có xe là mình báo ngay.`,
  busLost: (route: string) => `Mình vừa mất tín hiệu của xe số ${route}.`,
  busGone: (route: string, real: boolean) => (real ? `Xe số ${route} có lẽ đã qua trạm rồi.` : `Theo mô phỏng, xe số ${route} đi rồi.`),
  busStatus: (route: string, real: boolean, headsign: string, minutes: number) => `${told(real, `xe số ${route} đi ${headsign}, còn khoảng ${minutesLabel(minutes)} nữa tới`)}.`,
  busNoOther: (route: string) => `Hiện chưa có xe số ${route} nào khác đang tới.`,
  nowReal: 'Mình có giờ của xe thật rồi.',
  nowSimulated: (route: string, minutes: number) => `Mình tạm chuyển sang giờ mô phỏng. Xe số ${route} còn khoảng ${minutesLabel(minutes)} nữa.`,
  willAskAgain: 'Gần tới mình hỏi lại bạn.',
  busNext: (minutes: number) => `Chuyến sau còn khoảng ${minutesLabel(minutes)} nữa.`,

  // ---------------------------------------------------------------- boarding
  /** The screen is off (Android), so neither the buttons nor the microphone can take the answer. */
  openToBoard: 'Lên xe này thì bạn mở màn hình lên để báo mình nhé.',
  pressToBoard: 'Lên xe này thì bạn bấm nút Tôi sẽ lên xe này.',
  askBoard: (route: string, real: boolean, here: boolean) => `${told(real, `xe số ${route} ${here ? 'tới rồi' : 'sắp tới'}`)}. Bạn có lên xe này không?`,
  answerByVoice: 'Sau tiếng bíp, bạn nói có hoặc không.',
  answerAgain: 'Mình chưa nghe rõ. Bạn có lên xe không?',
  answerByHand: 'Lên thì chạm nửa trên màn hình, không lên thì chạm nửa dưới.',
  boardYes: (route: string) => `Được rồi, bạn lên xe số ${route} nhé.`,
  boardNo: 'Vậy mình chờ chuyến sau nhé.',
  passOpen: 'Mã lên xe mở sẵn rồi. Lên xe, bạn đưa màn hình điện thoại vào máy quét nhé.',
  passSample: 'Mình mở mã lên xe mẫu cho bạn xem thử. Muốn có mã thật thì bạn đăng nhập rồi liên kết căn cước nhé.',
  passClosed: 'Mình đóng mã lên xe rồi.',
  driverTold: (route: string, stop: string) => `Mình đã báo tài xế xe số ${route} là bạn chờ ở ${atStop(stop)}.`,
  driverNotTold: 'Mình chưa báo được tài xế là bạn sẽ lên xe này. Bạn nhờ người ở trạm vẫy xe giúp nhé.',
  driverUntold: 'Mình đã huỷ, tài xế không chờ bạn nữa.',
  driverUntoldFailed: 'Mình đã huỷ trên điện thoại, nhưng chưa báo được cho tài xế.',
  micFailed: 'Mình chưa dùng được micro.',
  notHeardTwice: 'Mình vẫn chưa nghe rõ.',
  backToWaiting: (route: string, stop: string) => `Không sao, mình chờ xe số ${route} ở ${atStop(stop)} tiếp nhé.`,

  // ---------------------------------------------------------------- on the bus
  /** Simulated, without a stop to get off at. */
  boardedSimulated: (route: string) => `Theo mô phỏng, bạn lên xe số ${route} rồi.`,
  /** A real bus has gone: whether the rider is on it shows in how they move. */
  leftChecking: (route: string) => `Xe số ${route} có lẽ đã rời trạm. Mình xem vị trí để biết bạn lên xe chưa nhé.`,
  stillAtStop: (route: string) => `Bạn vẫn đang ở trạm, chắc là chưa lên được xe số ${route}.`,
  movingWithBus: (route: string, stop: string | undefined, byVoice = false) => `Bạn đang đi rồi, chắc là đã lên xe số ${route}.${stop ? ` Bạn nhờ tài xế báo khi tới ${atStop(stop)} nhé.` : ''} ${notOn(byVoice)}`,
  /** Counting stops is only possible on a simulated bus. */
  rideStart: (route: string, stop: string, byVoice = false) => `Theo mô phỏng, bạn lên xe số ${route} rồi và xe đang chạy. Mình đếm trạm giúp bạn, gần tới ${atStop(stop)} mình nhắc. ${notOn(byVoice)}`,
  rideStops: (stops: number, minutes: number) => `Còn ${stops} trạm nữa bạn xuống, khoảng ${minutesLabel(minutes)}.`,
  rideCloser: (next: string, stops: number) => `Trạm tới là ${next}. Còn ${stops} trạm nữa bạn xuống.`,
  rideNextIsYours: (stop: string) => `Theo mô phỏng, trạm tới là ${stop}, bạn xuống ở đó. Bạn chuẩn bị nhé, cần giúp thì nói tài xế.`,
  rideArrived: (stop: string) => `Theo mô phỏng, tới ${atStop(stop)} rồi, bạn xuống ở đây.`,
  rideRealStart: (route: string, stop: string, byVoice = false) => `Xe số ${route} có lẽ đã rời trạm. Lên xe rồi thì bạn nhờ tài xế báo khi tới ${atStop(stop)} nhé. ${notOn(byVoice)}`,
  leftReal: (route: string, byVoice = false) => `Xe số ${route} có lẽ đã rời trạm. ${notOn(byVoice)}`,
  gotOff: 'Vậy là bạn xuống xe rồi.',
  rideRealMinutes: (stop: string, minutes: number) => `Còn khoảng ${minutesLabel(minutes)} nữa tới ${atStop(stop)}.`,
  rideRealNear: (stop: string) => `Sắp tới ${atStop(stop)}, bạn xuống ở đó. Bạn chuẩn bị và nói tài xế nhé.`,
  rideRealHere: (stop: string) => `Xe chắc đã tới ${atStop(stop)}, bạn xuống ở đây. Bạn hỏi tài xế trước khi xuống nhé.`,
  rideRealPassed: (stop: string) => `Có lẽ xe đã tới ${atStop(stop)}, chỗ bạn xuống. Bạn hỏi tài xế ngay nhé.`,
  rideRealUnknown: (stop: string) => `Mình chưa có vị trí thật của xe này nên không đếm trạm được. Bạn nhờ tài xế báo khi tới ${atStop(stop)} nhé.`,
  changeBus: (stop: string, route: string) => `Tiếp theo, bạn qua ${atStop(stop)} để đón xe số ${route}.`,
  goodbye: 'Bạn đi đường cẩn thận nhé.',
}
