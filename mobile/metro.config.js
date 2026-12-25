const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

// Logic dùng chung với web nằm ở ../lib (alias @/lib). Chỉ nhập file không dùng API của trình duyệt hay của
// server: bus-data, boarding-dialogue, live-arrivals, plan-format, speech-text, voice-command và các file kiểu dữ liệu.
config.watchFolders = [path.resolve(__dirname, '../lib')]
// File trong ../lib cũng lấy thư viện từ mobile/node_modules, không lấy bản của web.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')]

module.exports = config
