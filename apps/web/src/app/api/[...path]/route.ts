import { NextRequest, NextResponse } from 'next/server'

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'content-length',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

function buildTargetUrl(req: NextRequest, path: string[]) {
  const apiBase = process.env.API_URL || 'http://localhost:3001'
  const target = new URL(`${apiBase.replace(/\/+$/, '')}/api/${path.join('/')}`)

  req.nextUrl.searchParams.forEach((value, key) => {
    target.searchParams.append(key, value)
  })

  return target
}

function buildRequestHeaders(req: NextRequest) {
  const headers = new Headers(req.headers)
  for (const header of HOP_BY_HOP_HEADERS) {
    headers.delete(header)
  }

  const traderKey = process.env.TRADER_API_KEY
  if (!traderKey) {
    throw new Error('TRADER_API_KEY is not configured for the web proxy')
  }

  headers.set('X-TRADER-KEY', traderKey)
  headers.set('X-Forwarded-Host', req.headers.get('host') || '')
  headers.set('X-Forwarded-Proto', req.nextUrl.protocol.replace(':', ''))

  return headers
}

async function proxyRequest(req: NextRequest, path: string[]) {
  try {
    const target = buildTargetUrl(req, path)
    const headers = buildRequestHeaders(req)
    const response = await fetch(target, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text(),
      redirect: 'manual',
      cache: 'no-store',
    })

    const responseHeaders = new Headers(response.headers)
    for (const header of HOP_BY_HOP_HEADERS) {
      responseHeaders.delete(header)
    }

    return new NextResponse(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to reach backend API'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

export async function GET(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyRequest(req, path)
}

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyRequest(req, path)
}

export async function PUT(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyRequest(req, path)
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyRequest(req, path)
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyRequest(req, path)
}