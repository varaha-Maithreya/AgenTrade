import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosRequestConfig } from 'axios'
import { WebullSignatureService } from './webull-signature.service'
import { WebullAuthService } from './webull-auth.service'
import { WebullRuntimeConfigService } from './webull-runtime-config.service'
import {
  WebullAccount,
  WebullBalance,
  WebullBar,
  WebullOrder,
  WebullPortfolioSummary,
  WebullPosition,
  WebullStockSnapshot,
} from './webull.types'

@Injectable()
export class WebullService {
  private readonly logger = new Logger(WebullService.name)

  constructor(
    private readonly config: ConfigService,
    private readonly signature: WebullSignatureService,
    private readonly auth: WebullAuthService,
    private readonly runtimeConfig: WebullRuntimeConfigService,
  ) {}

  // ─── Configuration Helpers ───────────────────────────────────────────────

  async isConfigured(): Promise<boolean> {
    const runtime = await this.runtimeConfig.getConfig()
    const appKey = runtime?.appKey || this.config.get<string>('WEBULL_APP_KEY')
    const appSecret = runtime?.appSecret || this.config.get<string>('WEBULL_APP_SECRET')
    return Boolean(appKey && appSecret)
  }

  async getStatus() {
    const runtime = await this.runtimeConfig.getConfig()
    const appKey = runtime?.appKey || this.config.get<string>('WEBULL_APP_KEY')
    const appSecret = runtime?.appSecret || this.config.get<string>('WEBULL_APP_SECRET')
    const oauthClientId = runtime?.oauthClientId || this.config.get<string>('WEBULL_OAUTH_CLIENT_ID')
    const env = runtime?.environment || this.config.get<string>('WEBULL_ENVIRONMENT') || 'uat'
    return {
      hasAppKey: Boolean(appKey),
      hasAppSecret: Boolean(appSecret),
      hasOAuthClientId: Boolean(oauthClientId),
      environment: env,
      runtimeConfigActive: Boolean(runtime),
    }
  }

  // ─── Account APIs ────────────────────────────────────────────────────────

  async getAccounts(): Promise<WebullAccount[]> {
    if (!(await this.isConfigured())) {
      this.logger.warn('getAccounts: Webull credentials not configured')
      return []
    }

    const result = await this.signedGet<{ data: WebullAccount[] }>(
      '/openapi/account/list',
    )
    return result?.data ?? []
  }

  async getBalance(accountId: string): Promise<WebullBalance | null> {
    if (!(await this.isConfigured())) {
      this.logger.warn('getBalance: Webull credentials not configured')
      return null
    }

    const result = await this.signedGet<{ data: WebullBalance }>(
      '/openapi/account/balance',
      { account_id: accountId },
    )
    return result?.data ?? null
  }

  async getPositions(accountId: string): Promise<WebullPosition[]> {
    if (!(await this.isConfigured())) {
      this.logger.warn('getPositions: Webull credentials not configured')
      return []
    }

    const result = await this.signedGet<{ data: WebullPosition[] }>(
      '/openapi/account/position',
      { account_id: accountId },
    )
    return result?.data ?? []
  }

  // ─── Market Data APIs ────────────────────────────────────────────────────

  async getStockSnapshot(symbols: string[]): Promise<WebullStockSnapshot[]> {
    if (!(await this.isConfigured())) {
      this.logger.warn('getStockSnapshot: Webull credentials not configured')
      return []
    }

    const result = await this.signedGet<{ data: WebullStockSnapshot[] }>(
      '/openapi/market/snapshot',
      { category: '0', symbols: symbols.join(',') },
    )
    return result?.data ?? []
  }

  async getHistoricalBars(
    symbol: string,
    timespan: string = 'd',
    count: number = 30,
  ): Promise<WebullBar[]> {
    if (!(await this.isConfigured())) {
      this.logger.warn('getHistoricalBars: Webull credentials not configured')
      return []
    }

    const result = await this.signedGet<{ data: WebullBar[] }>(
      '/openapi/market/bars',
      {
        symbol,
        category: '0',
        timespan,
        count: String(count),
      },
    )
    return result?.data ?? []
  }

  // ─── Order APIs ──────────────────────────────────────────────────────────

  async getOpenOrders(accountId: string): Promise<WebullOrder[]> {
    if (!(await this.isConfigured())) {
      this.logger.warn('getOpenOrders: Webull credentials not configured')
      return []
    }

    const result = await this.signedGet<{ data: WebullOrder[] }>(
      '/openapi/trade/order/list',
      { account_id: accountId, status: 'Working' },
    )
    return result?.data ?? []
  }

  async getOrderHistory(accountId: string): Promise<WebullOrder[]> {
    if (!(await this.isConfigured())) {
      this.logger.warn('getOrderHistory: Webull credentials not configured')
      return []
    }

    const result = await this.signedGet<{ data: WebullOrder[] }>(
      '/openapi/trade/order/history',
      { account_id: accountId },
    )
    return result?.data ?? []
  }

  // ─── Portfolio Summary ───────────────────────────────────────────────────

  async getPortfolioSummary(): Promise<WebullPortfolioSummary> {
    const empty: WebullPortfolioSummary = {
      accounts: [],
      balances: [],
      positions: [],
      totalNetLiquidation: 0,
      totalUnrealizedPnl: 0,
    }

    if (!(await this.isConfigured())) {
      this.logger.warn('getPortfolioSummary: Webull credentials not configured')
      return empty
    }

    const accounts = await this.getAccounts()
    if (accounts.length === 0) return empty

    const balancesAndPositions = await Promise.all(
      accounts.map(async account => {
        const [balance, positions] = await Promise.all([
          this.getBalance(account.accountId),
          this.getPositions(account.accountId),
        ])
        return { balance, positions }
      }),
    )

    const balances = balancesAndPositions
      .map(r => r.balance)
      .filter((b): b is WebullBalance => b !== null)

    const positions = balancesAndPositions.flatMap(r => r.positions)

    const totalNetLiquidation = balances.reduce((sum, b) => sum + b.netLiquidation, 0)
    const totalUnrealizedPnl = balances.reduce((sum, b) => sum + b.unrealizedPnl, 0)

    return { accounts, balances, positions, totalNetLiquidation, totalUnrealizedPnl }
  }

  // ─── Signed HTTP Helper ──────────────────────────────────────────────────


  // ─── Order Execution APIs ────────────────────────────────────────────────

  async placeOrder(accountId: string, orderParams: Record<string, any>): Promise<any> {
    if (!(await this.isConfigured())) {
      this.logger.warn('placeOrder: Webull credentials not configured')
      return null
    }

    const result = await this.signedPost<{ data: any }>(
      '/openapi/trade/order/place',
      { account_id: accountId, ...orderParams },
    )
    return result?.data ?? null
  }

  async cancelOrder(accountId: string, orderId: string): Promise<any> {
    if (!(await this.isConfigured())) {
      this.logger.warn('cancelOrder: Webull credentials not configured')
      return null
    }

    const result = await this.signedPost<{ data: any }>(
      '/openapi/trade/order/cancel',
      { account_id: accountId, order_id: orderId },
    )
    return result?.data ?? null
  }

  // ─── Signed POST Helper ──────────────────────────────────────────────────

  private async signedPost<T>(
    path: string,
    body: Record<string, any> = {},
  ): Promise<T | null> {
    const baseUrl = await this.resolveBaseUrl()

    // Retrieve optional access token (2FA or OAuth)
    const stored = await this.auth.getStoredToken()
    const accessToken = stored?.token

    const headers = await this.signature.buildHeaders(path, {}, JSON.stringify(body), accessToken)

    const config: import('axios').AxiosRequestConfig = {
      headers: { ...headers, 'Content-Type': 'application/json' },
      timeout: 15_000,
    }

    try {
      const { data } = await axios.post<T>(`${baseUrl}${path}`, body, config)
      return data
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? `${err.response?.status ?? 'network'} ${JSON.stringify(err.response?.data) || err.message}`
        : (err as Error).message
      this.logger.warn(`Webull POST ${path} failed: ${message}`)
      return null
    }
  }


  private async signedGet<T>(
    path: string,
    queryParams: Record<string, string> = {},
  ): Promise<T | null> {
    const baseUrl = await this.resolveBaseUrl()

    // Retrieve optional access token (2FA or OAuth)
    const stored = await this.auth.getStoredToken()
    const accessToken = stored?.token

    const headers = await this.signature.buildHeaders(path, queryParams, undefined, accessToken)

    const config: AxiosRequestConfig = {
      headers,
      params: queryParams,
      timeout: 15_000,
    }

    try {
      const { data } = await axios.get<T>(`${baseUrl}${path}`, config)
      return data
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? `${err.response?.status ?? 'network'} ${err.message}`
        : (err as Error).message
      this.logger.warn(`Webull GET ${path} failed: ${message}`)
      return null
    }
  }

  private async resolveBaseUrl(): Promise<string> {
    const runtime = await this.runtimeConfig.getConfig()
    const env = runtime?.environment || this.config.get<string>('WEBULL_ENVIRONMENT') || 'uat'
    return env === 'prod'
      ? 'https://api.webull.com'
      : 'https://us-openapi-alb.uat.webullbroker.com'
  }
}
