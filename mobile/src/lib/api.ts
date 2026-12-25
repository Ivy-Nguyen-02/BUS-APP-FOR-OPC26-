import Constants from 'expo-constants'
import { serverUrlStore } from './store'

const TIMEOUT_MS = 10_000

/** The address built into the app, or in development the computer running `pnpm start`, where the web server listens on 3000. */
function defaultServerUrl(): string | null {
  const built = process.env.EXPO_PUBLIC_API_URL
  if (built) return built.replace(/\/+$/, '')
  const host = Constants.expoConfig?.hostUri?.split(':')[0]
  return host ? `http://${host}:3000` : null
}

export function getServerUrl() {
  return serverUrlStore.get() ?? defaultServerUrl()
}

/** "192.168.1.5:3000" → "http://192.168.1.5:3000"; null when it is not an address. */
export function parseServerUrl(input: string): string | null {
  const value = input.trim().replace(/\/+$/, '')
  if (!value) return null
  const url = /^https?:\/\//i.test(value) ? value : `http://${value}`
  return /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(url) ? url : null
}

/** fetch() to the SmartBus server, given up after 10 seconds. Rejects when offline. */
export async function api(path: string, init: RequestInit = {}, server = getServerUrl()): Promise<Response> {
  if (!server) throw new Error('No server address')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const outer = init.signal
  const abort = () => controller.abort()
  outer?.addEventListener('abort', abort)
  try {
    return await fetch(server + path, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', abort)
  }
}

/** Whether a SmartBus server answers at this address. */
export async function checkServer(url: string) {
  try {
    const res = await api('/api/routes', {}, url)
    return res.ok && Array.isArray(await res.json())
  } catch {
    return false
  }
}
