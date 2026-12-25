'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAccessibilityMode } from '@/lib/persistent-store'

/**
 * The landing page is long and visual. With the accessibility mode on, go straight to
 * the home screen, which then shows the two large spoken role buttons.
 */
export function A11yEntry() {
  const [a11y] = useAccessibilityMode()
  const router = useRouter()
  useEffect(() => {
    if (a11y) router.replace('/trang-chu')
  }, [a11y, router])
  return null
}
