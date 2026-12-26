'use client'

import { unstable_rethrow } from 'next/navigation'

export const OFFLINE = 'Không kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại nhé.'

/** Runs a server action; without a connection it gives `fallback` instead of taking the whole page down. */
export async function tryAction<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run()
  } catch (error) {
    // Redirects are thrown too, and must go on.
    unstable_rethrow(error)
    return fallback
  }
}

/** The same for a form's action, keeping what the form already knew. */
export const formAction =
  <S extends { error?: string }>(action: (prev: S, data: FormData) => Promise<S>, keep?: (data: FormData) => Partial<S>) =>
  (prev: S, data: FormData) =>
    tryAction(() => action(prev, data), { ...prev, ...keep?.(data), error: OFFLINE })
