import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    const apiUrl = process.env.API_URL || 'http://localhost:3001'
    return {
      // Run BEFORE filesystem checks — but local app/api/ routes still win
      beforeFiles: [],
      // Run AFTER filesystem checks — local route handlers take priority
      afterFiles: [
        {
          source: '/api/:path*',
          destination: `${apiUrl}/api/:path*`,
        },
      ],
      fallback: [],
    }
  },
}

export default nextConfig
