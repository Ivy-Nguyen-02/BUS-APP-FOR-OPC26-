// Which page a Back link returns to: the one the user came from, when that is a page of this site.

/** The part of the browser's Navigation API used here. TypeScript does not know it yet. */
type HistoryEntry = { key: string; index: number; url: string | null }
type Navigation = {
  currentEntry: HistoryEntry | null
  entries(): HistoryEntry[]
  traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> }
}

const SIGN_IN = /^\/(?:dang-nhap|admin\/dang-nhap|hanh-khach\/(?:dang-ky|quen-mat-khau))$/
/** Without an account these send the user straight to the sign-in page again. */
const SIGNED_IN_ONLY = /^\/(?:hanh-khach\/(?:tai-khoan|ma-qr)|tai-xe(?:\/.*)?|admin(?:\/.*)?)$/

const pathOf = (url: string | null) => (url ? new URL(url).pathname : '')

/**
 * Goes back to the previous page and returns true. Returns false when there is none on this site (opened
 * from a link, in a new tab, from another site) or the browser cannot tell: the caller then uses a fixed address.
 * With `only`, the previous page must be that one.
 */
export function goToPreviousPage(only?: string) {
  const navigation = (window as Window & { navigation?: Navigation }).navigation
  const here = navigation?.currentEntry
  if (!navigation || !here) return false
  const signingIn = SIGN_IN.test(pathOf(here.url))
  // Only lists pages of this site, without a gap.
  const before = navigation.entries().slice(0, here.index).reverse()
  const target = only
    ? before.slice(0, 1).find((entry) => pathOf(entry.url) === only)
    : before.find((entry) => {
        const path = pathOf(entry.url)
        return signingIn ? SIGN_IN.test(path) || !SIGNED_IN_ONLY.test(path) : !SIGN_IN.test(path)
      })
  if (!target) return false
  // By key, so that pressing twice does not go back twice.
  const { committed, finished } = navigation.traverseTo(target.key)
  committed.catch(() => {})
  finished.catch(() => {})
  return true
}
