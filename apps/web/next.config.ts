import type { NextConfig } from 'next'
import * as fs from 'fs'
import * as path from 'path'

// Load env vars from the single master .env in apps/api
// This replaces apps/web/.env.local — one env file for the whole project
const masterEnvPath = path.resolve(__dirname, '../api/.env')
if (fs.existsSync(masterEnvPath)) {
  const lines = fs.readFileSync(masterEnvPath, 'utf-8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx < 1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const value = trimmed.slice(eqIdx + 1).trim()
    if (!process.env[key]) process.env[key] = value
  }
}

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
