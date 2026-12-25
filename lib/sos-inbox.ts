'use client'

import { createPersistentStore } from './persistent-store'
import type { SosCall } from './dispatch-sim'

/**
 * DEMO bridge until there is a shared backend: SOS calls sent from the driver screen are
 * also written to this browser's storage, so a dispatch tab open in the same browser
 * receives them instantly (via the storage event).
 */
export const useSosInbox = createPersistentStore<SosCall[]>('smartbus:sos-inbox', [])

export type SosStatus = 'new' | 'acknowledged' | 'handling' | 'closed'
export type SosRecord = { status: SosStatus; note: string; updatedAt: number }

/** Dispatcher handling state per SOS id. */
export const useSosRecords = createPersistentStore<Record<string, SosRecord>>('smartbus:sos-records', {})

const INBOX_LIMIT = 20

export function pushSosToInbox(call: SosCall) {
  try {
    const raw = window.localStorage.getItem('smartbus:sos-inbox')
    const list: SosCall[] = raw ? JSON.parse(raw) : []
    const next = [call, ...list].slice(0, INBOX_LIMIT)
    window.localStorage.setItem('smartbus:sos-inbox', JSON.stringify(next))
    window.dispatchEvent(new StorageEvent('storage', { key: 'smartbus:sos-inbox' }))
  } catch {
    // Storage full or blocked: the server action already logged the SOS.
  }
}
