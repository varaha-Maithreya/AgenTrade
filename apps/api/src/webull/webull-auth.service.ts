import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'
import Redis from 'ioredis'
import { WebullSignatureService } from './webull-signature.service'
import { WebullStoredToken, WebullTokenStatus } from './webull.types'
import { WebullRuntimeConfigService } from './webull-runtime-config.service'

const TOKEN_KEY = 'webull:auth:token'

@Injectable()
export class WebullAuthService {
  private readonly logger = new Logger(WebullAuthService.name)
  private readonly redis: Redis

  constructor(
    private readonly config: ConfigService,
    private readonly signature: WebullSignatureService,
    private readonly runtimeConfig: WebullRuntimeConfigService,
  ) {
    const redisUrl = this.config.get<string>('REDIS_URL') ?? 'redis://localhost:6379'
    this.redis = new Redis(redisUrl)
  }

  // ─── Direct API Token (2FA) ──────────────────────────────────────────────

  /**
   * Initiate 2FA token creation via Webull direct API.
   * Returns the token string to pass to checkToken().
   */
  async createToken(): Promise<string | null> {
    const baseUrl = await this.resolveBaseUrl()
    const path = '/openapi/token'
    const body = JSON.stringify({ account_type: 2 })

    const headers = await this.signature.buildHeaders(path, {}, body)

    try {
      const { data } = await axios.post(`${baseUrl}${path}`, body, {
        headers: { ...headers, 'Content-Type': 'application/json' },
        timeout: 10_000,
      })
      const token: string = data?.data?.token ?? data?.token
      if (!token) {
        this.logger.warn('createToken: no token in response')
        return null
      }
      return token
    } catch (err) {
      this.logger.warn(`createToken failed: ${(err as Error).message}`)
      return null
    }
  }

  /**
   * Check the status of a 2FA token.
   */
  async checkToken(token: string): Promise<WebullTokenStatus | null> {
    const baseUrl = await this.resolveBaseUrl()
    const path = '/openapi/token'
    const queryParams: Record<string, string> = { token }

    const headers = await this.signature.buildHeaders(path, queryParams)

    try {
      const { data } = await axios.get(`${baseUrl}${path}`, {
        params: queryParams,
        headers,
        timeout: 10_000,
      })
      return {
        token,
        status: data?.data?.status ?? data?.status ?? 'unknown',
        expiry: data?.data?.expireTime ?? data?.expireTime,
      }
    } catch (err) {
      this.logger.warn(`checkToken failed: ${(err as Error).message}`)
      return null
    }
  }

  // ─── OAuth 2.0 Connect API ───────────────────────────────────────────────

  /**
   * Returns the Webull OAuth authorization URL for the Connect API flow.
   */
  getOAuthAuthorizationUrl(redirectUri?: string): string {
    const clientId = this.config.get<string>('WEBULL_OAUTH_CLIENT_ID') ?? ''
    const redirect = redirectUri ?? this.config.get<string>('WEBULL_OAUTH_REDIRECT_URI') ?? ''
    const base = 'https://us-oauth-open-api.webull.com/oauth-openapi/authorize'
    return `${base}?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirect)}`
  }

  async getOAuthAuthorizationUrlAsync(redirectUri?: string): Promise<string> {
    const runtime = await this.runtimeConfig.getConfig()
    const clientId = runtime?.oauthClientId || this.config.get<string>('WEBULL_OAUTH_CLIENT_ID') || ''
    const redirect = redirectUri || runtime?.oauthRedirectUri || this.config.get<string>('WEBULL_OAUTH_REDIRECT_URI') || ''
    const base = 'https://us-oauth-open-api.webull.com/oauth-openapi/authorize'
    return `${base}?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirect)}`
  }

  /**
   * Exchange an authorization code for OAuth tokens.
   */
  async getOAuthToken(
    code: string,
    redirectUri?: string,
  ): Promise<WebullStoredToken | null> {
    const runtime = await this.runtimeConfig.getConfig()
    const clientId = runtime?.oauthClientId || this.config.get<string>('WEBULL_OAUTH_CLIENT_ID')
    const clientSecret = runtime?.oauthClientSecret || this.config.get<string>('WEBULL_OAUTH_CLIENT_SECRET')
    const redirect = redirectUri ?? runtime?.oauthRedirectUri ?? this.config.get<string>('WEBULL_OAUTH_REDIRECT_URI') ?? ''

    if (!clientId || !clientSecret) {
      this.logger.warn('getOAuthToken: WEBULL_OAUTH_CLIENT_ID or CLIENT_SECRET not configured')
      return null
    }

    try {
      const { data } = await axios.post(
        'https://us-oauth-open-api.webull.com/oauth-openapi/auth/token',
        {
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirect,
          client_id: clientId,
          client_secret: clientSecret,
        },
        { timeout: 15_000 },
      )

      const stored: WebullStoredToken = {
        token: data.access_token,
        expiry: new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString(),
        refreshToken: data.refresh_token,
        tokenType: 'oauth',
      }

      await this.saveToken(stored)
      return stored
    } catch (err) {
      this.logger.warn(`getOAuthToken failed: ${(err as Error).message}`)
      return null
    }
  }

  /**
   * Refresh an OAuth access token using the refresh token.
   */
  async refreshOAuthToken(refreshToken: string): Promise<WebullStoredToken | null> {
    const runtime = await this.runtimeConfig.getConfig()
    const clientId = runtime?.oauthClientId || this.config.get<string>('WEBULL_OAUTH_CLIENT_ID')
    const clientSecret = runtime?.oauthClientSecret || this.config.get<string>('WEBULL_OAUTH_CLIENT_SECRET')

    if (!clientId || !clientSecret) {
      this.logger.warn('refreshOAuthToken: OAuth credentials not configured')
      return null
    }

    try {
      const { data } = await axios.post(
        'https://us-oauth-open-api.webull.com/oauth-openapi/auth/token',
        {
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: clientId,
          client_secret: clientSecret,
        },
        { timeout: 15_000 },
      )

      const stored: WebullStoredToken = {
        token: data.access_token,
        expiry: new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString(),
        refreshToken: data.refresh_token ?? refreshToken,
        tokenType: 'oauth',
      }

      await this.saveToken(stored)
      return stored
    } catch (err) {
      this.logger.warn(`refreshOAuthToken failed: ${(err as Error).message}`)
      return null
    }
  }

  // ─── Redis Token Storage ─────────────────────────────────────────────────

  async saveToken(token: WebullStoredToken): Promise<void> {
    try {
      await this.redis.set(TOKEN_KEY, JSON.stringify(token))
    } catch (err) {
      this.logger.warn(`saveToken: Redis write failed: ${(err as Error).message}`)
    }
  }

  async getStoredToken(): Promise<WebullStoredToken | null> {
    try {
      const raw = await this.redis.get(TOKEN_KEY)
      if (!raw) return null
      const stored = JSON.parse(raw) as WebullStoredToken
      // Auto-refresh oauth tokens that are within 5 minutes of expiry
      if (stored.tokenType === 'oauth' && stored.refreshToken) {
        const expiry = new Date(stored.expiry).getTime()
        if (expiry - Date.now() < 5 * 60 * 1000) {
          this.logger.log('OAuth token near expiry — refreshing')
          return await this.refreshOAuthToken(stored.refreshToken)
        }
      }
      return stored
    } catch (err) {
      this.logger.warn(`getStoredToken: Redis read failed: ${(err as Error).message}`)
      return null
    }
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private async resolveBaseUrl(): Promise<string> {
    const runtime = await this.runtimeConfig.getConfig()
    const env = runtime?.environment || this.config.get<string>('WEBULL_ENVIRONMENT') || 'uat'
    return env === 'prod'
      ? 'https://api.webull.com'
      : 'https://us-openapi-alb.uat.webullbroker.com'
  }
}
