/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite loads its WebAssembly Postgres from its own package files, so it must not be bundled.
  // ws picks its optional native helpers at run time.
  serverExternalPackages: ['@electric-sql/pglite', 'ws'],
  outputFileTracingIncludes: {
    '/api/places': ['./data/places/*.json'],
    '/api/plan': ['./data/places/*.json'],
    '/api/tts': ['./data/voice/**/*', './lib/server/voice-worker.mjs'],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  async redirects() {
    // Riders and drivers used to have a login page each, and the app a home page before the map.
    return [
      { source: '/trang-chu', destination: '/hanh-khach', permanent: false },
      { source: '/hanh-khach/dang-nhap', destination: '/dang-nhap', permanent: false },
      { source: '/tai-xe/dang-nhap', destination: '/dang-nhap?next=/tai-xe', permanent: false },
    ]
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
        ],
      },
      // Pictures keep their names when they change, so a browser asks again after a day.
      ...['/gioi-thieu/:path*', '/logo.webp', '/icon-32x32.png', '/icon-192x192.png', '/apple-icon.png'].map((source) => ({
        source,
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
      })),
      // Not linked from anywhere public, and kept out of search engines. Not named in a robots.txt, which anyone can read.
      { source: '/admin/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ]
  },
}

export default nextConfig
