'use client'

import { useEffect, useRef } from 'react'

const MARK = 'smartbusOpen'

/**
 * Makes the phone's Back button close what is open inside a page instead of leaving the page.
 * `open` names what is shown, or is null on the page's first screen; `onBack` goes one step back.
 * `url` is what a refresh should open again.
 */
export function useBack(open: string | null, onBack: () => void, url: string) {
  const latest = useRef({ onBack, url, open })
  useEffect(() => {
    latest.current = { onBack, url, open }
  })
  /** One extra history entry stands for "something is open". */
  const pushed = useRef(false)

  useEffect(() => {
    // After a refresh the extra entry is still there.
    if (window.history.state?.[MARK]) pushed.current = true
    const here = window.location.pathname + window.location.search
    if (open !== null && !pushed.current) {
      window.history.pushState({ [MARK]: true }, '', url)
      pushed.current = true
    } else if (open === null && pushed.current) {
      // Closed with a button of the page: take the extra entry away again.
      // Unmarked first: going back takes a moment, and this may run again before it is done.
      pushed.current = false
      window.history.replaceState(null, '', here)
      window.history.back()
    } else if (here !== url) window.history.replaceState(pushed.current ? { [MARK]: true } : null, '', url)
  }, [open, url])

  useEffect(() => {
    function onPopState() {
      if (pushed.current) {
        pushed.current = false
        latest.current.onBack()
      } else if (latest.current.open === null && window.location.pathname === latest.current.url.split('?')[0]) {
        window.history.replaceState(null, '', latest.current.url)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
}
