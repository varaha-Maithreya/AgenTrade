import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    const apiUrl = process.env.API_URL || 'http://localhost:3001'
    console.log('[NEXT_CONFIG] API_URL:', process.env.API_URL, 'using:', apiUrl)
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
