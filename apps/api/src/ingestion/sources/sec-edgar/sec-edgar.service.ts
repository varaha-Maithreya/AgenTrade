import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'

export interface SecFiling {
  cik: string
  companyName: string
  formType: string
  filingDate: string
  acceptDateTime: string
  accessionNumber: string
  fileNumber: string
  items?: string
  primaryDocDescription?: string
}

interface InsiderTransactionData {
  ticker: string
  companyName: string
  insiderName: string
  insiderTitle: string
  relationship: string
  transactionType: string
  shares: number
  pricePerShare: number | null
  totalValue: number | null
  transactionDate: Date
  filingDate: Date
  sharesOwnedAfter: number | null
  isOpenMarket: boolean
  accessionNumber: string
}

interface SecCompanySubmission {
  cik: string
  name: string
  tickers: string[]
  filings: Array<{
    accessionNumber: string
    filingDate: string
    reportDate: string
    acceptDateTime: string
    act: string
    form: string
    fileNumber: string
    primaryDocument: string
    primaryDocDescription: string
  }>
}

@Injectable()
export class SecEdgarService {
  private readonly logger = new Logger(SecEdgarService.name)
  private readonly baseUrl = 'https://data.sec.gov'
  private readonly tickerUrl = 'https://www.sec.gov/files/company_tickers.json'
  private readonly filingSearchUrl = 'https://efts.sec.gov/LATEST/search-index'
  private readonly userAgent = 'AgenTrade agentrade@example.com'
  private readonly maxRetries = 3
  private readonly baseDelay = 100

  private cikCache: Map<string, string> = new Map()
  private tickerToCikCache: Map<string, string> = new Map()
  private lastRequestTime = 0
  private readonly minRequestInterval = 100

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  private async rateLimit(): Promise<void> {
    const now = Date.now()
    const elapsed = now - this.lastRequestTime
    if (elapsed < this.minRequestInterval) {
      await new Promise(resolve => setTimeout(resolve, this.minRequestInterval - elapsed))
    }
    this.lastRequestTime = Date.now()
  }

  private async fetchWithRetry<T>(url: string, params?: Record<string, any>): Promise<T> {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        await this.rateLimit()
        const { data } = await axios.get<T>(url, {
          params,
          timeout: 15000,
          headers: {
            'User-Agent': this.userAgent,
            'Accept-Encoding': 'gzip, deflate',
          },
        })
        return data
      } catch (err) {
        const axiosErr = err as AxiosError
        if (attempt === this.maxRetries) {
          this.logger.error(`SEC EDGAR request failed after ${attempt} attempts: ${axiosErr.message} (${url})`)
          throw err
        }
        const delay = this.baseDelay * Math.pow(2, attempt - 1)
        this.logger.warn(`SEC EDGAR request failed (attempt ${attempt}), retrying in ${delay}ms: ${axiosErr.message}`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    throw new Error('Unexpected retry loop exit')
  }

  async fetchCompanyTickers(): Promise<Map<string, string>> {
    if (this.tickerToCikCache.size > 0) {
      return this.tickerToCikCache
    }

    try {
      this.logger.log('Fetching SEC company ticker-to-CIK mapping...')
      const data = await this.fetchWithRetry<Record<string, { cik_str: number; ticker: string; name: string }>>(
        this.tickerUrl,
      )

      for (const [, entry] of Object.entries(data)) {
        const cik = entry.cik_str.toString().padStart(10, '0')
        const ticker = entry.ticker.toUpperCase()
        this.tickerToCikCache.set(ticker, cik)
        this.cikCache.set(cik, ticker)
      }

      this.logger.log(`Cached ${this.tickerToCikCache.size} ticker-to-CIK mappings`)
      return this.tickerToCikCache
    } catch (err) {
      this.logger.error('Failed to fetch company tickers', err)
      return this.tickerToCikCache
    }
  }

  async getCikForTicker(ticker: string): Promise<string | null> {
    if (this.tickerToCikCache.size === 0) {
      await this.fetchCompanyTickers()
    }
    return this.tickerToCikCache.get(ticker.toUpperCase()) || null
  }

  async getTickerForCik(cik: string): Promise<string | null> {
    if (this.cikCache.size === 0) {
      await this.fetchCompanyTickers()
    }
    return this.cikCache.get(cik) || null
  }

  async fetchCompanySubmissions(cik: string): Promise<SecCompanySubmission | null> {
    const paddedCik = cik.padStart(10, '0')
    const url = `${this.baseUrl}/submissions/CIK${paddedCik}.json`

    try {
      this.logger.log(`Fetching submissions for CIK ${paddedCik}...`)
      const data = await this.fetchWithRetry<SecCompanySubmission>(url)
      return data
    } catch (err) {
      this.logger.error(`Failed to fetch submissions for CIK ${paddedCik}`, err)
      return null
    }
  }

  async searchFilings(
    formType: string,
    ticker?: string,
    startDate?: string,
    limit = 100,
  ): Promise<SecFiling[]> {
    try {
      const params: Record<string, any> = {
        q: `forms:"${formType}"`,
        startFrom: 0,
        count: limit,
      }

      if (ticker) {
        params.q = `forms:"${formType}" AND tickers:"${ticker}"`
      }

      if (startDate) {
        params.q += ` AND filed_at:["${startDate}" TO NOW]`
      }

      this.logger.log(`Searching SEC filings: ${params.q}`)
      const data = await this.fetchWithRetry<any>(this.filingSearchUrl, params)

      const filings: SecFiling[] = []
      if (data?.hits?.hits) {
        for (const hit of data.hits.hits) {
          const source = hit._source || {}
          filings.push({
            cik: source.cik || '',
            companyName: source.companyName || source.entityName || '',
            formType: source.form || '',
            filingDate: source.filedAt || '',
            acceptDateTime: source.acceptanceDatetime || '',
            accessionNumber: source.accessionNumber || '',
            fileNumber: source.fileNumber || '',
            items: source.items,
            primaryDocDescription: source.primaryDocDescription,
          })
        }
      }

      return filings
    } catch (err) {
      this.logger.error(`Failed to search ${formType} filings`, err)
      return []
    }
  }

  async fetchInsiderTransactionsForTicker(ticker: string): Promise<InsiderTransactionData[]> {
    const cik = await this.getCikForTicker(ticker)
    if (!cik) {
      this.logger.warn(`No CIK found for ticker ${ticker}`)
      return []
    }

    return this.fetchInsiderTransactionsForCik(cik, ticker)
  }

  async fetchInsiderTransactionsForCik(
    cik: string,
    knownTicker?: string,
  ): Promise<InsiderTransactionData[]> {
    const submissions = await this.fetchCompanySubmissions(cik)
    if (!submissions) {
      return []
    }

    const ticker = knownTicker || (await this.getTickerForCik(cik)) || ''
    const transactions: InsiderTransactionData[] = []

    const form4Filings = submissions.filings
      .filter(f => f.form === '4')
      .slice(0, 50)

    for (const filing of form4Filings) {
      try {
        const parsed = await this.parseForm4Filing(filing, submissions.name, ticker)
        if (parsed) {
          transactions.push(...parsed)
        }
      } catch (err) {
        this.logger.warn(`Failed to parse Form 4 ${filing.accessionNumber}: ${err}`)
      }
    }

    return transactions
  }

  private async parseForm4Filing(
    filing: SecCompanySubmission['filings'][number],
    companyName: string,
    ticker: string,
  ): Promise<InsiderTransactionData[] | null> {
    const paddedAccession = filing.accessionNumber.replace(/-/g, '')
    const baseUrl = `https://www.sec.gov/Archives/edgar/data`
    const cikNum = filing.accessionNumber.split('-')[0]
    const xmlUrl = `${baseUrl}/${cikNum}/${paddedAccession}/${filing.primaryDocument}`

    try {
      const { data: xmlContent } = await axios.get<string>(xmlUrl, {
        timeout: 15000,
        headers: {
          'User-Agent': this.userAgent,
          'Accept': 'application/xml',
        },
      })

      return this.extractTransactionsFromXml(xmlContent, companyName, ticker, filing)
    } catch (err) {
      const jsonUrl = xmlUrl.replace('.xml', '.json')
      try {
        const { data: jsonContent } = await axios.get<string>(jsonUrl, {
          timeout: 15000,
          headers: {
            'User-Agent': this.userAgent,
          },
        })
        return this.extractTransactionsFromXml(jsonContent, companyName, ticker, filing)
      } catch {
        this.logger.warn(`Failed to fetch filing document: ${xmlUrl}`)
        return null
      }
    }
  }

  private extractTransactionsFromXml(
    content: string,
    companyName: string,
    ticker: string,
    filing: SecCompanySubmission['filings'][number],
  ): InsiderTransactionData[] {
    const transactions: InsiderTransactionData[] = []

    const nonDerivativeTableMatch = content.match(/<nonDerivativeTable>([\s\S]*?)<\/nonDerivativeTable>/i)
    if (!nonDerivativeTableMatch) {
      return transactions
    }

    const tableContent = nonDerivativeTableMatch[1]
    const ownershipRows = tableContent.match(/<nonDerivativeTransaction>([\s\S]*?)<\/nonDerivativeTransaction>/gi)
    if (!ownershipRows) {
      return transactions
    }

    const reportingOwnerMatch = content.match(/<reportingOwner>\s*<name>([^<]+)<\/name>/i)
    const insiderName = reportingOwnerMatch?.[1]?.trim() || 'Unknown'

    const titleMatch = content.match(/<officerTitle>([^<]+)<\/officerTitle>/i) ||
      content.match(/<director>([^<]*)<\/director>/i) ||
      content.match(/<isTenPercentOwner>([^<]+)<\/isTenPercentOwner>/i)
    let insiderTitle = titleMatch?.[1]?.trim() || 'Officer'
    let relationship = 'officer'

    if (content.includes('<director>true')) relationship = 'director'
    if (content.includes('<isTenPercentOwner>true')) relationship = '10% owner'
    if (content.includes('<isOther>true')) relationship = 'other'

    for (const row of ownershipRows) {
      try {
        const transactionCodeMatch = row.match(/<transactionCode>([^<]+)<\/transactionCode>/i)
        const transactionCode = transactionCodeMatch?.[1]?.trim() || ''

        const sharesMatch = row.match(/<transactionShares>([^<]+)<\/transactionShares>/i)
        const shares = sharesMatch ? parseFloat(sharesMatch[1].trim()) : 0

        const priceMatch = row.match(/<transactionPricePerShare>([^<]+)<\/transactionPricePerShare>/i)
        const pricePerShare = priceMatch ? parseFloat(priceMatch[1].trim()) : null

        const sharesOwnedMatch = row.match(/<sharesOwnedFollowingTransaction[^>]*>([^<]+)<\/sharesOwnedFollowingTransaction[^>]*>/i)
        const sharesOwnedAfter = sharesOwnedMatch ? parseFloat(sharesOwnedMatch[1].trim()) : null

        const dateMatch = row.match(/<transactionDate>\s*<value>([^<]+)<\/value>/i)
        const transactionDate = dateMatch ? new Date(dateMatch[1].trim()) : new Date(filing.filingDate)

        const transactionType = this.mapTransactionCode(transactionCode)
        const isOpenMarket = transactionCode === 'P' || transactionCode === 'S'
        const totalValue = pricePerShare ? shares * pricePerShare : null

        transactions.push({
          ticker,
          companyName,
          insiderName,
          insiderTitle,
          relationship,
          transactionType,
          shares,
          pricePerShare,
          totalValue,
          transactionDate,
          filingDate: new Date(filing.filingDate),
          sharesOwnedAfter,
          isOpenMarket,
          accessionNumber: filing.accessionNumber,
        })
      } catch (err) {
        this.logger.warn(`Failed to parse transaction row: ${err}`)
      }
    }

    return transactions
  }

  private mapTransactionCode(code: string): string {
    const mapping: Record<string, string> = {
      'P': 'buy',
      'S': 'sell',
      'A': 'grant',
      'D': 'grant',
      'F': 'sell',
      'M': 'exercise',
      'C': 'exercise',
      'E': 'exercise',
      'G': 'grant',
      'K': 'grant',
      'W': 'exercise',
      'O': 'exercise',
      'X': 'exercise',
      'J': 'other',
    }
    return mapping[code] || 'other'
  }

  async saveInsiderTransactions(transactions: InsiderTransactionData[]): Promise<number> {
    let saved = 0

    for (const tx of transactions) {
      try {
        const existing = await this.prisma.insiderTransaction.findFirst({
          where: {
            ticker: tx.ticker,
            insiderName: tx.insiderName,
            transactionDate: tx.transactionDate,
            shares: tx.shares,
          },
        })

        if (existing) {
          continue
        }

        await this.prisma.insiderTransaction.create({
          data: {
            ticker: tx.ticker,
            companyName: tx.companyName,
            insiderName: tx.insiderName,
            insiderTitle: tx.insiderTitle,
            relationship: tx.relationship,
            transactionType: tx.transactionType,
            shares: tx.shares,
            pricePerShare: tx.pricePerShare,
            totalValue: tx.totalValue,
            transactionDate: tx.transactionDate,
            filingDate: tx.filingDate,
            sharesOwnedAfter: tx.sharesOwnedAfter,
            isOpenMarket: tx.isOpenMarket,
            source: 'sec_edgar',
          },
        })
        saved++
      } catch (err) {
        this.logger.error(`Failed to save transaction for ${tx.ticker}: ${err}`)
      }
    }

    return saved
  }

  async fetchAndSaveInsiderTransactionsForTickers(tickers: string[]): Promise<{ fetched: number; saved: number }> {
    const allTransactions: InsiderTransactionData[] = []

    for (const ticker of tickers) {
      try {
        const transactions = await this.fetchInsiderTransactionsForTicker(ticker)
        allTransactions.push(...transactions)
        this.logger.log(`Fetched ${transactions.length} insider transactions for ${ticker}`)
      } catch (err) {
        this.logger.error(`Failed to fetch insider transactions for ${ticker}: ${err}`)
      }
    }

    const saved = await this.saveInsiderTransactions(allTransactions)
    return { fetched: allTransactions.length, saved }
  }

  async fetchRecentForm4Filings(daysBack = 7, limit = 500): Promise<SecFiling[]> {
    const startDate = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0]

    return this.searchFilings('4', undefined, startDate, limit)
  }
}
