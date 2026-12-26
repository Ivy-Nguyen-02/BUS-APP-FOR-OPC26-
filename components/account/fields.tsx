'use client'

import { useState } from 'react'
import { Eye, EyeOff, Lock } from 'lucide-react'

export const FIELD = 'flex items-center gap-2 rounded-xl border bg-white px-3 focus-within:border-passenger focus-within:ring-2 focus-within:ring-passenger/20'
export const INPUT = 'h-12 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground'

export function PasswordField({ id, label, autoComplete, hint }: { id: string; label: string; autoComplete: string; hint?: string }) {
  const [show, setShow] = useState(false)
  // Kept here, so that an error about another field does not empty this one.
  const [value, setValue] = useState('')
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className={`${FIELD} pr-0`}>
        <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
        <input id={id} name={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} required value={value} onChange={(e) => setValue(e.target.value)} aria-describedby={hint && `${id}-hint`} className={INPUT} />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          className="flex size-12 items-center justify-center text-muted-foreground hover:text-foreground"
        >
          {show ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}
