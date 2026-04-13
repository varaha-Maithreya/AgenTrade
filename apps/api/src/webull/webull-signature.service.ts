import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import * as crypto from 'crypto'
import { randomUUID } from 'crypto'
import { WebullSignatureHeaders } from './webull.types'
import { WebullRuntimeConfigService } from './webull-runtime-config.service'

/**
 * Generates HMAC-SHA1 signatures for Webull OpenAPI requests.
 *
 * Algorithm (from official docs):
 * 1. Merge query params + signing headers into one map
 * 2. Sort all keys alphabetically, join as key=value pairs with & → str1
 * 3. If body: str2 = MD5(body).toUpperCase(); str3 = path & str1 & str2
 *    Else:    str3 = path & str1
 * 4. URL-encode str3 → encoded_string
 * 5. signing_key = appSecret + &
 * 6. signature = base64(HMAC-SHA1(signing_key, encoded_string))
 */
@Injectable()
export class WebullSignatureService {
  constructor(
    private readonly config: ConfigService,
    private readonly runtimeConfig: WebullRuntimeConfigService,
  ) {}

  /**
   * Build the full set of signed request headers for a Webull API call.
   */
  buildHeaders(
    path: string,
    queryParams: Record<string, string> = {},
    body?: string,
    accessToken?: string,
  ): Promise<WebullSignatureHeaders & Record<string, string>> {
    return this.buildHeadersAsync(path, queryParams, body, accessToken)
  }

  async buildHeadersAsync(
    path: string,
    queryParams: Record<string, string> = {},
    body?: string,
    accessToken?: string,
  ): Promise<WebullSignatureHeaders & Record<string, string>> {
    const runtime = await this.runtimeConfig.getConfig()
    const appKey = runtime?.appKey || this.config.get<string>('WEBULL_APP_KEY') || ''
    const appSecret = runtime?.appSecret || this.config.get<string>('WEBULL_APP_SECRET') || ''
    const host = this.resolveHost(runtime?.environment)

    const timestamp = this.formatTimestamp(new Date())
    const nonce = randomUUID().replace(/-/g, '')

    const signingHeaders: Record<string, string> = {
      'x-app-key': appKey,
      'x-timestamp': timestamp,
      'x-signature-algorithm': 'HMAC-SHA1',
      'x-signature-version': '1.0',
      'x-signature-nonce': nonce,
      host,
    }

    const signature = this.computeSignature(
      path,
      { ...queryParams, ...signingHeaders },
      appSecret,
      body,
    )

    const headers: WebullSignatureHeaders & Record<string, string> = {
      'x-app-key': appKey,
      'x-timestamp': timestamp,
      'x-signature': signature,
      'x-signature-algorithm': 'HMAC-SHA1',
      'x-signature-version': '1.0',
      'x-signature-nonce': nonce,
      'x-version': 'v2',
    }

    if (accessToken) {
      headers['x-access-token'] = accessToken
    }

    return headers
  }

  private computeSignature(
    path: string,
    params: Record<string, string>,
    appSecret: string,
    body?: string,
  ): string {
    // Step 1–2: sort all keys alphabetically and join
    const str1 = Object.keys(params)
      .sort()
      .map(k => `${k}=${params[k]}`)
      .join('&')

    // Step 3: build the string to sign
    let str3: string
    if (body && body.length > 0) {
      const str2 = crypto.createHash('md5').update(body).digest('hex').toUpperCase()
      str3 = `${path}&${str1}&${str2}`
    } else {
      str3 = `${path}&${str1}`
    }

    // Step 4: URL-encode
    const encodedString = encodeURIComponent(str3)

    // Step 5: signing key
    const signingKey = `${appSecret}&`

    // Step 6: HMAC-SHA1
    const hmac = crypto.createHmac('sha1', signingKey)
    hmac.update(encodedString)
    return hmac.digest('base64')
  }

  private resolveHost(runtimeEnvironment?: 'prod' | 'uat'): string {
    const env = runtimeEnvironment || this.config.get<string>('WEBULL_ENVIRONMENT') || 'uat'
    return env === 'prod'
      ? 'api.webull.com'
      : 'us-openapi-alb.uat.webullbroker.com'
  }

  /** Format date as YYYY-MM-DDThh:mm:ssZ (ISO 8601 UTC) */
  private formatTimestamp(date: Date): string {
    return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
  }
}
