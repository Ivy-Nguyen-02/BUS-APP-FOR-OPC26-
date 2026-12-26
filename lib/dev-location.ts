'use client'

import type { LatLng } from './bus-data'
import { createPersistentStore } from './persistent-store'

/** Set only under `pnpm dev`: a build drops everything behind it. */
export const DEV_LOCATION = process.env.NODE_ENV === 'development'

/** A made-up position used instead of the GPS while testing. Null: the real GPS. */
export const useDevLocation = createPersistentStore<LatLng | null>('smartbus:dev-location', null)
