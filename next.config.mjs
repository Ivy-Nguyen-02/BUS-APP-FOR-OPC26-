/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite loads its WebAssembly Postgres from its own package files, so it must not be bundled.
  // ws picks its optional native helpers at run time.
  serverExternalPackages: ['@electric-sql/pglite', 'ws'],
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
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
    ]
  },
}

export default nextConfig
