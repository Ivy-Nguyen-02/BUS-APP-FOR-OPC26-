'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { goToPreviousPage } from '@/lib/previous-page'

type Props = {
  /** Where to go when the user did not come from a page of this site. */
  fallback: string
  /** For a link that names its page: go back only if that is the page the user came from. */
  named?: boolean
  className?: string
  'aria-label'?: string
  children: ReactNode
}

/** A Back link: returns to the page the user was on. Still a real link, so it works before the page's script loads. */
export function BackLink({ fallback, named, children, ...props }: Props) {
  return (
    <Link
      href={fallback}
      onNavigate={(event) => {
        if (goToPreviousPage(named ? fallback : undefined)) event.preventDefault()
      }}
      {...props}
    >
      {children}
    </Link>
  )
}
