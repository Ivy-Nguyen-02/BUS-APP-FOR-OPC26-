import Link from 'next/link'
import { Map } from 'lucide-react'

/** From the driver app to the riders' map. There is no way back from there: drivers go through the sign-in page. */
export function PassengerAppLink() {
  return (
    <Link
      href="/hanh-khach"
      className="flex h-12 items-center justify-center gap-2 rounded-xl border border-driver/30 bg-white text-sm font-semibold text-driver hover:bg-driver-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-driver focus-visible:ring-offset-2"
    >
      <Map className="size-4" aria-hidden="true" />
      Mở app hành khách
    </Link>
  )
}
