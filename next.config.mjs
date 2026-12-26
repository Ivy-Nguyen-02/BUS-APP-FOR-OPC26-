import { realpathSync } from 'node:fs'
import { relative } from 'node:path'

// pnpm links to its packages. Vercel refuses files named through a linked folder, so these are named where they really are.
const sherpa = relative(process.cwd(), realpathSync('node_modules/sherpa-onnx'))

/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite loads its WebAssembly Postgres from its own package files, so it must not be bundled.
  // ws picks its optional native helpers at run time. sherpa-onnx reads its WebAssembly file the same way as PGlite.
  serverExternalPackages: ['@electric-sql/pglite', 'ws', 'sherpa-onnx'],
  outputFileTracingIncludes: {
    '/api/tts': ['./data/voice/**/*', `./${sherpa}/*`, './lib/server/voice-worker.mjs'],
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
      // Not linked from anywhere public, and kept out of search engines. Not named in a robots.txt, which anyone can read.
      { source: '/admin/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ]
  },
}

export default nextConfig
