import { useEffect, useState } from 'react'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useFonts } from 'expo-font'
import { BeVietnamPro_400Regular } from '@expo-google-fonts/be-vietnam-pro/400Regular'
import { BeVietnamPro_500Medium } from '@expo-google-fonts/be-vietnam-pro/500Medium'
import { BeVietnamPro_600SemiBold } from '@expo-google-fonts/be-vietnam-pro/600SemiBold'
import { BeVietnamPro_700Bold } from '@expo-google-fonts/be-vietnam-pro/700Bold'
import { BeVietnamPro_800ExtraBold } from '@expo-google-fonts/be-vietnam-pro/800ExtraBold'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { AccessiblePassenger } from './accessible/accessible-passenger'
import { ServerScreen } from './components/server-screen'
import { getServerUrl } from './lib/api'
import { LocationProvider } from './lib/location'
import { screenReaderKnown, usesScreenReader } from './lib/speech'
import { loadStores, preferAccessibility, useAccessibilityMode } from './lib/store'
import { NormalPassenger } from './normal/normal-passenger'

void SplashScreen.preventAutoHideAsync()

export function App() {
  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
    BeVietnamPro_800ExtraBold,
  })
  const [stored, setStored] = useState(false)
  useEffect(() => {
    void Promise.all([loadStores(), screenReaderKnown]).then(() => {
      if (usesScreenReader()) preferAccessibility()
      setStored(true)
    })
  }, [])

  const ready = stored && (fontsLoaded || fontError !== null)
  useEffect(() => {
    if (ready) SplashScreen.hide()
  }, [ready])
  if (!ready) return null

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Screens />
    </SafeAreaProvider>
  )
}

function Screens() {
  const [a11y] = useAccessibilityMode()
  const [server, setServer] = useState(getServerUrl)
  const [editing, setEditing] = useState(false)

  if (!server || editing) {
    return (
      <ServerScreen
        onDone={() => {
          setServer(getServerUrl())
          setEditing(false)
        }}
        onCancel={server ? () => setEditing(false) : undefined}
      />
    )
  }
  return <LocationProvider key={server}>{a11y ? <AccessiblePassenger /> : <NormalPassenger onEditServer={() => setEditing(true)} />}</LocationProvider>
}
