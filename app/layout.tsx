import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import dynamic from 'next/dynamic'
import { Be_Vietnam_Pro } from 'next/font/google'
import './globals.css'

const beVietnam = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-be-vietnam',
})

// Testing only: not part of a build.
const DevLocationPanel =
  process.env.NODE_ENV === 'development' ? dynamic(() => import('@/components/dev-location-panel').then((m) => m.DevLocationPanel)) : null

export const metadata: Metadata = {
  title: 'SmartBus – Xe buýt thông minh cho mọi người',
  description:
    'Ứng dụng xe buýt thông minh: tra cứu tuyến, tìm đường, xem xe sắp đến và chế độ hỗ trợ người khiếm thị bằng giọng nói.',
  generator: 'v0.app',
  icons: {
    icon: [
      { url: '/icon-light-32x32.png', media: '(prefers-color-scheme: light)' },
      { url: '/icon-dark-32x32.png', media: '(prefers-color-scheme: dark)' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="vi" className={`${beVietnam.variable} bg-background`}>
      <body className="font-sans antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
        {DevLocationPanel && <DevLocationPanel />}
      </body>
    </html>
  )
}
