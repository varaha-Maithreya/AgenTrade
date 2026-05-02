import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'crypto'
import { UserApiKey } from '@prisma/client'
import { Request, Response } from 'express'
import { PrismaService } from '../prisma/prisma.service'

export interface SessionUser {
  id: string
  email: string
  displayName: string | null
}

export const API_KEY_SCOPE_VALUES = [
  'portfolio:read',
  'portfolio:write',
  'watchlist:read',
  'watchlist:write',
] as const

export type ApiKeyScope = (typeof API_KEY_SCOPE_VALUES)[number]

export interface AuthenticatedApiKey {
  id: string
  userId: string
  name: string
  keyPrefix: string
  scopes: ApiKeyScope[]
  expiresAt: Date | null
}

export interface ApiKeySummary {
  id: string
  name: string
  keyPrefix: string
  scopes: ApiKeyScope[]
  expiresAt: Date | null
  lastUsedAt: Date | null
  revokedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export interface AuthenticatedRequest extends Request {
  user?: SessionUser
  authType?: 'session' | 'api-key'
  apiKey?: AuthenticatedApiKey
}

const SESSION_COOKIE_NAME = 'agentrade_session'

function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

function parseCookies(header?: string) {
  if (!header) return {}
  return header.split(';').reduce<Record<string, string>>((acc, entry) => {
    const separator = entry.indexOf('=')
    if (separator === -1) return acc
    const key = entry.slice(0, separator).trim()
    const value = entry.slice(separator + 1).trim()
    acc[key] = decodeURIComponent(value)
    return acc
  }, {})
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function toApiKeySummary(apiKey: UserApiKey): ApiKeySummary {
  return {
    id: apiKey.id,
    name: apiKey.name,
    keyPrefix: apiKey.keyPrefix,
    scopes: apiKey.scopes as ApiKeyScope[],
    expiresAt: apiKey.expiresAt,
    lastUsedAt: apiKey.lastUsedAt,
    revokedAt: apiKey.revokedAt,
    createdAt: apiKey.createdAt,
    updatedAt: apiKey.updatedAt,
  }
}

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString('hex')
}

function toSessionUser(user: { id: string; email: string; displayName: string | null }): SessionUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
  }
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  async register(
    body: { email: string; password: string; displayName?: string },
    req: Request,
    res: Response,
  ) {
    const email = normalizeEmail(body.email)
    const password = body.password.trim()
    const displayName = body.displayName?.trim() || null

    if (!email || !email.includes('@')) {
      throw new BadRequestException('A valid email is required')
    }
    if (password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters')
    }

    const existing = await this.prisma.user.findUnique({ where: { email } })
    if (existing) {
      throw new BadRequestException('Email already registered')
    }

    const passwordSalt = randomBytes(16).toString('hex')
    const passwordHash = hashPassword(password, passwordSalt)
    const user = await this.prisma.user.create({
      data: {
        email,
        displayName,
        passwordHash,
        passwordSalt,
      },
    })

    await this.issueSession(user.id, req, res)
    return { user: toSessionUser(user) }
  }

  async login(
    body: { email: string; password: string },
    req: Request,
    res: Response,
  ) {
    const email = normalizeEmail(body.email)
    const password = body.password.trim()
    const user = await this.prisma.user.findUnique({ where: { email } })

    if (!user || !this.verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      throw new UnauthorizedException('Invalid email or password')
    }

    await this.issueSession(user.id, req, res)
    return { user: toSessionUser(user) }
  }

  async logout(req: Request, res: Response) {
    const token = this.extractSessionToken(req)
    if (token) {
      await this.prisma.userSession.deleteMany({
        where: { tokenHash: hashToken(token) },
      })
    }

    res.clearCookie(SESSION_COOKIE_NAME, this.getCookieOptions())
    return { success: true }
  }

  async getAuthenticatedUser(req: Request): Promise<SessionUser | null> {
    const request = req as AuthenticatedRequest
    if (request.user) {
      return request.user
    }

    const sessionUser = await this.getSessionUser(req)
    if (sessionUser) {
      return sessionUser
    }

    return this.getApiKeyUser(req)
  }

  async requireSessionUser(req: Request) {
    const user = await this.getSessionUser(req)
    if (!user) {
      throw new UnauthorizedException('Session login required')
    }
    return user
  }

  async listApiKeys(userId: string) {
    const apiKeys = await this.prisma.userApiKey.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    })

    return apiKeys.map(toApiKeySummary)
  }

  async createApiKey(
    userId: string,
    body: { name: string; scopes: ApiKeyScope[]; expiresAt?: string },
  ) {
    const name = body.name.trim()
    if (!name) {
      throw new BadRequestException('API key name is required')
    }

    const scopes = [...new Set(body.scopes)]
    if (scopes.length === 0) {
      throw new BadRequestException('At least one API key scope is required')
    }

    const invalidScopes = scopes.filter((scope) => !API_KEY_SCOPE_VALUES.includes(scope))
    if (invalidScopes.length > 0) {
      throw new BadRequestException(`Invalid API key scopes: ${invalidScopes.join(', ')}`)
    }

    const expiresAt = this.parseApiKeyExpiry(body.expiresAt)
    const keyPrefix = `agtk_${randomBytes(8).toString('hex')}`
    const secret = randomBytes(32).toString('hex')
    const rawKey = `${keyPrefix}.${secret}`

    const apiKey = await this.prisma.userApiKey.create({
      data: {
        userId,
        name,
        keyPrefix,
        keyHash: hashToken(rawKey),
        scopes,
        expiresAt,
      },
    })

    return {
      apiKey: toApiKeySummary(apiKey),
      rawKey,
    }
  }

  async revokeApiKey(userId: string, apiKeyId: string) {
    const result = await this.prisma.userApiKey.updateMany({
      where: {
        id: apiKeyId,
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    })

    if (result.count === 0) {
      throw new NotFoundException('API key not found')
    }

    return { success: true }
  }

  async requireAuthenticatedUser(req: Request) {
    const user = await this.getAuthenticatedUser(req)
    if (!user) {
      throw new UnauthorizedException('Login required')
    }
    return user
  }

  private async getSessionUser(req: Request) {
    const request = req as AuthenticatedRequest
    if (request.user && request.authType === 'session') {
      return request.user
    }

    const token = this.extractSessionToken(req)
    if (!token) return null

    const tokenHash = hashToken(token)
    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash },
      include: { user: true },
    })

    if (!session) return null
    if (session.expiresAt <= new Date()) {
      await this.prisma.userSession.delete({ where: { tokenHash } }).catch(() => undefined)
      return null
    }

    await this.prisma.userSession.update({
      where: { tokenHash },
      data: { lastSeenAt: new Date() },
    }).catch(() => undefined)

    const user = toSessionUser(session.user)
    request.user = user
    request.authType = 'session'
    return user
  }

  private async getApiKeyUser(req: Request) {
    const request = req as AuthenticatedRequest
    if (request.user && request.authType === 'api-key') {
      return request.user
    }

    const rawApiKey = this.extractApiKey(req)
    if (!rawApiKey) return null

    const apiKey = await this.prisma.userApiKey.findUnique({
      where: { keyHash: hashToken(rawApiKey) },
      include: { user: true },
    })

    if (!apiKey || apiKey.revokedAt) {
      return null
    }
    if (apiKey.expiresAt && apiKey.expiresAt <= new Date()) {
      return null
    }

    await this.prisma.userApiKey.update({
      where: { id: apiKey.id },
      data: { lastUsedAt: new Date() },
    }).catch(() => undefined)

    const user = toSessionUser(apiKey.user)
    request.user = user
    request.authType = 'api-key'
    request.apiKey = {
      id: apiKey.id,
      userId: apiKey.userId,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      scopes: apiKey.scopes as ApiKeyScope[],
      expiresAt: apiKey.expiresAt,
    }
    return user
  }

  private extractSessionToken(req: Request) {
    const cookies = parseCookies(req.headers.cookie)
    return cookies[SESSION_COOKIE_NAME] || null
  }

  private extractApiKey(req: Request) {
    const authorization = req.get('authorization')?.trim()
    if (authorization?.toLowerCase().startsWith('bearer ')) {
      const token = authorization.slice(7).trim()
      if (token) return token
    }

    const xApiKey = req.get('x-api-key')?.trim()
    if (xApiKey) {
      return xApiKey
    }

    return null
  }

  private async issueSession(userId: string, req: Request, res: Response) {
    const rawToken = randomBytes(32).toString('hex')
    const ttlMs = this.getSessionTtlMs()
    const expiresAt = new Date(Date.now() + ttlMs)

    await this.prisma.userSession.create({
      data: {
        userId,
        tokenHash: hashToken(rawToken),
        expiresAt,
        userAgent: req.get('user-agent') || null,
        ipAddress: req.ip || null,
      },
    })

    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      ...this.getCookieOptions(),
      expires: expiresAt,
      maxAge: ttlMs,
    })
  }

  private getSessionTtlMs() {
    const ttlDays = Number(this.config.get<string>('SESSION_TTL_DAYS') || '30')
    return Math.max(1, ttlDays) * 24 * 60 * 60 * 1000
  }

  private parseApiKeyExpiry(value?: string) {
    if (!value) return null
    const expiresAt = new Date(value)
    if (Number.isNaN(expiresAt.getTime())) {
      throw new BadRequestException('expiresAt must be a valid ISO date string')
    }
    if (expiresAt <= new Date()) {
      throw new BadRequestException('expiresAt must be in the future')
    }
    return expiresAt
  }

  private getCookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure:
        this.config.get<string>('NODE_ENV') === 'production'
        || this.config.get<string>('FORCE_SECURE_COOKIES') === 'true',
      path: '/',
    }
  }

  private verifyPassword(password: string, salt: string, expectedHash: string) {
    const actualHash = hashPassword(password, salt)
    const actualBuffer = Buffer.from(actualHash, 'hex')
    const expectedBuffer = Buffer.from(expectedHash, 'hex')
    if (actualBuffer.length !== expectedBuffer.length) {
      return false
    }
    return timingSafeEqual(actualBuffer, expectedBuffer)
  }
}