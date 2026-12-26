import { useRef, useState } from 'react'
import { ActivityIndicator, Linking, Modal, Pressable, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { WebView, type WebViewProps } from 'react-native-webview'
import { ArrowLeft } from 'lucide-react-native'
import { getServerUrl } from '~/lib/api'
import { C } from '~/lib/theme'
import { Notice, T } from './ui'

/** Pages that belong to the rider's account; anywhere else on the site is what the app itself shows. */
const ACCOUNT_PATHS = /^\/(?:dang-nhap|hanh-khach\/(?:tai-khoan|dang-ky|dang-nhap|quen-mat-khau|ma-qr))(?:\/|$)/

/**
 * Signing in, registering and linking the CCCD, with the website's own pages. On Android its cookies are the ones
 * fetch() sends, so the app is signed in as well.
 */
export function AccountScreen({ onClose }: { onClose: () => void }) {
  const server = getServerUrl()
  const web = useRef<WebView<object>>(null)
  const canGoBack = useRef(false)
  const [failed, setFailed] = useState(false)
  if (!server) return null

  const pathOf = (url: string) => (url === server || url.startsWith(`${server}/`) ? url.slice(server.length).replace(/[?#].*$/, '') || '/' : null)
  // Other sites open in the browser, where their address can be seen.
  const mayLoad: WebViewProps['onShouldStartLoadWithRequest'] = ({ url, isTopFrame }) => {
    if (isTopFrame === false || pathOf(url) !== null) return true
    void Linking.openURL(url).catch(() => {})
    return false
  }
  const moved: WebViewProps['onNavigationStateChange'] = ({ url, canGoBack: can }) => {
    canGoBack.current = can
    const path = pathOf(url)
    if (path !== null && !ACCOUNT_PATHS.test(path)) onClose()
  }
  const back = () => (canGoBack.current && !failed ? web.current?.goBack() : onClose())

  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.white }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng trang tài khoản" onPress={onClose} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: C.border }}>
            <ArrowLeft size={20} color={C.foreground} />
            <T weight={600}>Về ứng dụng</T>
          </Pressable>
          {failed ? (
            <View style={{ padding: 16 }}>
              <Notice action="Thử lại" onAction={() => setFailed(false)}>
                Chưa mở được trang tài khoản. Hãy kiểm tra mạng.
              </Notice>
            </View>
          ) : (
            <WebView<object>
              ref={web}
              source={{ uri: `${server}/hanh-khach/tai-khoan` }}
              originWhitelist={['http://*', 'https://*']}
              onShouldStartLoadWithRequest={mayLoad}
              onNavigationStateChange={moved}
              onError={() => setFailed(true)}
              startInLoadingState
              renderLoading={() => <ActivityIndicator size="large" color={C.passenger} style={{ position: 'absolute', inset: 0 }} />}
              // The camera, to scan the CCCD.
              mediaPlaybackRequiresUserAction={false}
              setSupportMultipleWindows={false}
            />
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}
